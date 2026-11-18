/* 工作台 · 业务模型：今日计划与待办池的读写规则
   视图只调这些函数，不直接操作集合。 */

import { store } from './store.js';
import { uid, today, addDays } from './util.js';

export const SLOTS = [
  { key: 'morning', label: '早上', range: '06–09' },
  { key: 'afternoon', label: '上午', range: '09–12' },
  { key: 'evening', label: '下午', range: '12–18' },
  { key: 'night', label: '晚上', range: '18–24' },
];

export const SLOT_LABEL = Object.fromEntries(SLOTS.map(s => [s.key, s.label]));

export function emptySlots() {
  return { morning: [], afternoon: [], evening: [], night: [] };
}

export function getPlan(date) {
  return store.list('dayPlans').find(p => p.date === date) || null;
}

/** 一天的安排，按时段顺序展开 */
export function planItems(date) {
  const p = getPlan(date);
  if (!p) return [];
  const out = [];
  for (const s of SLOTS) {
    for (const it of (p.slots?.[s.key] || [])) out.push({ ...it, slot: s.key });
  }
  return out;
}

export function planStats(date) {
  const items = planItems(date);
  return { total: items.length, done: items.filter(i => i.done).length };
}

function withPlan(s, date) {
  let p = s.dayPlans.find(x => x.date === date);
  if (!p) {
    p = { id: uid(), date, slots: emptySlots(), review: '' };
    s.dayPlans.push(p);
  }
  if (!p.slots) p.slots = emptySlots();
  for (const k of Object.keys(emptySlots())) if (!Array.isArray(p.slots[k])) p.slots[k] = [];
  return p;
}

export function addPlanItem(date, slot, item) {
  const it = {
    id: uid(), time: '', title: '', note: '', done: false,
    source: 'manual', refId: null, createdAt: new Date().toISOString(),
    ...item,
  };
  store.update(s => { withPlan(s, date).slots[slot].push(it); });
  return it;
}

export function patchPlanItem(date, itemId, patch) {
  store.update(s => {
    const p = s.dayPlans.find(x => x.date === date);
    if (!p) return;
    for (const k of Object.keys(p.slots)) {
      const it = p.slots[k].find(x => x.id === itemId);
      if (it) { Object.assign(it, patch); return; }
    }
  });
}

/** 勾选计划项：来源是待办的，同步回写待办完成状态 */
export function togglePlanItem(date, itemId, done) {
  store.update(s => {
    const p = s.dayPlans.find(x => x.date === date);
    if (!p) return;
    for (const k of Object.keys(p.slots)) {
      const it = p.slots[k].find(x => x.id === itemId);
      if (!it) continue;
      it.done = done;
      if (done) it.doneAt = new Date().toISOString();
      else delete it.doneAt;
      if (it.source === 'todo' && it.refId) {
        const todo = s.todos.find(t => t.id === it.refId);
        if (todo) {
          todo.done = done;
          todo.doneAt = done ? new Date().toISOString() : null;
        }
      }
      return;
    }
  });
}

export function removePlanItem(date, itemId) {
  let removed = null;
  let slotKey = null;
  let index = -1;
  store.update(s => {
    const p = s.dayPlans.find(x => x.date === date);
    if (!p) return;
    for (const k of Object.keys(p.slots)) {
      const i = p.slots[k].findIndex(x => x.id === itemId);
      if (i >= 0) {
        slotKey = k;
        index = i;
        removed = p.slots[k].splice(i, 1)[0];
        return;
      }
    }
  });
  if (!removed) return null;
  return () => store.update(s => {
    const p = s.dayPlans.find(x => x.date === date);
    if (p) p.slots[slotKey].splice(index, 0, removed);
  });
}

export function setReview(date, text) {
  store.update(s => { withPlan(s, date).review = text; }, { silent: true });
}

export function getReview(date) {
  return getPlan(date)?.review || '';
}

/* ---------- 待办池 ---------- */

/** 已排进这一天的待办 id 集合 */
export function scheduledTodoIds(date) {
  const ids = new Set();
  for (const it of planItems(date)) {
    if (it.source === 'todo' && it.refId) ids.add(it.refId);
  }
  return ids;
}

/** 标了今天（或更早）但还没排进时段的待办 */
export function todoPool(date) {
  const scheduled = scheduledTodoIds(date);
  return store.list('todos').filter(t => {
    if (t.done || scheduled.has(t.id)) return false;
    if (!t.due) return false;
    return t.due <= date;
  });
}

export function addTodo({ title, note = '', due = today(), priority = 'mid' }) {
  return store.add('todos', { title, note, due, priority, done: false, doneAt: null, createdAt: new Date().toISOString() });
}

/** 把待办排进某个时段 */
export function scheduleTodo(date, slot, todo) {
  return addPlanItem(date, slot, {
    title: todo.title,
    note: todo.note || '',
    source: 'todo',
    refId: todo.id,
  });
}

/* ---------- 备忘 ---------- */
export function addMemo(text) {
  return store.add('memos', { text, done: false, doneAt: null, createdAt: new Date().toISOString() });
}

export function activeMemos(limit = 5) {
  return store.list('memos').filter(m => !m.done).slice(-limit).reverse();
}

/* ---------- 统计辅助 ---------- */
export function weekOf(dateStr) { return dateStr; }
export { today, addDays };
