/* 工作台 · 今日计划（四时段 + 待办池 + 今日复盘） */

import { store } from '../store.js';
import { esc, today, fmtCN, weekdayCN, addDays } from '../util.js';
import { emptyHtml, openDrawer, toastUndo } from '../ui.js';
import {
  SLOTS, getPlan, planItems, planStats, addPlanItem, togglePlanItem,
  removePlanItem, patchPlanItem, todoPool, scheduleTodo, setReview, getReview,
} from '../model.js';

let currentDate = today();

function itemRow(it, slotKey) {
  return `<div class="row ${it.done ? 'done' : ''}" data-item="${esc(it.id)}">
    <input class="cb" type="checkbox" data-act="toggle" data-id="${esc(it.id)}" ${it.done ? 'checked' : ''}>
    <label class="row-main" style="cursor:pointer">
      <span class="row-title">${it.time ? `<b class="text-muted">${esc(it.time)}</b> ` : ''}${esc(it.title)}</span>
      ${it.note ? `<span class="row-sub">${esc(it.note)}</span>` : ''}
    </label>
    ${it.source === 'todo' ? '<span class="row-meta">来自待办</span>' : ''}
    <span class="row-actions">
      <button class="btn-ico" type="button" data-act="edit" data-id="${esc(it.id)}" title="编辑">✎</button>
      <button class="btn-ico" type="button" data-act="del" data-id="${esc(it.id)}" title="删除">✕</button>
    </span>
  </div>`;
}

function slotCard(s, date) {
  const p = getPlan(date);
  const items = p?.slots?.[s.key] || [];
  return `<section class="card" data-slot="${s.key}">
    <div class="card-hd">
      <h3>${s.label}</h3><span class="hint">${s.range}</span>
      <div class="spacer"></div>
      <span class="hint">${items.filter(i => i.done).length}/${items.length}</span>
      <button class="btn-ico" type="button" data-act="add" data-slot="${s.key}" title="往这个时段加一件事">+</button>
    </div>
    <div class="card-bd flush">
      ${items.length ? items.map(it => itemRow(it, s.key)).join('') : '<div class="row row-static"><span class="row-sub" style="padding-left:2px">—</span></div>'}
    </div>
  </section>`;
}

function poolCard(pool) {
  return `<section class="card">
    <div class="card-hd"><h3>今日待办池</h3><div class="spacer"></div><span class="hint">拖进时段或点 +</span></div>
    <div class="card-bd flush" id="todo-pool">
      ${pool.length ? pool.map(t => `<div class="row" draggable="true" data-todo="${esc(t.id)}">
          <span class="dot ${t.priority === 'high' ? 'danger' : 'primary'}" style="margin-right:2px"></span>
          <span class="row-main"><span class="row-title">${esc(t.title)}</span>
            <span class="row-sub">${t.due && t.due < currentDate ? '已逾期 · ' : ''}${esc(t.due || '未定日期')}</span>
          </span>
          <span class="row-actions">
            ${SLOTS.map(s => `<button class="btn-ico" type="button" data-act="schedule" data-id="${esc(t.id)}" data-slot="${s.key}" title="排进${s.label}">${s.label.slice(0, 1)}</button>`).join('')}
          </span>
        </div>`).join('') : emptyHtml('没有待办的今天', { sub: '可以直接加一件', small: true })}
    </div>
  </section>`;
}

function reviewCard(date) {
  return `<section class="card">
    <div class="card-hd"><h3>今日复盘</h3><div class="spacer"></div><span class="hint">自动保存</span></div>
    <div class="card-bd">
      <textarea class="textarea" id="review" rows="4" placeholder="今天怎么样？一句话也行">${esc(getReview(date))}</textarea>
    </div>
  </section>`;
}

function paint(el) {
  const date = currentDate;
  const stats = planStats(date);
  const pool = todoPool(date);
  const isToday = date === today();

  el.innerHTML = `
  <div class="view-inner">
    <div class="page-head">
      <button class="btn btn-ico" type="button" data-act="prev" title="前一天">‹</button>
      <button class="btn btn-sm" type="button" data-act="today">${isToday ? '今天' : '回到今天'}</button>
      <button class="btn btn-ico" type="button" data-act="next" title="后一天">›</button>
      <h2>${fmtCN(date)} <span class="text-muted text-sm">${weekdayCN(date)}</span></h2>
      <span class="page-sub">完成 ${stats.done}/${stats.total}</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" type="button" data-act="add" data-slot="morning">+ 加一件事</button>
    </div>

    <div class="grid" style="grid-template-columns:1fr 300px;align-items:start">
      <div class="stack">${SLOTS.map(s => slotCard(s, date)).join('')}</div>
      <div class="stack">
        ${poolCard(pool)}
        ${reviewCard(date)}
      </div>
    </div>
  </div>`;

  /* 日期切换 */
  el.querySelector('[data-act="prev"]').addEventListener('click', () => { currentDate = addDays(currentDate, -1); paint(el); });
  el.querySelector('[data-act="next"]').addEventListener('click', () => { currentDate = addDays(currentDate, 1); paint(el); });
  el.querySelector('[data-act="today"]').addEventListener('click', () => { currentDate = today(); paint(el); });

  /* 新增 */
  el.querySelectorAll('[data-act="add"]').forEach(b => {
    b.addEventListener('click', () => openItemDrawer(date, b.dataset.slot || 'morning', null, el));
  });

  /* 勾选 */
  el.querySelectorAll('[data-act="toggle"]').forEach(cb => {
    cb.addEventListener('change', () => togglePlanItem(date, cb.dataset.id, cb.checked));
  });

  /* 编辑 / 删除 */
  el.querySelectorAll('[data-act="edit"]').forEach(b => {
    b.addEventListener('click', () => {
      const it = planItems(date).find(x => x.id === b.dataset.id);
      if (it) openItemDrawer(date, it.slot, it, el);
    });
  });
  el.querySelectorAll('[data-act="del"]').forEach(b => {
    b.addEventListener('click', () => {
      const it = planItems(date).find(x => x.id === b.dataset.id);
      const undo = removePlanItem(date, b.dataset.id);
      if (undo) toastUndo(`已删除「${it?.title || '事项'}」`, undo);
    });
  });

  /* 待办池：拖拽 + 快捷排入 */
  el.querySelectorAll('[data-todo]').forEach(row => {
    row.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', row.dataset.todo);
      e.dataTransfer.effectAllowed = 'move';
      row.style.opacity = '.5';
    });
    row.addEventListener('dragend', () => { row.style.opacity = ''; });
  });

  el.querySelectorAll('.card[data-slot]').forEach(sec => {
    sec.addEventListener('dragover', (e) => { e.preventDefault(); sec.classList.add('drop'); });
    sec.addEventListener('dragleave', () => sec.classList.remove('drop'));
    sec.addEventListener('drop', (e) => {
      e.preventDefault();
      sec.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain');
      const t = store.find('todos', id);
      if (t) scheduleTodo(date, sec.dataset.slot, t);
    });
  });

  el.querySelectorAll('[data-act="schedule"]').forEach(b => {
    b.addEventListener('click', () => {
      const t = store.find('todos', b.dataset.id);
      if (t) scheduleTodo(date, b.dataset.slot, t);
    });
  });

  /* 复盘：输入不重渲染，提交式保存 */
  const ta = el.querySelector('#review');
  ta?.addEventListener('input', () => setReview(date, ta.value));
  ta?.addEventListener('blur', () => { if (store.status !== 'saving') store.flush(); });
}

function openItemDrawer(date, slot, item, el) {
  openDrawer({
    title: item ? '编辑这件事' : '加一件事',
    fields: [
      { name: 'title', label: '做什么', required: true, placeholder: '例如：整理周报' },
      { name: 'slot', label: '时段', type: 'select', options: SLOTS.map(s => ({ value: s.key, label: `${s.label} ${s.range}` })) },
      { name: 'time', label: '时间（可选）', placeholder: '09:30' },
      { name: 'note', label: '备注（可选）', type: 'textarea', rows: 2 },
    ],
    values: item ? { title: item.title, slot: item.slot, time: item.time, note: item.note } : { slot },
    submitText: item ? '保存' : '加进去',
    onSave: (v) => {
      if (item) {
        if (v.slot !== item.slot) {
          // 换时段：先移除再插入
          const title = v.title, time = v.time, note = v.note;
          removePlanItem(date, item.id);
          addPlanItem(date, v.slot, { title, time, note, source: item.source, refId: item.refId });
        } else {
          patchPlanItem(date, item.id, { title: v.title, time: v.time, note: v.note });
        }
      } else {
        addPlanItem(date, v.slot || slot, { title: v.title, time: v.time, note: v.note });
      }
    },
  });
}

export default { render: paint };
