/* 工作台 · 游戏娱乐：想玩清单 / 时长记录 / 放松清单 */

import { store } from '../store.js';
import { esc, today, fmtCN, addDays, hoursText, num, initial } from '../util.js';
import { emptyHtml, openDrawer, toastUndo, starsHtml } from '../ui.js';
import { weekRange, weekStartDate, inRange } from '../util.js';

const GSTATUS = { want: '想玩', playing: '在玩', cleared: '通关', dropped: '弃坑' };
const LSTATUS = { want: '想看', watching: '在看', finished: '看完' };
const LTYPES = ['电影', '剧', '书', '其他'];

let tab = 'games';
let filter = 'all';

/* ---------- 想玩清单 ---------- */
function gameCard(g) {
  return `<div class="card" style="cursor:pointer;padding:12px" data-act="edit-game" data-id="${esc(g.id)}">
    <div style="display:flex;align-items:center;gap:10px">
      <div style="width:38px;height:38px;border-radius:9px;background:var(--primary-soft);color:var(--primary);
        display:grid;place-items:center;font-size:16px;font-weight:600;flex-shrink:0">${esc(initial(g.name))}</div>
      <div style="min-width:0">
        <div class="ellipsis" style="font-weight:600">${esc(g.name)}</div>
        <div class="text-xs text-muted ellipsis">${esc(g.platform || '')}</div>
      </div>
    </div>
    <div class="flex gap-8 mt-8">
      <span class="chip">${GSTATUS[g.status] || '想玩'}</span>
      ${starsHtml(g.rating || 0)}
    </div>
  </div>`;
}

function gamesPanel() {
  const all = store.list('games');
  const list = filter === 'all' ? all : all.filter(g => (g.status || 'want') === filter);
  return `<div class="stack">
    <div class="chip-row">
      <span class="chip chip-btn ${filter === 'all' ? 'on' : ''}" data-act="filter" data-f="all">全部 ${all.length}</span>
      ${Object.entries(GSTATUS).map(([k, v]) => `<span class="chip chip-btn ${filter === k ? 'on' : ''}" data-act="filter" data-f="${k}">${v} ${all.filter(g => (g.status || 'want') === k).length}</span>`).join('')}
    </div>
    ${list.length ? `<div class="grid grid-4">${list.map(gameCard).join('')}</div>`
      : emptyHtml('清单是空的', { sub: '把想玩的先记下来', action: { label: '加一个游戏', act: 'new-game' } })}
  </div>`;
}

/* ---------- 时长记录 ---------- */
function weekDays() {
  const start = weekStartDate();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(d.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

function logsPanel() {
  const days = weekDays();
  const logs = store.list('playLogs');
  const perDay = days.map(d => logs.filter(l => l.date === d).reduce((a, b) => a + num(b.hours), 0));
  const max = Math.max(1, ...perDay);
  const total = perDay.reduce((a, b) => a + b, 0);
  const label = ['一', '二', '三', '四', '五', '六', '日'];
  const recent = logs.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 100);

  return `<div class="stack">
    <div class="card">
      <div class="card-hd"><h3>本周娱乐时长</h3><div class="spacer"></div>
        <span class="hint">合计 ${hoursText(total)} · 日均 ${hoursText(total / 7)}</span></div>
      <div class="card-bd">
        <div class="bars">
          ${perDay.map((h, i) => `<div class="bar-col">
            <span class="bar-v">${h ? hoursText(h) : ''}</span>
            <div class="bar-i ${days[i] === today() ? 'hot' : ''}" style="height:${Math.round((h / max) * 74) + 2}px"></div>
            <span class="bar-l">${label[i]}</span>
          </div>`).join('')}
        </div>
        <div class="flex gap-8 mt-16">
          <button class="btn btn-sm" type="button" data-act="quick-hour" data-h="0.5">+ 30 分钟</button>
          <button class="btn btn-sm" type="button" data-act="quick-hour" data-h="1">+ 1 小时</button>
          <div class="spacer" style="flex:1"></div>
          <button class="btn btn-sm" type="button" data-act="new-log">+ 手动记一笔</button>
        </div>
      </div>
    </div>

    <section class="card">
      <div class="card-hd"><h3>记录</h3><div class="spacer"></div>
        <span class="hint">${logs.length} 条${logs.length > recent.length ? ` · 只显示最近 ${recent.length} 条` : ''}</span></div>
      <div class="card-bd flush">
        ${recent.length ? recent.map(l => `<div class="row row-static">
          <span class="row-meta" style="width:80px">${esc(fmtCN(l.date))}</span>
          <span class="row-main"><span class="row-title">${esc(l.game || '娱乐')}</span>
            ${l.note ? `<span class="row-sub">${esc(l.note)}</span>` : ''}</span>
          <span class="row-meta">${hoursText(num(l.hours))}</span>
          <span class="row-actions"><button class="btn-ico" type="button" data-act="del-log" data-id="${esc(l.id)}">✕</button></span>
        </div>`).join('') : emptyHtml('还没有记录', { small: true })}
      </div>
    </section>
  </div>`;
}

/* ---------- 放松清单 ---------- */
function leisurePanel() {
  const all = store.list('leisure');
  if (!all.length) return emptyHtml('还没有想看的', { sub: '电影、剧、书都可以放这儿', action: { label: '加一个', act: 'new-leisure' } });
  const groups = ['want', 'watching', 'finished'].map(k => ({ k, list: all.filter(x => (x.status || 'want') === k) })).filter(g => g.list.length);
  return `<div class="stack">
    ${groups.map(g => `<section class="card">
      <div class="card-hd"><h3>${LSTATUS[g.k]}</h3><div class="spacer"></div><span class="hint">${g.list.length}</span></div>
      <div class="card-bd flush">
        ${g.list.map(l => `<div class="row" data-act="edit-leisure" data-id="${esc(l.id)}">
          <span class="row-main"><span class="row-title">${esc(l.title)}</span>
            <span class="row-sub">${esc(l.type || '')}${l.note ? ' · ' + esc(l.note) : ''}</span></span>
          ${starsHtml(l.rating || 0)}
          <span class="row-actions"><button class="btn-ico" type="button" data-act="del-leisure" data-id="${esc(l.id)}">✕</button></span>
        </div>`).join('')}
      </div>
    </section>`).join('')}
  </div>`;
}

function paint(el) {
  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>游戏娱乐</h2>
      <span class="page-sub">该玩就玩</span>
      <div class="spacer"></div>
      <div class="seg">
        <button type="button" class="${tab === 'games' ? 'on' : ''}" data-act="tab" data-tab="games">想玩清单</button>
        <button type="button" class="${tab === 'logs' ? 'on' : ''}" data-act="tab" data-tab="logs">时长记录</button>
        <button type="button" class="${tab === 'leisure' ? 'on' : ''}" data-act="tab" data-tab="leisure">放松清单</button>
      </div>
      <button class="btn btn-primary" type="button" data-act="add-current">
        ${tab === 'games' ? '+ 加游戏' : tab === 'logs' ? '+ 记时长' : '+ 加一条'}
      </button>
    </div>
    ${tab === 'games' ? gamesPanel() : tab === 'logs' ? logsPanel() : leisurePanel()}
  </div>`;

  bind(el);
}

function bind(el) {
  el.querySelectorAll('[data-act="tab"]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; paint(el); }));
  el.querySelectorAll('[data-act="filter"]').forEach(b => b.addEventListener('click', () => { filter = b.dataset.f; paint(el); }));

  el.querySelectorAll('[data-act="add-current"]').forEach(b => b.addEventListener('click', () => {
    if (tab === 'games') gameDrawer(null);
    else if (tab === 'logs') logDrawer(null);
    else leisureDrawer(null);
  }));
  el.querySelectorAll('[data-act="new-game"]').forEach(b => b.addEventListener('click', () => gameDrawer(null)));
  el.querySelectorAll('[data-act="new-leisure"]').forEach(b => b.addEventListener('click', () => leisureDrawer(null)));

  el.querySelectorAll('[data-act="edit-game"]').forEach(card => card.addEventListener('click', () => {
    const g = store.find('games', card.dataset.id);
    if (g) gameDrawer(g);
  }));
  el.querySelectorAll('[data-act="edit-leisure"]').forEach(row => row.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="del-leisure"]')) return;
    const l = store.find('leisure', row.dataset.id);
    if (l) leisureDrawer(l);
  }));

  el.querySelectorAll('[data-act="quick-hour"]').forEach(b => b.addEventListener('click', () => {
    store.add('playLogs', { date: today(), game: '', hours: Number(b.dataset.h), note: '' });
  }));

  el.querySelectorAll('[data-act="new-log"]').forEach(b => b.addEventListener('click', () => logDrawer(null)));
  el.querySelectorAll('[data-act="del-log"]').forEach(b => b.addEventListener('click', () => {
    const undo = store.remove('playLogs', b.dataset.id);
    if (undo) toastUndo('已删除这条记录', undo);
  }));
  el.querySelectorAll('[data-act="del-leisure"]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const l = store.find('leisure', b.dataset.id);
    const undo = store.remove('leisure', b.dataset.id);
    if (undo) toastUndo(`已删除「${l?.title || ''}」`, undo);
  }));
}

/* ---------- 抽屉 ---------- */
function gameDrawer(g) {
  openDrawer({
    title: g ? '编辑游戏' : '加一个游戏',
    fields: [
      { name: 'name', label: '游戏名', required: true },
      { name: 'platform', label: '平台', placeholder: 'PC / PS5 / Switch' },
      { name: 'status', label: '状态', type: 'select', options: Object.entries(GSTATUS).map(([k, v]) => ({ value: k, label: v })) },
      { name: 'rating', label: '评分（1-5）', type: 'select', options: [0, 1, 2, 3, 4, 5].map(n => ({ value: String(n), label: n ? '★'.repeat(n) : '未评分' })) },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: g ? { ...g, rating: String(g.rating || 0) } : { status: 'want', rating: '0' },
    submitText: g ? '保存' : '加进去',
    onSave: (v) => {
      const patch = { name: v.name, platform: v.platform, status: v.status, rating: Number(v.rating) || 0, note: v.note };
      if (g) store.patch('games', g.id, patch);
      else store.add('games', patch);
    },
  });
}

function logDrawer(l) {
  const playing = store.list('games').filter(g => g.status === 'playing').map(g => g.name);
  openDrawer({
    title: l ? '编辑记录' : '记一笔时长',
    fields: [
      { name: 'date', label: '日期', type: 'date', required: true },
      {
        name: 'game', label: '玩什么', type: 'select',
        options: [{ value: '', label: '不指定' }, ...playing.map(n => ({ value: n, label: n })), { value: '__other', label: '其他…' }],
      },
      { name: 'hours', label: '时长（小时）', type: 'number', step: 0.5, min: 0, required: true },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: l || { date: today(), game: '', hours: 1 },
    submitText: l ? '保存' : '记下',
    onSave: (v) => {
      const game = v.game === '__other' ? '' : v.game;
      if (l) store.patch('playLogs', l.id, { ...v, game });
      else store.add('playLogs', { ...v, game });
    },
  });
}

function leisureDrawer(l) {
  openDrawer({
    title: l ? '编辑' : '加一条',
    fields: [
      { name: 'title', label: '名称', required: true },
      { name: 'type', label: '类型', type: 'select', options: LTYPES.map(t => ({ value: t, label: t })) },
      { name: 'status', label: '状态', type: 'select', options: Object.entries(LSTATUS).map(([k, v]) => ({ value: k, label: v })) },
      { name: 'rating', label: '评分（1-5）', type: 'select', options: [0, 1, 2, 3, 4, 5].map(n => ({ value: String(n), label: n ? '★'.repeat(n) : '未评分' })) },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: l ? { ...l, rating: String(l.rating || 0) } : { type: '电影', status: 'want', rating: '0' },
    submitText: l ? '保存' : '加进去',
    onSave: (v) => {
      const patch = { title: v.title, type: v.type, status: v.status, rating: Number(v.rating) || 0, note: v.note };
      if (l) store.patch('leisure', l.id, patch);
      else store.add('leisure', patch);
    },
  });
}

export default { render: paint };
