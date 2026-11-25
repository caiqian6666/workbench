/* 工作台 · 桌面宠物
   原生实现：可拖动、能停在卡片（界面框）上、点一下说话、连点两下有反应。
   位置与显隐存在 settings.pet 里，跟着数据走，换电脑也在原处。 */

import { store } from './store.js';
import { esc } from './util.js';
import { planItems, planStats } from './model.js';
import { today } from './util.js';

const PET_H = 150;          // 显示高度（px）
const SNAP = 56;            // 离卡片顶边多近就吸附上去
const CLICK_SLOP = 6;       // 移动超过这个距离算拖动，不算点击

const IDLE_LINES = [
  '今天也一起加油',
  '记得喝水',
  '累了就歇会儿',
  '我在这儿待着',
  '双击我试试',
  '桌面有点空，安排点事吧'
];

let root = null;
let el = null;
let bubbleEl = null;
let timer = 0;
let drag = null;

function settingsPet() {
  const s = store.state.settings || (store.state.settings = {});
  if (!s.pet || typeof s.pet !== 'object') s.pet = { x: null, y: null, hidden: false };
  return s.pet;
}

function clamp(x, y) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    x: Math.max(8, Math.min(x, w - 80)),
    y: Math.max(8, Math.min(y, h - PET_H * 0.5)),
  };
}

function apply() {
  if (!el) return;
  const p = settingsPet();
  el.hidden = !!p.hidden;
  if (p.hidden) return;
  const pos = (p.x == null || p.y == null)
    ? { x: window.innerWidth - 190, y: window.innerHeight - PET_H - 28 }
    : clamp(p.x, p.y);
  el.style.left = pos.x + 'px';
  el.style.top = pos.y + 'px';
}

function say(text, ms = 3200) {
  if (!bubbleEl) return;
  bubbleEl.textContent = text;
  bubbleEl.classList.add('on');
  clearTimeout(timer);
  timer = setTimeout(() => bubbleEl.classList.remove('on'), ms);
}

function planLine() {
  const d = today();
  const items = planItems(d);
  const st = planStats(d);
  if (!items.length) return '今天还没安排计划';
  const rest = st.total - st.done;
  if (rest === 0) return `今天的 ${st.total} 件事都做完了`;
  return `今天完成 ${st.done}/${st.total}，还剩 ${rest} 件`;
}

function reaction() {
  const d = today();
  const st = planStats(d);
  const pct = st.total ? Math.round((st.done / st.total) * 100) : 0;
  if (pct >= 80) return '今天状态不错';
  if (pct >= 40) return '保持住，别停';
  return '要不先挑一件小事做掉？';
}

/* 停靠：找脚下最近的卡片，把宠物放到卡片顶边上 */
function perch(cx, cy) {
  const under = document.elementsFromPoint(cx, cy);
  for (const node of under) {
    if (el.contains(node)) continue;
    const card = node.closest && node.closest('.card, .topbar');
    if (!card) continue;
    const r = card.getBoundingClientRect();
    if (cy < r.top - SNAP || cy > r.top + SNAP) continue;
    return { x: Math.max(8, Math.min(cx - 45, window.innerWidth - 110)), y: Math.max(8, r.top - PET_H + 6) };
  }
  return null;
}

function savePos(x, y) {
  store.update(s => {
    s.settings.pet = { ...(s.settings.pet || {}), x: Math.round(x), y: Math.round(y), hidden: false };
  }, { silent: true });
}

function onDown(e) {
  if (e.button !== 0) return;
  const r = el.getBoundingClientRect();
  drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
  el.classList.add('is-dragging');
  try { el.setPointerCapture(e.pointerId); } catch { /* 合成事件没有真实指针 */ }
  e.preventDefault();
}

function onMove(e) {
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > CLICK_SLOP) drag.moved = true;
  const p = clamp(e.clientX - drag.dx, e.clientY - drag.dy);
  el.style.left = p.x + 'px';
  el.style.top = p.y + 'px';
}

function onUp(e) {
  if (!drag) return;
  const moved = drag.moved;
  drag = null;
  el.classList.remove('is-dragging');

  const r = el.getBoundingClientRect();
  const seat = perch(r.left + r.width / 2, r.bottom - 6);
  if (seat) {
    el.style.left = seat.x + 'px';
    el.style.top = seat.y + 'px';
  }
  const fin = el.getBoundingClientRect();
  savePos(fin.left, fin.top);

  if (!moved) {
    say(planLine());
    el.classList.add('is-poked');
    setTimeout(() => el.classList.remove('is-poked'), 420);
  } else if (seat) {
    el.classList.add('is-perched');
    setTimeout(() => el.classList.remove('is-perched'), 600);
  }
}

function onDouble() {
  say(reaction());
  el.classList.remove('is-jumping');
  void el.offsetWidth;
  el.classList.add('is-jumping');
  setTimeout(() => el.classList.remove('is-jumping'), 620);
}

export function initPet() {
  root = document.getElementById('pet-root');
  if (!root) return;

  root.innerHTML = `<div class="pet" id="pet" role="button" tabindex="0"
      aria-label="桌面宠物：拖动可以移动，点击会说话，双击有反应">
      <div class="pet-bubble" id="pet-bubble"></div>
      <div class="pet-body"><img src="assets/pet/pet.png" alt="" draggable="false"></div>
    </div>`;

  el = root.querySelector('#pet');
  bubbleEl = root.querySelector('#pet-bubble');
  apply();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('dblclick', onDouble);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); say(planLine()); }
  });
  window.addEventListener('resize', apply);

  if (!settingsPet().hidden) {
    setTimeout(() => say('我回来啦'), 900);
  }
}

/* 设置页改完显隐/位置后调用 */
export function syncPet() {
  apply();
}

/* 供设置页用 */
export function showPet() {
  store.update(s => { s.settings.pet = { ...(s.settings.pet || {}), hidden: false }; }, { silent: true });
  apply();
  say('我回来啦');
}

export function hidePet() {
  store.update(s => { s.settings.pet = { ...(s.settings.pet || {}), hidden: true }; }, { silent: true });
  apply();
}

export function resetPet() {
  store.update(s => { s.settings.pet = { x: null, y: null, hidden: false }; }, { silent: true });
  apply();
}
