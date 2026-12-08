/* 工作台 · 桌面宠物（多实例）
   两只起步：
   - custom：用户立绘（静态图，可拖、能停在卡片上、点一下说话、双击有反应）
   - feiyu ：大肥鱼（WebM 动画播放层 + 状态机 idle / poke / drag / sleep）

   数据在 settings.pet：
     { x, y, hidden,                          // 旧字段，镜像 custom，兼容旧数据与旧测试
       list: [ { id, skin, x, y, hidden, scale }, ... ] }
   位置与显隐跟着数据走，换电脑也在原处。 */

import { store } from './store.js';
import { planItems, planStats } from './model.js';
import { today } from './util.js';

const PET_H = 150;          // 基准显示高度（px）
const SNAP = 56;            // 离卡片顶边多近就吸附上去
const CLICK_SLOP = 6;       // 移动超过这个距离算拖动，不算点击
const FADE_MS = 200;        // 动画切换的交叉淡入时长
const POKE_MAX_MS = 3800;   // 点击回应最多演这么久（素材本身是 10 秒整段，不截会显得卡住）
const WAKE_MAX_MS = 3200;   // 被叫醒时起来的那一段最多演这么久
const DROWSE_AFTER_MS = 60 * 1000;      // 静止一分钟先打个哈欠
const SLEEP_AFTER_MS = 3 * 60 * 1000;   // 静止三分钟才睡着
const SCALE_MIN = 0.7;
const SCALE_MAX = 1.4;

/* 皮肤表：anims 为 null 就是静态立绘（<img>），否则用 <video> 播动画；
   anims 的值是数组时随机挑一段（点击回应有好几套）。
   actions 是右键菜单里的互动选项，clips 为数组时随机挑一段。 */
export const PET_SKINS = {
  custom: { poster: 'assets/pet/pet.png', anims: null },
  feiyu: {
    poster: 'assets/pet/feiyu/poster.png',
    dir: 'assets/pet/feiyu',
    anims: {
      idle: 'idle.webm',
      poke: ['poke.webm', 'poke2.webm'],
      drag: 'drag.webm',
      drowse: 'drowse.webm',
      sleep: 'sleep.webm',
      wake: 'wake.webm',
    },
    actions: [
      { id: 'eat', label: '干饭', clips: ['eat.webm', 'eat2.webm'] },
      { id: 'dance', label: '跳舞', clips: ['dance.webm', 'dance2.webm'] },
      { id: 'code', label: '写代码', clips: ['code.webm'] },
      { id: 'desk', label: '敲桌面', clips: ['desk.webm'] },
    ],
    memes: ['可爱.png', '压力一只大肥鱼.png', '厉害了我的鲸.png'],
  },
};

/* 状态机优先级：drag > action > poke > wake > sleep > drowse > idle（只挡自动降级，用户主动触发走 force） */
const STATE_RANK = { idle: 0, drowse: 1, sleep: 2, wake: 3, poke: 4, action: 5, drag: 6 };
const LOOPING = { idle: true, sleep: true, drag: true, poke: false, drowse: false, wake: false, action: false };
const ACTION_MAX_MS = 11500;   // 菜单动作最多演这么久（素材 10 秒，兜底防卡）

const DEFAULT_ENTRIES = [
  { id: 'custom', skin: 'custom', x: null, y: null, hidden: false, scale: 1 },
  { id: 'feiyu', skin: 'feiyu', x: null, y: null, hidden: false, scale: 1 },
];

let root = null;
const pets = [];            // 运行时实例

/* ---------------- 数据 ---------------- */

function clampScale(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.max(SCALE_MIN, Math.min(SCALE_MAX, Math.round(n * 100) / 100));
}

function fixEntry(e, fallbackSkin) {
  const skin = (e && e.skin) || fallbackSkin || (e && e.id) || 'custom';
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    id: (e && e.id) || skin,
    skin,
    x: num(e && e.x),
    y: num(e && e.y),
    hidden: !!(e && e.hidden),
    scale: clampScale(e && e.scale),
  };
}

/** 纯函数：把任意年代的 settings.pet 归一成 { list }
    旧格式 { x, y, hidden } → 单个 custom 条目，位置原样保留。 */
export function normalizePet(pet) {
  const src = (pet && typeof pet === 'object') ? pet : {};
  if (Array.isArray(src.list) && src.list.length) {
    return { ...src, list: src.list.map(e => fixEntry(e)) };
  }
  return {
    ...src,
    list: [
      fixEntry({ id: 'custom', skin: 'custom', x: src.x, y: src.y, hidden: src.hidden }, 'custom'),
      fixEntry({ id: 'feiyu', skin: 'feiyu' }, 'feiyu'),
    ],
  };
}

function petSettings() {
  const s = store.state.settings || (store.state.settings = {});
  const next = normalizePet(s.pet);
  /* 结构变了才回写，避免每次读都触发保存 */
  if (JSON.stringify(s.pet) !== JSON.stringify(next)) s.pet = next;
  return s.pet;
}

function entryOf(id) {
  const p = petSettings();
  return p.list.find(e => e.id === id) || null;
}

/** 写一个实例的位置；custom 同步旧字段，兼容旧数据与旧测试 */
function persistPos(id, x, y) {
  store.update(s => {
    const p = normalizePet(s.settings.pet);
    const e = p.list.find(it => it.id === id);
    if (e) { e.x = Math.round(x); e.y = Math.round(y); e.hidden = false; }
    if (id === 'custom') { p.x = Math.round(x); p.y = Math.round(y); p.hidden = false; }
    s.settings.pet = p;
  }, { silent: true });
}

function persistFlag(id, patch) {
  store.update(s => {
    const p = normalizePet(s.settings.pet);
    const e = p.list.find(it => it.id === id);
    if (e) Object.assign(e, patch);
    if (id === 'custom' && 'hidden' in patch) p.hidden = !!patch.hidden;
    s.settings.pet = p;
  }, { silent: true });
}

/* ---------------- 通用工具 ---------------- */

function clampPos(x, y) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    x: Math.max(8, Math.min(x, w - 80)),
    y: Math.max(8, Math.min(y, h - PET_H * 0.5)),
  };
}

function defaultPos(id) {
  if (id === 'feiyu') return { x: 40, y: window.innerHeight - PET_H - 40 };
  return { x: window.innerWidth - 190, y: window.innerHeight - PET_H - 28 };
}

function say(pet, text, ms = 3200) {
  if (!pet || !pet.bubble) return;
  pet.bubble.textContent = text;
  pet.bubble.classList.add('on');
  clearTimeout(pet.sayTimer);
  pet.sayTimer = setTimeout(() => pet.bubble.classList.remove('on'), ms);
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
function perch(pet, cx, cy) {
  const under = document.elementsFromPoint(cx, cy);
  for (const node of under) {
    if (pet.el.contains(node)) continue;
    const card = node.closest && node.closest('.card, .topbar');
    if (!card) continue;
    const r = card.getBoundingClientRect();
    if (cy < r.top - SNAP || cy > r.top + SNAP) continue;
    return { x: Math.max(8, Math.min(cx - 45, window.innerWidth - 110)), y: Math.max(8, r.top - PET_H + 6) };
  }
  return null;
}

function applyTo(pet) {
  const e = entryOf(pet.id);
  pet.el.hidden = !!(e && e.hidden);
  const scale = clampScale(e && e.scale);
  pet.el.style.setProperty('--pet-h', Math.round(PET_H * scale) + 'px');
  pet.el.dataset.skin = pet.skin;
  pet.el.dataset.state = pet.state || 'idle';
  if (pet.el.hidden) return;
  const base = defaultPos(pet.id);
  const pos = (e && e.x != null && e.y != null) ? clampPos(e.x, e.y) : base;
  pet.pos = pos;
  pet.el.style.left = pos.x + 'px';
  pet.el.style.top = pos.y + 'px';
}

/* ---------------- 动画状态机（只对带 anims 的皮肤生效） ---------------- */

function setState(pet, next, force = false, clipOverride = null) {
  if (!pet || !pet.layers || pet.state === next) return;
  if (!force && STATE_RANK[next] < STATE_RANK[pet.state] && next !== 'idle') return;

  const animDef = clipOverride || (PET_SKINS[pet.skin].anims[next] || '');
  const file = Array.isArray(animDef) ? animDef[(Math.random() * animDef.length) | 0] : animDef;
  if (!file) return;

  pet.state = next;
  pet.el.dataset.state = next;

  const from = pet.front;
  const to = pet.layers.find(l => l !== from);
  to.loop = !!LOOPING[next];
  to.src = `${PET_SKINS[pet.skin].dir}/${file}`;
  try { to.currentTime = 0; } catch { /* 还没 metadata */ }
  to.classList.add('on');
  const playing = to.play();
  if (playing && playing.catch) playing.catch(() => { /* 自动播放被拦时不抛到控制台 */ });

  pet.front = to;
  setTimeout(() => {
    /* 连续快速切状态时，这一层可能又被当成新前台了：别把它摘下去 */
    if (pet.front === from) return;
    from.classList.remove('on');
    try { from.pause(); } catch { /* 已经停了 */ }
  }, FADE_MS);

  clearTimeout(pet.pokeTimer);
  if (next === 'poke' || next === 'wake' || next === 'action') {
    const cap = next === 'wake' ? WAKE_MAX_MS : next === 'action' ? ACTION_MAX_MS : POKE_MAX_MS;
    pet.pokeTimer = setTimeout(() => {
      if (pet.state !== next) return;
      if (next === 'action') { setState(pet, 'idle'); touch(pet); }
      else setState(pet, 'idle');
    }, cap);
  }
}

function touch(pet) {
  if (!pet.layers) return;
  clearTimeout(pet.sleepTimer);
  clearTimeout(pet.drowseTimer);
  if (pet.state === 'sleep' || pet.state === 'drowse') setState(pet, 'idle');
  /* 一分钟先打哈欠，哈欠打完自动接着睡（ended 里接），三分钟直接睡 */
  pet.drowseTimer = setTimeout(() => {
    if (!pet.dragging && pet.state === 'idle') setState(pet, 'drowse');
  }, DROWSE_AFTER_MS);
  pet.sleepTimer = setTimeout(() => {
    if (!pet.dragging && pet.state !== 'poke') setState(pet, 'sleep');
  }, SLEEP_AFTER_MS);
}

/* ---------------- 交互 ---------------- */

function onDown(pet, e) {
  if (e.button !== 0) return;
  const r = pet.el.getBoundingClientRect();
  pet.drag = { dx: e.clientX - r.left, dy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: false };
  pet.dragging = true;
  pet.el.classList.add('is-dragging');
  try { pet.el.setPointerCapture(e.pointerId); } catch { /* 合成事件没有真实指针 */ }
  clearTimeout(pet.sleepTimer);
  clearTimeout(pet.drowseTimer);
  /* 睡着的时候先不切成拖动：点一下是叫醒，真拖动了再醒过来跟着走 */
  pet.drag.fromSleep = pet.state === 'sleep';
  if (pet.layers && !pet.drag.fromSleep) setState(pet, 'drag', true);
  e.preventDefault();
}

function onMove(pet, e) {
  if (!pet.drag) return;
  const d = pet.drag;
  if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > CLICK_SLOP) d.moved = true;
  if (pet.layers && d.moved && d.fromSleep) {
    d.fromSleep = false;
    setState(pet, 'drag', true);   // 睡着被拖走：先醒过来再跟着拖
  }
  const p = clampPos(e.clientX - d.dx, e.clientY - d.dy);
  pet.pos = p;
  pet.el.style.left = p.x + 'px';
  pet.el.style.top = p.y + 'px';
}

function onUp(pet, e) {
  if (!pet.drag) return;
  const moved = pet.drag.moved;
  const fromSleep = pet.drag.fromSleep;
  pet.drag = null;
  pet.dragging = false;
  pet.el.classList.remove('is-dragging');

  const r = pet.el.getBoundingClientRect();
  const seat = perch(pet, r.left + r.width / 2, r.bottom - 6);
  if (seat) {
    pet.pos = seat;
    pet.el.style.left = seat.x + 'px';
    pet.el.style.top = seat.y + 'px';
  }
  const fin = pet.el.getBoundingClientRect();
  persistPos(pet.id, fin.left, fin.top);

  if (!moved) {
    if (pet.layers) {
      if (fromSleep) {
        setState(pet, 'wake', true);            // 睡着被点：先伸懒腰起来
        say(pet, '我醒啦…');
      } else {
        setState(pet, 'poke', true);            // 清醒时点一下：随机一套回应
        say(pet, planLine());
      }
    } else {
      say(pet, planLine());
      pet.el.classList.add('is-poked');
      setTimeout(() => pet.el.classList.remove('is-poked'), 420);
    }
  } else if (seat) {
    pet.el.classList.add('is-perched');
    setTimeout(() => pet.el.classList.remove('is-perched'), 600);
  }
  if (pet.layers) {
    if (moved) setState(pet, fromSleep ? 'wake' : 'idle', true);
    touch(pet);
  }
}

/* 双击：立绘跳一下；大肥鱼抛一张表情包 */
function onDouble(pet) {
  if (!pet) return;
  if (pet.layers) {
    showMeme(pet);
    say(pet, reaction());
    return;
  }
  say(pet, reaction());
  pet.el.classList.remove('is-jumping');
  void pet.el.offsetWidth;
  pet.el.classList.add('is-jumping');
  setTimeout(() => pet.el.classList.remove('is-jumping'), 620);
}

/** 抛表情包：随机抽一张，从头顶弹出来转着飘走 */
function showMeme(pet) {
  if (!pet) return;
  const memes = (PET_SKINS[pet.skin] && PET_SKINS[pet.skin].memes) || [];
  if (!memes.length) return;
  clearTimeout(pet.memeTimer);
  pet.el.querySelectorAll('.pet-meme').forEach(n => n.remove());
  const img = document.createElement('img');
  img.className = 'pet-meme';
  img.alt = '表情包';
  img.src = `${PET_SKINS[pet.skin].dir}/memes/${memes[(Math.random() * memes.length) | 0]}`;
  img.style.setProperty('--rot', `${((Math.random() * 24) - 12).toFixed(0)}deg`);
  pet.el.appendChild(img);
  pet.memeTimer = setTimeout(() => img.remove(), 2400);
}

/* ---------------- 右键互动菜单 ---------------- */

let menuEl = null;

/** 演一段菜单动作（吃东西 / 跳舞 / 写代码 / 敲桌面），演完回 idle */
function playAction(pet, actionId) {
  if (!pet || !pet.layers) return;
  const actions = (PET_SKINS[pet.skin] && PET_SKINS[pet.skin].actions) || [];
  const action = actions.find(a => a.id === actionId);
  if (!action) return;
  clearTimeout(pet.sleepTimer);
  clearTimeout(pet.drowseTimer);
  const clip = Array.isArray(action.clips) ? action.clips[(Math.random() * action.clips.length) | 0] : action.clips;
  setState(pet, 'action', true, clip);
}

function hideMenu() {
  if (!menuEl) return;
  menuEl.remove();
  menuEl = null;
  document.removeEventListener('pointerdown', onMenuOutside);
  document.removeEventListener('keydown', onMenuKey);
}

function onMenuOutside(e) {
  if (menuEl && menuEl.contains(e.target)) return;
  hideMenu();
}

function onMenuKey(e) {
  if (e.key === 'Escape') hideMenu();
}

function showMenu(pet, x, y) {
  hideMenu();
  const actions = (PET_SKINS[pet.skin] && PET_SKINS[pet.skin].actions) || [];
  if (!actions.length) return;

  menuEl = document.createElement('div');
  menuEl.className = 'pet-menu';
  menuEl.setAttribute('role', 'menu');
  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.dataset.action = a.id;
    b.textContent = a.label;
    b.addEventListener('click', () => {
      playAction(pet, a.id);
      hideMenu();
    });
    menuEl.appendChild(b);
  }
  document.body.appendChild(menuEl);

  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
  menuEl.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';

  document.addEventListener('pointerdown', onMenuOutside, { capture: true });
  document.addEventListener('keydown', onMenuKey);
}

/* ---------------- 能力检测 ---------------- */

let videoSupport = null;

/** 浏览器能不能播带透明通道的 VP9 WebM（Safari 不行） */
export function supportsVideo() {
  if (videoSupport !== null) return videoSupport;
  try {
    const probe = document.createElement('video');
    videoSupport = !!(probe.canPlayType && probe.canPlayType('video/webm; codecs="vp9"'));
  } catch {
    videoSupport = false;
  }
  return videoSupport;
}

/* 页面隐藏 / 窗口失焦：所有动画暂停，回来再续（省电，也不在后台空转解码） */
function pauseLayers() {
  for (const pet of pets) {
    if (!pet.layers) continue;
    for (const layer of pet.layers) {
      try { layer.pause(); } catch { /* 已经停了 */ }
    }
  }
}

function resumeLayers() {
  for (const pet of pets) {
    if (!pet.layers || !pet.front || pet.el.hidden) continue;
    const playing = pet.front.play();
    if (playing && playing.catch) playing.catch(() => { /* 被拦就算了 */ });
  }
}

/* 离屏就暂停：宠物被拖到看不见的地方时不再空转解码 */
function watchOffscreen(el) {
  if (typeof IntersectionObserver !== 'function') return;
  try {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        const pet = pets.find(p => p.el === en.target);
        if (!pet || !pet.layers) continue;
        if (en.isIntersecting) {
          if (pet.front && !pet.el.hidden) {
            const playing = pet.front.play();
            if (playing && playing.catch) playing.catch(() => { /* 被拦就算了 */ });
          }
        } else {
          for (const layer of pet.layers) {
            try { layer.pause(); } catch { /* 已经停了 */ }
          }
        }
      }
    }, { threshold: 0.1 });
    io.observe(el);
  } catch { /* 没有这个 API 就跳过，不影响主流程 */ }
}

/* ---------------- 创建实例 ---------------- */

function createPet(entry) {
  const skin = entry.skin;
  const def = PET_SKINS[skin] || PET_SKINS.custom;
  const useVideo = !!def.anims && supportsVideo();
  const el = document.createElement('div');
  el.className = 'pet';
  el.id = skin === 'custom' ? 'pet' : `pet-${entry.id}`;
  el.dataset.skin = skin;
  el.dataset.petId = entry.id;
  el.dataset.state = def.anims && !useVideo ? 'static' : 'idle';
  el.setAttribute('role', 'button');
  el.tabIndex = 0;
  el.setAttribute('aria-label', skin === 'custom'
    ? '桌面宠物：拖动可以移动，点击会说话，双击有反应'
    : '大肥鱼：拖动可以移动，点一下会回应');

  const bubbleId = skin === 'custom' ? 'pet-bubble' : `pet-${entry.id}-bubble`;
  if (useVideo) {
    el.innerHTML = `
      <div class="pet-bubble" id="${bubbleId}"></div>
      <div class="pet-body">
        <video class="pet-video on" muted loop playsinline preload="auto" poster="${def.poster}"></video>
        <video class="pet-video" muted loop playsinline preload="auto" poster="${def.poster}"></video>
      </div>`;
  } else {
    /* 静态兜底：不支持 VP9 透明视频（比如 Safari）就用首帧图，绝不出现黑块 */
    el.innerHTML = `
      <div class="pet-bubble" id="${bubbleId}"></div>
      <div class="pet-body"><img src="${def.poster}" alt="" draggable="false"></div>`;
  }
  root.appendChild(el);

  const pet = {
    id: entry.id,
    skin,
    el,
    bubble: el.querySelector('.pet-bubble'),
    layers: useVideo ? [...el.querySelectorAll('video')] : null,
    front: null,
    state: def.anims && !useVideo ? 'static' : 'idle',
    dragging: false,
    drag: null,
    pos: { x: 0, y: 0 },
    sleepTimer: 0,
    drowseTimer: 0,
    sayTimer: 0,
    pokeTimer: 0,
    memeTimer: 0,
  };

  if (pet.layers) {
    pet.front = pet.layers[0];
    pet.layers[0].src = `${def.dir}/${def.anims.idle}`;
    const pr = pet.layers[0].play();
    if (pr && pr.catch) pr.catch(() => { /* 无头环境可能被拦，状态机照样跑 */ });
    for (const layer of pet.layers) {
      layer.addEventListener('ended', () => {
        if (layer !== pet.front) return;
        if (pet.state === 'poke') setState(pet, 'idle');
        else if (pet.state === 'drowse') setState(pet, 'sleep');
        else if (pet.state === 'wake') setState(pet, 'idle');
        else if (pet.state === 'action') { setState(pet, 'idle'); touch(pet); }
      });
    }
  }

  el.addEventListener('pointerdown', e => onDown(pet, e));
  el.addEventListener('pointermove', e => onMove(pet, e));
  el.addEventListener('pointerup', e => onUp(pet, e));
  el.addEventListener('pointercancel', e => onUp(pet, e));
  el.addEventListener('dblclick', () => onDouble(pet));
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (pet.layers) showMenu(pet, e.clientX, e.clientY);
  });
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (pet.layers) { setState(pet, 'poke', true); touch(pet); }
    say(pet, planLine());
  });

  pets.push(pet);
  applyTo(pet);
  if (pet.layers) {
    touch(pet);
    watchOffscreen(el);
  }
  return pet;
}

/** 仅供测试：强制打开/关闭视频能力（null = 重新探测） */
export function setVideoSupport(v) {
  videoSupport = v === null ? null : !!v;
}

/** 仅供测试：把某只宠物直接切到指定状态（比如强制睡着，用来验「点醒」） */
export function debugSetPetState(id, state) {
  const pet = pets.find(p => p.id === id);
  if (pet && pet.layers) setState(pet, state, true);
}

export function initPet() {
  root = document.getElementById('pet-root');
  if (!root) return;
  root.innerHTML = '';
  pets.length = 0;

  const list = petSettings().list;
  for (const entry of list) createPet(entry);

  const custom = pets.find(p => p.skin === 'custom');
  if (custom && !custom.el.hidden) setTimeout(() => say(custom, '我回来啦'), 900);
  const feiyuPet = pets.find(p => p.skin === 'feiyu');
  if (feiyuPet && !feiyuPet.el.hidden) setTimeout(() => say(feiyuPet, '右键我，有惊喜'), 2200);

  window.addEventListener('resize', () => { for (const pet of pets) applyTo(pet); });

  /* 页面隐藏 / 窗口失焦 → 全停；回来再续 */
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseLayers();
    else resumeLayers();
  });
  window.addEventListener('blur', pauseLayers);
  window.addEventListener('focus', resumeLayers);
}

/* 设置页改完显隐/位置/大小后调用 */
export function syncPet() {
  for (const pet of pets) applyTo(pet);
}

/* ---------------- 供设置页用 ---------------- */

export function setPetHidden(id, hidden) {
  persistFlag(id, { hidden: !!hidden });
  syncPet();
}

export function setPetScale(id, scale) {
  persistFlag(id, { scale: clampScale(scale) });
  syncPet();
}

export function showPet(id) {
  if (id) { setPetHidden(id, false); return; }
  store.update(s => {
    const p = normalizePet(s.settings.pet);
    p.list.forEach(e => { e.hidden = false; });
    p.hidden = false;
    s.settings.pet = p;
  }, { silent: true });
  syncPet();
  const custom = pets.find(p => p.skin === 'custom');
  if (custom) say(custom, '我回来啦');
}

export function hidePet(id) {
  if (id) { setPetHidden(id, true); return; }
  store.update(s => {
    const p = normalizePet(s.settings.pet);
    p.list.forEach(e => { e.hidden = true; });
    p.hidden = true;
    s.settings.pet = p;
  }, { silent: true });
  syncPet();
}

export function resetPet(id) {
  store.update(s => {
    const p = normalizePet(s.settings.pet);
    p.list.forEach(e => {
      if (id && e.id !== id) return;
      e.x = null;
      e.y = null;
      e.hidden = false;
    });
    if (!id || id === 'custom') { p.x = null; p.y = null; p.hidden = false; }
    s.settings.pet = p;
  }, { silent: true });
  syncPet();
}
