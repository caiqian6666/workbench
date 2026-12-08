/* 工作台 · 数据与设置：数据文件状态 / 备份 / 恢复 / 清空 / 外观 */

import { store, COLLECTIONS, emptyState, normalize } from '../store.js';
import { esc, today, fmtCN, nf, pad2 } from '../util.js';
import { openModal, confirmDanger, toast } from '../ui.js';
import { localUsage } from '../persist.js';
import { showPet, hidePet, resetPet, syncPet, setPetHidden, setPetScale, normalizePet } from '../pet.js';
import { getAuthInfo, logoutAndReload } from '../auth.js';

const PET_NAMES = { custom: '立绘', feiyu: '大肥鱼' };

const LABELS = {
  dayPlans: '今日计划', todos: '待办', memos: '备忘',
  contents: '选题', publishStats: '发布数据', accounts: '账号',
  projects: '项目', tasks: '任务', devLogs: '开发日志',
  clients: '客户', sessions: '咨询记录',
  fitnessPlan: '训练计划', workouts: '训练记录', bodyMetrics: '身体数据',
  meals: '饮食记录', foodLibrary: '常用食物',
  games: '游戏', playLogs: '时长记录', leisure: '放松清单',
};

let meta = null;
let backups = null;
let lastBackupFile = null;

async function fetchMeta() {
  try { meta = await (await fetch('/api/meta', { cache: 'no-store' })).json(); } catch { meta = null; }
}
async function fetchBackups() {
  try { backups = (await (await fetch('/api/backups', { cache: 'no-store' })).json()).files || []; } catch { backups = []; }
}

export function buildBackupJson() {
  return JSON.stringify(store.state, null, 2);
}

function download(filename, text) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 200);
}

function sizeText(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

function countsRow() {
  return COLLECTIONS.map(c => {
    const n = (store.state[c] || []).length;
    return `<div class="stat"><b>${n}</b><span>${LABELS[c] || c}</span></div>`;
  }).join('');
}

function backupRows() {
  if (!backups) return '<div class="row row-static"><span class="row-sub">读取中…</span></div>';
  if (!backups.length) return '<div class="row row-static"><span class="row-sub">还没有备份文件</span></div>';
  return backups.slice(0, 10).map(b => `<div class="row row-static">
    <span class="row-main">
      <span class="row-title mono">${esc(b.name)}</span>
      <span class="row-sub">${esc(String(b.time).replace('T', ' '))} · ${sizeText(b.size)}</span>
    </span>
    <span class="row-actions" style="opacity:1">
      <button class="btn btn-sm" type="button" data-act="restore-backup" data-name="${esc(b.name)}">恢复到此版本</button>
    </span>
  </div>`).join('');
}

function paint(el) {
  const s = store.state;
  const theme = s.settings?.theme || 'auto';
  const totalItems = COLLECTIONS.reduce((a, c) => a + (s[c] || []).length, 0);
  const isLocal = store.mode === 'local';
  const petList = normalizePet(s.settings?.pet).list;
  const auth = getAuthInfo();
  const canLogout = store.mode === 'server' && !!auth && !!auth.loginEnabled;

  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>数据与设置</h2>
      <span class="page-sub">${isLocal ? '数据存在这个浏览器里' : '数据只存在这台电脑上'}</span>
    </div>

    <div class="stack">
      <section class="card">
        <div class="card-hd"><h3>数据状态</h3><div class="spacer"></div>
          <span class="hint">${isLocal ? '已保存在浏览器' : (meta ? (meta.exists ? '已落盘' : '文件尚未创建') : '读取中…')}</span></div>
        <div class="card-bd">
          ${isLocal ? `
          <dl class="kv">
            <dt>存储位置</dt>
            <dd>当前浏览器的本地存储（localStorage）</dd>
            <dt>占用空间</dt>
            <dd>${sizeText(localUsage())}</dd>
            <dt>最后写入</dt>
            <dd>${store.lastSavedAt ? esc(String(store.lastSavedAt).replace('T', ' ')) : '—'}</dd>
          </dl>
          <p class="text-xs text-faint mt-12">换浏览器、清缓存或无痕模式都会看不到这份数据，重要内容记得定期「导出备份文件」。</p>
          ` : `
          <dl class="kv">
            <dt>数据文件</dt>
            <dd class="mono" id="data-path">${esc(meta?.dataFile || '—')}</dd>
            <dt>文件大小</dt>
            <dd>${meta ? sizeText(meta.size) : '—'}</dd>
            <dt>最后写入</dt>
            <dd>${store.lastSavedAt ? esc(String(store.lastSavedAt).replace('T', ' ')) : (meta?.mtime ? esc(String(meta.mtime).replace('T', ' ')) : '—')}</dd>
            <dt>备份目录</dt>
            <dd class="mono">${esc(meta?.backupDir || '—')}</dd>
          </dl>`}
          <div class="stat-row mt-16">${countsRow()}</div>
          <p class="text-xs text-faint mt-12">共 ${totalItems} 条记录 · ${isLocal ? '数据只在这台设备的浏览器里，不会上传' : '备份与导出都在本机，不会上传任何地方'}</p>
        </div>
        ${isLocal ? '' : `<div class="card-ft flex gap-8">
          <button class="btn" type="button" data-act="copy-path">复制数据文件路径</button>
          <button class="btn" type="button" data-act="open-folder">打开数据文件夹</button>
          ${canLogout ? '<button class="btn btn-ghost" type="button" data-act="logout">退出登录</button>' : ''}
        </div>`}
      </section>

      <section class="card">
        <div class="card-hd"><h3>备份与恢复</h3><div class="spacer"></div>
          <span class="hint">${isLocal ? '网页版用文件备份' : (backups ? backups.length + ' 份备份' : '读取中…')}</span></div>
        <div class="card-bd flex gap-8 flex-wrap">
          ${isLocal ? '' : '<button class="btn btn-primary" type="button" data-act="backup-now">立即备份</button>'}
          <button class="btn ${isLocal ? 'btn-primary' : ''}" type="button" data-act="export">导出备份文件</button>
          <button class="btn" type="button" data-act="import">从文件恢复</button>
          ${isLocal ? '' : '<button class="btn" type="button" data-act="open-folder">打开所在文件夹</button>'}
          <input type="file" id="import-file" accept=".json,application/json" class="hidden">
        </div>
        ${isLocal ? `<div class="card-bd"><p class="text-sm text-muted">网页版没有服务器，所以没有"立即备份"这一项：点「导出备份文件」会把当前数据存成一个 JSON 文件，换设备时用「从文件恢复」导回去。</p></div>` : `<div class="card-bd flush">
          ${backupRows()}
        </div>`}
        ${lastBackupFile ? `<div class="card-ft text-sm text-muted">刚生成的备份：<span class="mono">${esc(lastBackupFile)}</span></div>` : ''}
      </section>

      <section class="card">
        <div class="card-hd"><h3>外观</h3></div>
        <div class="card-bd">
          <div class="seg">
            <button type="button" class="${theme === 'auto' ? 'on' : ''}" data-act="theme" data-theme="auto">跟随系统</button>
            <button type="button" class="${theme === 'light' ? 'on' : ''}" data-act="theme" data-theme="light">浅色</button>
            <button type="button" class="${theme === 'dark' ? 'on' : ''}" data-act="theme" data-theme="dark">深色</button>
          </div>
          <p class="text-xs text-faint mt-12">主题会写进数据文件，下次打开还是这个。</p>
        </div>
      </section>

      <section class="card">
        <div class="card-hd">
          <h3>桌面宠物</h3>
          <div class="spacer"></div>
          <span class="hint">${petList.filter(p => !p.hidden).length}/${petList.length} 只在桌面上</span>
        </div>
        <div class="card-bd">
          <div class="pet-rows">
            ${petList.map(p => `<div class="pet-row" data-pet="${esc(p.id)}">
              <span class="pet-row-name">${esc(PET_NAMES[p.id] || p.id)}</span>
              <span class="hint pet-row-state">${p.hidden ? '已隐藏' : '在桌面上'}</span>
              <div class="spacer"></div>
              <input class="pet-scale" type="range" min="70" max="140" step="5"
                     value="${Math.round(p.scale * 100)}" data-act="pet-scale" data-id="${esc(p.id)}"
                     aria-label="${esc(PET_NAMES[p.id] || p.id)}的大小">
              <span class="mono text-xs pet-row-scale">${Math.round(p.scale * 100)}%</span>
              <button class="btn btn-sm" type="button" data-act="pet-toggle" data-id="${esc(p.id)}">${p.hidden ? '显示' : '隐藏'}</button>
            </div>`).join('')}
          </div>
          <div class="flex flex-wrap gap-8 mt-12">
            <button class="btn" type="button" data-act="pet-show-all">两只都显示</button>
            <button class="btn" type="button" data-act="pet-show">显示宠物</button>
            <button class="btn" type="button" data-act="pet-hide">隐藏宠物</button>
            <button class="btn btn-ghost" type="button" data-act="pet-reset">回到原位</button>
          </div>
          <p class="text-xs text-faint mt-12">可以直接拖动它们；拖到卡片上边缘会停在卡片上。点一下会说话，双击有反应（大肥鱼是动画，会打瞌睡）。位置和大小都记在数据里。</p>
        </div>
      </section>

      <section class="card danger-zone">
        <div class="card-hd"><h3 class="text-danger">清空全部数据</h3></div>
        <div class="card-bd">
          <p class="text-sm text-muted mb-12">清空前会自动备份一份，但清空后页面上的东西都会消失，请确认真的不需要了。</p>
          <button class="btn btn-danger" type="button" data-act="clear-all">清空全部数据…</button>
        </div>
      </section>

      <section class="card">
        <div class="card-hd"><h3>关于</h3></div>
        <div class="card-bd text-sm text-muted">
          <p>工作台 v1.0 · 个人自用的本地工作生活 App。</p>
          <p class="mt-8">启动：双击 <span class="mono">serve.bat</span>，浏览器打开 <span class="mono">http://127.0.0.1:8787</span>；关闭那个命令行窗口即停止服务。</p>
          <p class="mt-8">数据：全部写在 <span class="mono">data.json</span>，备份在同一目录的 <span class="mono">backups\\</span> 里。换电脑时把 <span class="mono">data.json</span> 拷过去即可。</p>
          <p class="mt-8">注意：同时只开一个标签页，多开不会自动同步。</p>
        </div>
      </section>
    </div>
  </div>`;

  bind(el);
}

function bind(el) {
  /* 登录 */
  el.querySelectorAll('[data-act="logout"]').forEach(b => b.addEventListener('click', () => { logoutAndReload(); }));

  /* 桌面宠物 */
  el.querySelectorAll('[data-act="pet-show"]').forEach(b => b.addEventListener('click', () => { showPet(); toast('宠物已显示'); paint(el); }));
  el.querySelectorAll('[data-act="pet-hide"]').forEach(b => b.addEventListener('click', () => { hidePet(); toast('宠物已隐藏'); paint(el); }));
  el.querySelectorAll('[data-act="pet-show-all"]').forEach(b => b.addEventListener('click', () => { showPet(); toast('两只都回来了'); paint(el); }));
  el.querySelectorAll('[data-act="pet-reset"]').forEach(b => b.addEventListener('click', () => { resetPet(); toast('宠物回到原位'); paint(el); }));

  /* 单只：显隐 / 大小 */
  el.querySelectorAll('[data-act="pet-toggle"]').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id;
    const cfg = normalizePet(store.state.settings?.pet).list.find(p => p.id === id);
    const nextHidden = !(cfg && cfg.hidden);
    setPetHidden(id, nextHidden);
    const row = b.closest('.pet-row');
    b.textContent = nextHidden ? '显示' : '隐藏';
    if (row) {
      const state = row.querySelector('.pet-row-state');
      if (state) state.textContent = nextHidden ? '已隐藏' : '在桌面上';
    }
    toast(nextHidden ? '已收起一只' : '放出来啦');
  }));
  el.querySelectorAll('[data-act="pet-scale"]').forEach(inp => inp.addEventListener('input', () => {
    const id = inp.dataset.id;
    setPetScale(id, Number(inp.value) / 100);
    const row = inp.closest('.pet-row');
    const label = row && row.querySelector('.pet-row-scale');
    if (label) label.textContent = inp.value + '%';
  }));

  /* 主题 */
  el.querySelectorAll('[data-act="theme"]').forEach(b => b.addEventListener('click', () => {
    const mode = b.dataset.theme;
    store.update(s => { s.settings.theme = mode; }, { silent: true });
    applyThemeLocal(mode);
    paint(el);
    toast('主题已切换');
  }));

  /* 备份 */
  el.querySelectorAll('[data-act="backup-now"]').forEach(b => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      await store.flush();
      const r = await (await fetch('/api/backup', { method: 'POST' })).json();
      if (!r.ok) throw new Error(r.error || '备份失败');
      lastBackupFile = r.file;
      toast(`已备份：${r.file}`);
      await fetchBackups();
      paint(el);
    } catch (e) {
      toast('备份失败：' + e.message);
    } finally {
      b.disabled = false;
    }
  }));

  el.querySelectorAll('[data-act="open-folder"]').forEach(b => b.addEventListener('click', async () => {
    try { await fetch('/api/open-folder', { method: 'POST' }); toast('已打开数据文件夹'); }
    catch { toast('打不开文件夹'); }
  }));

  el.querySelectorAll('[data-act="copy-path"]').forEach(b => b.addEventListener('click', async () => {
    const path = meta?.dataFile || '';
    try { await navigator.clipboard.writeText(path); toast('路径已复制'); }
    catch { toast('复制失败，请手动选中上面的路径'); }
  }));

  /* 导出 */
  el.querySelectorAll('[data-act="export"]').forEach(b => b.addEventListener('click', async () => {
    await store.flush();
    const d = new Date();
    const name = `工作台备份-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`;
    download(name, buildBackupJson());
    toast('已导出 ' + name);
  }));

  /* 从文件恢复 */
  const fileInput = el.querySelector('#import-file');
  el.querySelectorAll('[data-act="import"]').forEach(b => b.addEventListener('click', () => fileInput.click()));
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    const text = await f.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { toast('这个文件不是合法的 JSON'); fileInput.value = ''; return; }
    if (!parsed || typeof parsed !== 'object' || (!parsed.version && !Array.isArray(parsed.memos) && !Array.isArray(parsed.todos))) {
      toast('这个文件不像是工作台的备份');
      fileInput.value = '';
      return;
    }
    const count = COLLECTIONS.reduce((a, c) => a + (Array.isArray(parsed[c]) ? parsed[c].length : 0), 0);
    const m = openModal({
      title: '确认从备份恢复',
      body: `<p>文件里有 <b>${count}</b> 条记录，导出时间 ${esc(parsed.updatedAt ? String(parsed.updatedAt).replace('T', ' ') : '未知')}。</p>
        <p class="mt-8 text-danger">恢复会覆盖当前全部数据（会先自动备份一份）。</p>
        <label class="check mt-12"><input type="checkbox" id="confirm-import"> 我确认覆盖当前数据</label>`,
      actions: [
        { label: '取消' },
        {
          label: '恢复', kind: 'danger', id: 'do-import', disabled: true, run: async () => {
            await doRestore(parsed);
            fileInput.value = '';
          },
        },
      ],
    });
    const chk = m.el.querySelector('#confirm-import');
    const btn = m.el.querySelector('#do-import');
    chk.addEventListener('change', () => { btn.disabled = !chk.checked; });
  });

  /* 备份历史恢复 */
  el.querySelectorAll('[data-act="restore-backup"]').forEach(b => b.addEventListener('click', async () => {
    const name = b.dataset.name;
    const m = openModal({
      title: '恢复到此版本',
      body: `<p>将把数据替换成备份 <span class="mono">${esc(name)}</span> 的内容。</p>
        <p class="mt-8 text-danger">当前数据会先自动备份一份，然后被覆盖。</p>
        <label class="check mt-12"><input type="checkbox" id="confirm-restore"> 我确认覆盖</label>`,
      actions: [
        { label: '取消' },
        {
          label: '恢复', kind: 'danger', id: 'do-restore', disabled: true, run: async () => {
            const r = await (await fetch('/api/restore', { method: 'POST', body: JSON.stringify({ name }) })).json();
            if (!r.ok) throw new Error(r.error || '恢复失败');
            await reloadAll();
            toast('已恢复：' + name);
          },
        },
      ],
    });
    const chk = m.el.querySelector('#confirm-restore');
    const btn = m.el.querySelector('#do-restore');
    chk.addEventListener('change', () => { btn.disabled = !chk.checked; });
  }));

  /* 清空 */
  el.querySelectorAll('[data-act="clear-all"]').forEach(b => b.addEventListener('click', async () => {
    const yes = await confirmDanger({
      title: '清空全部数据',
      text: '这会删除所有模块的数据，并且无法撤销（会先自动备份一份）。',
      expectWord: '清空',
      okText: '确认清空',
    });
    if (!yes) return;
    await store.flush();
    if (store.mode !== 'local') await fetch('/api/backup', { method: 'POST' });
    const empty = emptyState();
    empty.settings = { ...store.state.settings };
    store.replaceAll(empty);
    await store.flush();
    if (store.mode !== 'local') await fetchBackups();
    toast(store.mode === 'local' ? '已清空这台浏览器里的数据' : '已清空，备份还在 backups 目录里');
    paint(el);
  }));
}

async function doRestore(parsed) {
  await store.flush();
  if (store.mode !== 'local') await fetch('/api/backup', { method: 'POST' });  // 服务端才做保护性备份
  store.replaceAll(normalize(parsed));
  await store.flush();
  toast('已恢复');
  location.hash = '#/home';
  setTimeout(() => location.reload(), 150);
}

async function reloadAll() {
  await store.load();
  await fetchMeta();
  await fetchBackups();
  location.hash = '#/home';
  location.reload();
}

function applyThemeLocal(mode) {
  const dark = mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeMode = mode;
}

export default {
  render(el) {
    paint(el);
    if (store.mode === 'local') return;   // 网页版没有服务端接口
    if (!meta) fetchMeta().then(() => { if (document.getElementById('view').contains(el)) paint(el); });
    if (!backups) fetchBackups().then(() => { if (document.getElementById('view').contains(el)) paint(el); });
  },
};
