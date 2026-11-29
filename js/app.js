/* 工作台 · 应用外壳：导航、路由、主题、保存状态 */

import { store } from './store.js';
import { hhmm, fmtFullCN } from './util.js';
import { toast } from './ui.js';
import { initAmbient } from './ambient.js';
import { showLogin, refreshAuthInfo } from './auth.js';
import { initPet, normalizePet, syncPet, setPetHidden, setPetScale, setVideoSupport, debugSetPetState, PET_SKINS } from './pet.js';
import home from './views/home.js';
import plan from './views/plan.js';
import media from './views/media.js';
import dev from './views/dev.js';
import consult from './views/consult.js';
import fitness from './views/fitness.js';
import diet from './views/diet.js';
import play from './views/play.js';
import settings from './views/settings.js';

export const NAV = [
  { group: '概览', items: [{ key: 'home', hash: '#/home', label: '首页总览', ico: '⌂' }] },
  {
    group: '日常', items: [
      { key: 'plan', hash: '#/plan', label: '今日计划', ico: '☰' },
      { key: 'fitness', hash: '#/fitness', label: '健身计划', ico: '⬢' },
      { key: 'diet', hash: '#/diet', label: '饮食计划', ico: '◐' },
    ],
  },
  {
    group: '工作', items: [
      { key: 'media', hash: '#/media', label: '自媒体', ico: '◉' },
      { key: 'dev', hash: '#/dev', label: '开发工作', ico: '⌗' },
      { key: 'consult', hash: '#/consult', label: '咨询工作', ico: '✉\uFE0E' },
    ],
  },
  { group: '娱乐', items: [{ key: 'play', hash: '#/play', label: '游戏娱乐', ico: '◈' }] },
];

export const FOOT = [{ key: 'settings', hash: '#/settings', label: '数据与设置', ico: '⚙\uFE0E' }];

const ALL = [...NAV.flatMap(g => g.items), ...FOOT];
const TITLES = Object.fromEntries(ALL.map(i => [i.key, i.label]));

function stub(text) {
  return {
    render(el) {
      el.innerHTML = `<div class="view-inner"><div class="card"><div class="empty">
        <p class="empty-t">${text}</p></div></div></div>`;
    },
  };
}

/* 视图注册表：每个模块 export default { render(el) } */
const VIEWS = {
  home,
  plan,
  media,
  dev,
  consult,
  fitness,
  diet,
  play,
  settings,
};

const view = document.getElementById('view');
const pageTitle = document.getElementById('page-title');
const todayLabel = document.getElementById('today-label');
const alertBar = document.getElementById('alert-bar');
const alertText = document.getElementById('alert-text');
const alertAct = document.getElementById('alert-act');
const alertClose = document.getElementById('alert-close');

let currentKey = null;
let themeMode = 'auto';
let alertAction = null;

/* ---------- 提示条 ---------- */
export function showAlert(text, opts = {}) {
  alertBar.hidden = false;
  alertBar.classList.toggle('warn', !!opts.warn);
  alertText.textContent = text;
  if (opts.action) {
    alertAct.hidden = false;
    alertAct.textContent = opts.action.label;
    alertAction = opts.action.run;
  } else {
    alertAct.hidden = true;
    alertAction = null;
  }
}

export function hideAlert() {
  alertBar.hidden = true;
  alertAction = null;
}

/* ---------- 路由 ---------- */
export function currentRoute() {
  const raw = (location.hash || '#/home').replace(/^#\/?/, '');
  const key = raw.split('?')[0] || 'home';
  return VIEWS[key] ? key : 'home';
}

export function go(hash) {
  if (location.hash === hash) { render(); return; }
  location.hash = hash;
}

function errorView(el, err) {
  el.innerHTML = `<div class="view-inner"><div class="card"><div class="empty">
    <p class="empty-t">数据没能读出来</p>
    <p class="empty-s mono">${err}</p>
    <button class="btn btn-primary" id="retry-load" type="button">重试</button>
  </div></div></div>`;
  const btn = el.querySelector('#retry-load');
  if (btn) btn.addEventListener('click', () => boot());
}

let lastNavIndex = -1;
let animTimer = null;

export function render(opts = {}) {
  const key = currentRoute();
  const idx = ALL.findIndex(i => i.key === key);
  const dir = lastNavIndex < 0 ? 'same' : (idx > lastNavIndex ? 'next' : idx < lastNavIndex ? 'prev' : 'same');
  lastNavIndex = idx;

  currentKey = key;
  pageTitle.textContent = TITLES[key] || '工作台';
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('on', el.dataset.key === key);
  });

  view.dataset.dir = dir;
  if (opts.animate) {
    view.classList.remove('anim');
    void view.offsetWidth;          // 强制重排，让动画重新播放
    view.classList.add('anim');
    clearTimeout(animTimer);
    animTimer = setTimeout(() => view.classList.remove('anim'), 420);
  }

  view.scrollTop = 0;
  view.innerHTML = '';
  if (!store.state) { errorView(view, 'store 为空'); return; }
  try {
    VIEWS[key].render(view);
    const inner = view.querySelector('.view-inner');
    if (inner && !inner.querySelector('.page-foot')) {
      const foot = document.createElement('div');
      foot.className = 'page-foot';
      foot.textContent = store.mode === 'local'
        ? '工作台 v1.7 · 网页版 · 数据存在这个浏览器里，记得导出备份'
        : '工作台 v1.7 · 数据只在这台电脑上 · 自动保存并保留 backup';
      inner.appendChild(foot);
    }
    initReveal();
  } catch (err) {
    console.error(err);
    errorView(view, String((err && err.stack) || err));
  }
}

/* ---------- 进场的错落出现（IntersectionObserver） ---------- */
let revealIO = null;
let revealTimer = null;

function initReveal() {
  const items = [...view.querySelectorAll('.view-inner > *, .view-inner .card')];
  const seen = new Set();
  const list = [];
  for (const el of items) {
    if (seen.has(el)) continue;
    seen.add(el);
    list.push(el);
  }
  if (!list.length) return;

  if (revealIO) revealIO.disconnect();
  clearTimeout(revealTimer);

  if (!('IntersectionObserver' in window)) {
    list.forEach(el => el.classList.add('in'));
    return;
  }

  // 首屏内容直接显示（不做延迟），只有需要滚动才出现的内容才走进场动画
  const vh = view.clientHeight || window.innerHeight;
  const pending = [];
  list.forEach((el, i) => {
    el.style.setProperty('--i', String(Math.min(i, 10)));
    const rect = el.getBoundingClientRect();
    if (rect.top < vh * 0.92) {
      el.classList.add('in');
    } else {
      el.classList.add('reveal');
      pending.push(el);
    }
  });
  if (!pending.length) return;

  revealIO = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        revealIO.unobserve(e.target);
      }
    }
  }, { root: view, threshold: 0.06, rootMargin: '0px 0px -40px 0px' });

  pending.forEach(el => revealIO.observe(el));
  // 兜底：1.2 秒后强制显示，避免任何环境下卡在透明态
  revealTimer = setTimeout(() => pending.forEach(el => el.classList.add('in')), 1200);
}

export function refresh() { if (currentKey) render(); }

/* ---------- 主题 ---------- */
export function applyTheme(mode) {
  themeMode = mode === 'dark' || mode === 'light' ? mode : 'auto';
  const dark = themeMode === 'dark' || (themeMode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeMode = themeMode;
  /* 氛围层的模式标记跟着主题立即落定：不依赖下一帧 rAF（无头/后台标签页里帧会被压到很稀） */
  const ambient = document.getElementById('ambient');
  if (ambient) ambient.dataset.mode = dark ? 'dark' : 'light';
}

/* ---------- 保存状态灯 ---------- */
let fadeTimer = null;

function initSaveIndicator() {
  const el = document.getElementById('save-indicator');
  const txt = el.querySelector('.save-text');
  clearTimeout(fadeTimer);

  store.onStatus(({ status, error }) => {
    const label = {
      idle: store.lastSavedAt ? `已保存 ${hhmm(store.lastSavedAt)}` : '已保存',
      pending: '待保存',
      saving: '保存中',
      saved: store.lastSavedAt ? `已保存 ${hhmm(store.lastSavedAt)}` : '已保存',
      error: '未保存 · 重试',
    }[status] || '已保存';

    txt.textContent = label;
    el.dataset.state = status;

    if (status === 'saved') {
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => { el.dataset.state = 'idle'; }, 2000);
    }
    if (status === 'error') {
      /* 会话过期/被踢：别让用户对着数据干着急，直接弹登录 */
      if (/登录|401/.test(error || '')) {
        showLogin(() => location.reload());
        return;
      }
      showAlert(`数据没能写入文件：${error || '未知错误'}（内容还在页面上，可重试）`, {
        action: { label: '重试', run: () => store.flush() },
      });
    } else {
      hideAlert();
    }
  });

  el.addEventListener('click', () => {
    if (store.status === 'error') store.flush();
  });
  alertAct.addEventListener('click', () => { if (alertAction) alertAction(); });
  alertClose.addEventListener('click', hideAlert);
}

/* ---------- 导航（顶部横向） ---------- */
function buildNav() {
  const list = document.getElementById('nav-list');
  if (!list) return;
  list.innerHTML = ALL.map((it) => `<a class="nav-item" href="${it.hash}" data-key="${it.key}" title="${it.label}">
      <span class="nav-ico">${it.ico}</span><span class="nav-label">${it.label}</span>
    </a>`).join('');
}

function renderToday() {
  const d = new Date();
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  todayLabel.textContent = `${fmtFullCN(d)}  ${clock}`;
}

/* ---------- 启动 ---------- */
async function boot() {
  buildNav();
  renderToday();
  applyTheme('dark');
  initAmbient();

  try {
    await store.load();
  } catch (e) {
    if (e && e.name === 'AuthRequiredError') {
      /* 服务器要求登录：弹登录页，登录成功后整页刷新接着启动 */
      showLogin(() => location.reload());
      return;
    }
    console.error(e);
    store.state = null;
    render();
    showAlert('读不到数据文件，请确认服务窗口还在运行，然后点「重试」。');
    return;
  }

  refreshAuthInfo();   // 暖一下登录状态缓存（设置页的「退出登录」按钮要用）

  applyTheme(store.state.settings?.theme || 'dark');
  initSaveIndicator();
  store.subscribe(() => refresh());

  /* 桌面宠物 */
  initPet();
  window.addEventListener('hashchange', () => render({ animate: true }));

  /* 手动保存按钮 */
  const saveBtn = document.getElementById('save-now');
  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      saveBtn.classList.add('busy');
      try {
        await store.flush();
        if (store.status === 'error') {
          if (/登录|401/.test(store.error || '')) {
            showLogin(() => location.reload());
          } else {
            toast('保存失败：' + (store.error || '未知错误'));
          }
        } else {
          toast('已保存到 data.json');
        }
      } finally {
        saveBtn.classList.remove('busy');
        setTimeout(() => saveBtn.classList.remove('done'), 900);
      }
    });
  }

  /* 深浅色切换（顶部导航） */
  const themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    const syncPressed = () => themeBtn.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'light'));
    syncPressed();
    themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(next);
      store.update(s => {
        s.settings.theme = next;
        s.settings.themeChoiceMigrated = true;
      }, { silent: true });
      syncPressed();
      renderToday();
    });
  }

  if (store.brokenBackup) {
    showAlert(`上次的数据文件损坏，已改名保存为 ${store.brokenBackup}，本次以空数据启动。`, { warn: true });
  }

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (themeMode === 'auto') applyTheme('auto');
  });

  window.addEventListener('beforeunload', (e) => {
    if (store.status === 'pending' || store.status === 'saving' || store.status === 'error') {
      e.preventDefault();
      e.returnValue = '数据还没写入文件，确定要离开吗？';
      return e.returnValue;
    }
  });

  /* ---------- 全局快捷键 ---------- */
  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = String(e.key || '').toLowerCase();

    if (key === 's') {
      e.preventDefault();
      store.flush();
      return;
    }
    if (key === 'k') {
      e.preventDefault();
      if (currentRoute() !== 'home') {
        location.hash = '#/home';
        setTimeout(() => document.getElementById('memo-input')?.focus(), 120);
      } else {
        document.getElementById('memo-input')?.focus();
      }
      return;
    }
    if (/^[1-9]$/.test(e.key)) {
      const idx = Number(e.key) - 1;
      if (ALL[idx]) { e.preventDefault(); go(ALL[idx].hash); }
    }
  });

  render();
  document.documentElement.dataset.booted = '1';

  /* 网页版（静态托管）注册 Service Worker：加到手机主屏后离线也能打开 */
  if (store.mode === 'local' && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }

  // 供自动化测试与排查使用
  window.__wb = {
    store, render, refresh, applyTheme, mode: store.mode,
    pet: { initPet, normalizePet, syncPet, setPetHidden, setPetScale, setVideoSupport, debugSetPetState, PET_SKINS },
  };
}

boot();
