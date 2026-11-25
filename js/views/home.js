/* 工作台 · 首页总览 */

import { store } from '../store.js';
import { esc, today, fmtCN, weekdayCN } from '../util.js';
import { emptyHtml, openDrawer, toast, toastUndo } from '../ui.js';
import { SLOTS, planItems, planStats, addPlanItem, togglePlanItem, removePlanItem, addMemo, activeMemos, patchPlanItem } from '../model.js';
import { getSummary } from '../summary.js';

function planRow(it) {
  return `<label class="row ${it.done ? 'done' : ''}">
    <input class="cb" type="checkbox" data-act="toggle" data-id="${esc(it.id)}" ${it.done ? 'checked' : ''}>
    <span class="row-main">
      <span class="row-title">${it.time ? `<b class="text-muted">${esc(it.time)}</b> ` : ''}${esc(it.title)}</span>
      ${it.note ? `<span class="row-sub">${esc(it.note)}</span>` : ''}
    </span>
    <span class="row-meta">${esc(SLOTS.find(s => s.key === it.slot)?.label || '')}</span>
  </label>`;
}

function memoRow(m) {
  return `<div class="row" data-memo="${esc(m.id)}">
    <input class="cb" type="checkbox" data-act="memo-done" data-id="${esc(m.id)}">
    <span class="row-main"><span class="row-title">${esc(m.text)}</span></span>
    <span class="row-actions">
      <button class="btn-ico" type="button" data-act="memo-edit" data-id="${esc(m.id)}" title="编辑">✎</button>
      <button class="btn-ico" type="button" data-act="memo-del" data-id="${esc(m.id)}" title="删除">✕</button>
    </span>
  </div>`;
}

// 只用蓝 / 白 / 黑：所有模块统一蓝色，靠透明度区分轻重
const MOD_COLOR = {
  '自媒体': 'rgba(59, 130, 246, .95)',
  '开发工作': 'rgba(59, 130, 246, .85)',
  '咨询工作': 'rgba(59, 130, 246, .75)',
  '健身计划': 'rgba(59, 130, 246, .65)',
  '饮食计划': 'rgba(59, 130, 246, .55)',
  '游戏娱乐': 'rgba(59, 130, 246, .45)',
};

function summaryCard(s) {
  const accent = MOD_COLOR[s.title] || 'var(--primary)';
  if (s.empty) {
    return `<a class="card sum-card hoverable" href="${s.href}" style="--accent-line:${accent}">
      <div class="sum-title"><i class="sum-dot"></i>${s.title}</div>
      <div class="sum-main" style="color:var(--faint);font-weight:500">还没开始</div>
    </a>`;
  }
  return `<a class="card sum-card hoverable" href="${s.href}" style="--accent-line:${accent}">
    <div class="sum-title"><i class="sum-dot"></i>${s.title}</div>
    <div class="sum-main">${esc(s.main)}</div>
    <div class="sum-sub">${esc(s.sub)}</div>
  </a>`;
}

function paint(el) {
  const date = today();
  const items = planItems(date);
  const stats = planStats(date);
  const memos = activeMemos(5);
  const sum = getSummary();
  const bySlot = SLOTS.map(s => ({ ...s, items: items.filter(i => i.slot === s.key) }));
  const hasPlan = items.length > 0;

  el.innerHTML = `
  <div class="view-inner">
    <div class="page-head">
      <h2>首页总览</h2>
      <span class="page-sub">${fmtCN(date)} ${weekdayCN(date)} · 今天完成 ${stats.done}/${stats.total}</span>
    </div>
    <div class="home-top">
      <section class="card">
        <div class="card-hd">
          <h3>今日计划</h3>
          <span class="hint">${fmtCN(date)} ${weekdayCN(date)}</span>
          <div class="spacer"></div>
          <span class="hint">今天完成 <b>${stats.done}</b>/${stats.total}</span>
        </div>
        <div class="card-bd flush" id="home-plan">
          ${hasPlan ? bySlot.filter(s => s.items.length).map(s => `
            <div class="text-xs text-faint" style="padding:8px 16px 2px">${s.label} · ${s.range}</div>
            ${s.items.map(planRow).join('')}
          `).join('') : emptyHtml('今天还没安排', { sub: '先挑两件最重要的事', small: true, action: { label: '安排一件事', act: 'add-plan' } })}
        </div>
        <div class="card-ft"><button class="btn-add" type="button" data-act="add-plan">+ 安排一件事</button></div>
      </section>

      <section class="card">
        <div class="card-hd">
          <h3>快速备忘</h3>
          <div class="spacer"></div>
          <span class="hint">Ctrl+K</span>
        </div>
        <div class="card-bd">
          <input class="input" id="memo-input" placeholder="写一条…（回车保存）" autocomplete="off">
        </div>
        <div class="card-bd flush" id="memo-list">
          ${memos.length ? memos.map(memoRow).join('') : emptyHtml('没有待处理的备忘', { small: true })}
        </div>
      </section>
    </div>

    <div class="bento" id="summary">
      ${[sum.media, sum.dev, sum.consult, sum.fitness, sum.diet, sum.play].map(summaryCard).join('')}
    </div>
  </div>`;

  /* ---------- 事件 ---------- */
  el.querySelectorAll('[data-act="toggle"]').forEach(cb => {
    cb.addEventListener('change', () => {
      togglePlanItem(date, cb.dataset.id, cb.checked);
    });
  });

  el.querySelectorAll('[data-act="add-plan"]').forEach(b => {
    b.addEventListener('click', () => openPlanDrawer(date));
  });

  /* 备忘 */
  const input = el.querySelector('#memo-input');
  input?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const v = input.value.trim();
    if (!v) return;
    addMemo(v);
    input.value = '';
  });

  el.querySelectorAll('[data-act="memo-done"]').forEach(cb => {
    cb.addEventListener('change', () => {
      store.patch('memos', cb.dataset.id, { done: true, doneAt: new Date().toISOString() });
      toast('已处理一条备忘');
    });
  });

  el.querySelectorAll('[data-act="memo-del"]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const id = b.dataset.id;
      const m = store.find('memos', id);
      const undo = store.remove('memos', id);
      if (undo) toastUndo(`已删除「${m?.text || '备忘'}」`, undo);
    });
  });

  el.querySelectorAll('[data-act="memo-edit"]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const id = b.dataset.id;
      const m = store.find('memos', id);
      if (!m) return;
      openDrawer({
        title: '编辑备忘',
        fields: [{ name: 'text', label: '内容', required: true }],
        values: { text: m.text },
        onSave: (v) => { store.patch('memos', id, { text: v.text }); },
      });
    });
  });
}

export function openPlanDrawer(date, slot = 'morning') {
  openDrawer({
    title: '安排一件事',
    fields: [
      { name: 'title', label: '做什么', required: true, placeholder: '例如：整理周报' },
      { name: 'slot', label: '时段', type: 'select', options: SLOTS.map(s => ({ value: s.key, label: `${s.label} ${s.range}` })) },
      { name: 'time', label: '时间（可选）', placeholder: '09:30' },
      { name: 'note', label: '备注（可选）', type: 'textarea', rows: 2 },
    ],
    values: { slot },
    submitText: '加进今天',
    onSave: (v) => {
      addPlanItem(date, v.slot || 'morning', { title: v.title, time: v.time, note: v.note });
    },
  });
}

export default { render: paint };
