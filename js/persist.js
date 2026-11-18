/* 工作台 · 持久化适配层
   同一套前端跑两种环境：
   - server：本地 PowerShell 服务，数据写 data.json（电脑版）
   - local ：纯静态托管（手机/别人的电脑），数据写浏览器 localStorage（网页版）
   上层 store.js 不用关心用哪种。 */

export const API_PATH = '/api/state';
export const LOCAL_KEY = 'workbench.state.v1';

export function isLocalStorageUsable() {
  try {
    const k = '__wb_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch { return false; }
}

/** server 有 /api/meta 且返回 dataFile；其余情况一律当网页版 */
export async function detectMode(apiBase = '') {
  if (apiBase) return 'server';
  try {
    const res = await fetch('/api/meta', { cache: 'no-store' });
    if (res.ok) {
      const j = await res.json().catch(() => null);
      if (j && j.ok === true && j.dataFile) return 'server';
    }
  } catch { /* 静态托管没有这个接口 */ }
  return 'local';
}

export async function loadState(apiBase = '') {
  const mode = await detectMode(apiBase);

  if (mode === 'server') {
    const res = await fetch(apiBase + API_PATH, { cache: 'no-store' });
    const json = await res.json();
    return { mode, data: json.data ?? null, brokenBackup: json.brokenBackup || null };
  }

  if (!isLocalStorageUsable()) {
    throw new Error('浏览器的本地存储不可用（无痕模式或隐私设置限制）');
  }

  const raw = localStorage.getItem(LOCAL_KEY);
  if (!raw) return { mode, data: null, brokenBackup: null };

  try {
    return { mode, data: JSON.parse(raw), brokenBackup: null };
  } catch {
    // 坏数据不覆盖：另存一份，再以空数据启动
    const name = 'broken-' + Date.now();
    try { localStorage.setItem(LOCAL_KEY + '.' + name, raw); } catch { }
    localStorage.removeItem(LOCAL_KEY);
    return { mode, data: null, brokenBackup: '浏览器的本地数据（已另存为 ' + LOCAL_KEY + '.' + name + '）' };
  }
}

export async function saveState(apiBase = '', state) {
  const mode = await detectMode(apiBase);
  const payload = JSON.stringify(state);

  if (mode === 'server') {
    const res = await fetch(apiBase + API_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: payload,
      cache: 'no-store',
    });
    let json = {};
    try { json = await res.json(); } catch { }
    if (!res.ok || json.ok === false) throw new Error(json.error || `HTTP ${res.status}`);
    return { mode, savedAt: json.savedAt || new Date().toISOString() };
  }

  try {
    localStorage.setItem(LOCAL_KEY, payload);
  } catch (e) {
    throw new Error('浏览器存储写入失败（可能空间已满）：' + (e && e.message ? e.message : e));
  }
  return { mode, savedAt: new Date().toISOString() };
}

/** 网页版当前占用的存储体积（字节） */
export function localUsage() {
  try {
    const raw = localStorage.getItem(LOCAL_KEY) || '';
    return new Blob([raw]).size;
  } catch { return 0; }
}
