/* 工作台 · 饮食计划：今日四餐 / 常用食物库 */

import { store } from '../store.js';
import { esc, today, addDays, fmtCN, weekdayCN, num, round1 } from '../util.js';
import { emptyHtml, openDrawer, openModal, toast, toastUndo } from '../ui.js';

const MEALS = [
  { type: 'breakfast', label: '早餐' },
  { type: 'lunch', label: '午餐' },
  { type: 'dinner', label: '晚餐' },
  { type: 'snack', label: '加餐' },
];

let tab = 'today';
let date = today();
let focusAdd = null;

function mealRecord(d, type) {
  return store.list('meals').find(m => m.date === d && m.type === type) || null;
}

function ensureMeal(d, type) {
  let r = mealRecord(d, type);
  if (!r) {
    r = store.add('meals', { date: d, type, items: [] });
  }
  return r;
}

function itemsOf(d, type) {
  const r = mealRecord(d, type);
  return r ? (r.items || []).map((it, i) => ({ ...it, _i: i, _rid: r.id })) : [];
}

function addItem(d, type, name, portion = '') {
  if (!name) return;
  const existing = mealRecord(d, type);
  if (existing) {
    store.update(s => {
      const r = s.meals.find(m => m.id === existing.id);
      if (r) { r.items = r.items || []; r.items.push({ name, portion }); }
    });
  } else {
    store.add('meals', { date: d, type, items: [{ name, portion }] });
  }
}

function removeItem(rid, index) {
  let removed = null;
  store.update(s => {
    const r = s.meals.find(m => m.id === rid);
    if (r && r.items && r.items[index]) removed = r.items.splice(index, 1)[0];
  });
  if (!removed) return null;
  return () => store.update(s => {
    const r = s.meals.find(m => m.id === rid);
    if (r) { r.items = r.items || []; r.items.splice(index, 0, removed); }
  });
}

/* ---------- 今日饮食 ---------- */
function mealCard(m) {
  const items = itemsOf(date, m.type);
  return `<section class="card" data-meal="${m.type}">
    <div class="card-hd">
      <h3>${m.label}</h3>
      <span class="dot ${items.length ? 'ok' : ''}" title="${items.length ? '已记录' : '未记录'}"></span>
      <div class="spacer"></div>
      <span class="hint">${items.length ? items.length + ' 项' : '还没记'}</span>
    </div>
    <div class="card-bd flush">
      ${items.length ? items.map(it => `<div class="row row-static">
        <span class="row-main"><span class="row-title">${esc(it.name)}${it.portion ? ` <span class="text-faint text-xs">${esc(it.portion)}</span>` : ''}</span></span>
        <span class="row-actions"><button class="btn-ico" type="button" data-act="del-item" data-rid="${esc(it._rid)}" data-i="${it._i}">✕</button></span>
      </div>`).join('') : ''}
      <div class="card-bd">
        <div class="form-inline">
          <input class="input" data-add="${m.type}" placeholder="吃了什么？回车记录" autocomplete="off">
          <button class="btn btn-sm" type="button" data-act="add-item" data-type="${m.type}">记下</button>
        </div>
      </div>
    </div>
  </section>`;
}

function weekWeight() {
  const rows = store.list('bodyMetrics');
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(today(), -i);
    const hit = rows.filter(r => r.date === d).slice(-1)[0];
    if (hit) out.push({ date: d, weight: hit.weight });
  }
  return out;
}

function todayPanel() {
  const recorded = MEALS.filter(m => itemsOf(date, m.type).length).length;
  return `<div class="grid" style="grid-template-columns:1fr 320px;align-items:start">
    <div class="stack">
      <div class="card"><div class="card-bd flex gap-8">
        <button class="btn btn-ico" type="button" data-act="prev">‹</button>
        <strong>${fmtCN(date)} <span class="text-muted text-sm">${weekdayCN(date)}</span></strong>
        <button class="btn btn-ico" type="button" data-act="next">›</button>
        <button class="btn btn-sm" type="button" data-act="today">回到今天</button>
        <div class="spacer" style="flex:1"></div>
        <span class="text-sm text-muted">已记录 ${recorded}/4 餐</span>
      </div></div>
      ${MEALS.map(mealCard).join('')}
    </div>

    <div class="stack">
      <section class="card">
        <div class="card-hd"><h3>常用食物</h3><div class="spacer"></div><span class="hint">点一下加进某餐</span></div>
        <div class="card-bd">
          ${store.list('foodLibrary').length ? `<div class="chip-row">
            ${store.list('foodLibrary').map(f => `<span class="chip chip-btn" data-act="quick-add" data-name="${esc(f.name)}">${esc(f.name)}</span>`).join('')}
          </div>` : emptyHtml('还没有常用食物', { sub: '去「常用食物库」加几个', small: true })}
        </div>
      </section>

      <section class="card">
        <div class="card-hd"><h3>近 7 天体重</h3><div class="spacer"></div><span class="hint">在健身页录入</span></div>
        <div class="card-bd flush">
          ${(() => {
            const w = weekWeight();
            if (!w.length) return emptyHtml('这 7 天没有体重记录', { small: true });
            return w.map(x => `<div class="row row-static">
              <span class="row-meta" style="width:72px">${esc(fmtCN(x.date))}</span>
              <span class="row-main"><span class="row-title">${esc(x.weight)} kg</span></span>
            </div>`).join('');
          })()}
        </div>
      </section>
    </div>
  </div>`;
}

/* ---------- 常用食物库 ---------- */
function libraryPanel() {
  const list = store.list('foodLibrary');
  return `<div class="stack">
    <div class="card">
      <div class="card-hd"><h3>常用食物</h3><div class="spacer"></div><span class="hint">${list.length} 项</span></div>
      <div class="card-bd">
        <div class="form-inline">
          <input class="input" id="food-input" placeholder="加一个常吃的，例如：鸡蛋" autocomplete="off">
          <button class="btn btn-primary btn-sm" type="button" data-act="add-food">添加</button>
        </div>
        <div class="chip-row mt-12">
          ${list.length ? list.map(f => `<span class="chip" data-food="${esc(f.id)}">${esc(f.name)}
            <button class="link-btn" type="button" data-act="del-food" data-id="${esc(f.id)}" style="margin-left:4px;color:inherit">✕</button>
          </span>`).join('') : '<span class="text-muted text-sm">还没有常用食物</span>'}
        </div>
      </div>
    </div>
  </div>`;
}

function paint(el) {
  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>饮食计划</h2>
      <span class="page-sub">按餐记，行内回车即存</span>
      <div class="spacer"></div>
      <div class="seg">
        <button type="button" class="${tab === 'today' ? 'on' : ''}" data-act="tab" data-tab="today">今日饮食</button>
        <button type="button" class="${tab === 'lib' ? 'on' : ''}" data-act="tab" data-tab="lib">常用食物库</button>
      </div>
    </div>
    ${tab === 'today' ? todayPanel() : libraryPanel()}
  </div>`;

  bind(el);
  if (focusAdd) {
    const box = el.querySelector(`[data-add="${focusAdd}"]`);
    if (box) { box.focus(); focusAdd = null; }
  }
}

function bind(el) {
  el.querySelectorAll('[data-act="tab"]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; paint(el); }));
  el.querySelectorAll('[data-act="prev"]').forEach(b => b.addEventListener('click', () => { date = addDays(date, -1); paint(el); }));
  el.querySelectorAll('[data-act="next"]').forEach(b => b.addEventListener('click', () => { date = addDays(date, 1); paint(el); }));
  el.querySelectorAll('[data-act="today"]').forEach(b => b.addEventListener('click', () => { date = today(); paint(el); }));

  el.querySelectorAll('[data-add]').forEach(inp => {
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const v = inp.value.trim();
      if (!v) return;
      addItem(date, inp.dataset.add, v);
      focusAdd = inp.dataset.add;
    });
  });
  el.querySelectorAll('[data-act="add-item"]').forEach(b => b.addEventListener('click', () => {
    const inp = el.querySelector(`[data-add="${b.dataset.type}"]`);
    const v = inp?.value.trim();
    if (v) { addItem(date, b.dataset.type, v); focusAdd = b.dataset.type; }
  }));

  el.querySelectorAll('[data-act="del-item"]').forEach(b => b.addEventListener('click', () => {
    const undo = removeItem(b.dataset.rid, Number(b.dataset.i));
    if (undo) toastUndo('已删掉这一项', undo);
  }));

  el.querySelectorAll('[data-act="quick-add"]').forEach(chip => {
    chip.addEventListener('click', () => {
      const name = chip.dataset.name;
      const m = openModal({
        title: `「${name}」加进哪一餐`,
        body: `<div class="chip-row">${MEALS.map(x => `<button class="btn btn-sm" type="button" data-meal-pick="${x.type}">${x.label}</button>`).join('')}</div>`,
        actions: [{ label: '取消' }],
      });
      m.el.querySelectorAll('[data-meal-pick]').forEach(btn => btn.addEventListener('click', () => {
        addItem(today(), btn.dataset.mealPick, name);
        toast(`已加到${MEALS.find(x => x.type === btn.dataset.mealPick).label}`);
        m.close();
        paint(el);
      }));
    });
  });

  el.querySelectorAll('[data-act="add-food"]').forEach(b => b.addEventListener('click', () => {
    const inp = el.querySelector('#food-input');
    const v = inp?.value.trim();
    if (!v) return;
    store.add('foodLibrary', { name: v, order: Date.now() });
  }));

  el.querySelectorAll('[data-act="del-food"]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const f = store.find('foodLibrary', b.dataset.id);
    const undo = store.remove('foodLibrary', b.dataset.id);
    if (undo) toastUndo(`已删除「${f?.name || ''}」`, undo);
  }));
}

export default { render: paint };
