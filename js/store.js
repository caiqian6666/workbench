/* 工作台 · 状态与持久化
   唯一允许改数据的地方。视图只能调 update()，不能直接改 state。
   写入节奏：改动 300ms 防抖 → 落盘（本地服务写 data.json / 网页版写 localStorage）。 */

import { uid } from './util.js';
import { loadState, saveState, API_PATH } from './persist.js';

export const COLLECTIONS = [
  'dayPlans', 'todos', 'memos',
  'contents', 'publishStats', 'accounts',
  'projects', 'tasks', 'devLogs',
  'clients', 'sessions',
  'fitnessPlan', 'workouts', 'bodyMetrics',
  'meals', 'foodLibrary',
  'games', 'playLogs', 'leisure',
];

export const API = '/api/state';

export function emptyState() {
  const s = {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: { theme: 'dark', themeChoiceMigrated: true },
  };
  for (const c of COLLECTIONS) s[c] = [];
  return s;
}

/** 把磁盘上的旧/残缺数据补成完整结构，绝不因为缺字段而崩 */
export function normalize(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  const out = { ...base, ...raw };
  out.version = Number(raw.version) || 1;
  out.settings = { ...base.settings, ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}) };
  // 旧版本默认「跟随系统」；这一版默认深色，只在老数据上做一次切换
  if (!out.settings.theme) out.settings.theme = 'dark';
  if (out.settings.theme === 'auto' && !out.settings.themeChoiceMigrated) {
    out.settings.theme = 'dark';
    out.settings.themeChoiceMigrated = true;
  }
  for (const c of COLLECTIONS) {
    out[c] = Array.isArray(raw[c]) ? raw[c] : [];
  }
  return out;
}

class Store {
  constructor() {
    this.apiBase = '';          // 浏览器里为空（同源）；Node 测试可指向 http://127.0.0.1:port
    this.mode = null;           // 'server' | 'local'
    this.state = null;
    this.status = 'idle';      // idle | pending | saving | saved | error
    this.error = null;
    this.lastSavedAt = null;
    this.brokenBackup = null;
    this.firstRun = false;
    this._timer = null;
    this._saving = null;
    this._dirty = false;
    this._subs = new Set();
    this._statusSubs = new Set();
  }

  /* ---------- 读取 ---------- */
  async load() {
    const r = await loadState(this.apiBase);
    this.mode = r.mode;
    this.brokenBackup = r.brokenBackup || null;
    if (r.data) {
      this.state = normalize(r.data);
    } else {
      this.state = emptyState();
      this.firstRun = true;
    }
    this._emitStatus();
    if (this.firstRun) await this.save();  // 首次启动就把空结构落盘
    return this.state;
  }

  /* ---------- 订阅 ---------- */
  subscribe(fn) {
    this._subs.add(fn);
    return () => this._subs.delete(fn);
  }

  onStatus(fn) {
    this._statusSubs.add(fn);
    fn(this._statusPayload());
    return () => this._statusSubs.delete(fn);
  }

  _statusPayload() {
    return { status: this.status, lastSavedAt: this.lastSavedAt, error: this.error };
  }

  _emitStatus() {
    const p = this._statusPayload();
    for (const fn of this._statusSubs) { try { fn(p); } catch (e) { console.error(e); } }
  }

  setStatus(s) {
    this.status = s;
    this._emitStatus();
  }

  /* ---------- 写入 ---------- */
  update(fn, opts = {}) {
    if (!this.state) throw new Error('store 尚未加载');
    const draft = this.state;
    const ret = fn(draft);
    draft.updatedAt = new Date().toISOString();
    this._schedule();
    if (!opts.silent) {
      for (const cb of this._subs) { try { cb(draft); } catch (e) { console.error(e); } }
    }
    return ret;
  }

  _schedule(delay = 300) {
    this.setStatus('pending');
    clearTimeout(this._timer);
    this._timer = setTimeout(() => { this._timer = null; this.save(); }, delay);
  }

  flush() {
    clearTimeout(this._timer);
    this._timer = null;
    return this.save();
  }

  async save() {
    if (this._saving) { this._dirty = true; return this._saving; }
    if (!this.state) return;
    this.setStatus('saving');
    this._saving = (async () => {
      try {
        const r = await saveState(this.apiBase, this.state);
        this.mode = r.mode;
        this.lastSavedAt = r.savedAt || new Date().toISOString();
        this.error = null;
        this.setStatus('saved');
      } catch (e) {
        this.error = e && e.message ? e.message : String(e);
        this.setStatus('error');
      } finally {
        this._saving = null;
        if (this._dirty) { this._dirty = false; this._schedule(0); }
      }
    })();
    return this._saving;
  }

  /* ---------- 集合操作 ---------- */
  list(col) {
    return Array.isArray(this.state?.[col]) ? this.state[col] : [];
  }

  find(col, id) {
    return this.list(col).find(x => x.id === id) || null;
  }

  add(col, item) {
    const it = { id: uid(), createdAt: new Date().toISOString(), ...item };
    this.update(s => { s[col].push(it); });
    return it;
  }

  patch(col, id, patch) {
    return this.update(s => {
      const it = s[col].find(x => x.id === id);
      if (it) Object.assign(it, patch);
      return it;
    });
  }

  /** 删除并返回恢复函数（供撤销用） */
  remove(col, id) {
    const arr = this.list(col);
    const idx = arr.findIndex(x => x.id === id);
    if (idx < 0) return null;
    const item = arr[idx];
    this.update(s => {
      const i = s[col].findIndex(x => x.id === id);
      if (i >= 0) s[col].splice(i, 1);
    });
    return () => this.update(s => { if (Array.isArray(s[col])) s[col].splice(idx, 0, item); });
  }

  /** 整表替换（导入恢复用） */
  replaceAll(raw) {
    const next = normalize(raw);
    this.state = next;
    for (const cb of this._subs) { try { cb(next); } catch (e) { console.error(e); } }
    return this.flush();
  }
}

export const store = new Store();
export default store;
