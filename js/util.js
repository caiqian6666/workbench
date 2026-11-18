/* 工作台 · 通用工具（无副作用，可单测） */

export const pad2 = (n) => String(n).padStart(2, '0');

export function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

/** 本地时区 YYYY-MM-DD */
export function ymd(d = new Date()) {
  const t = d instanceof Date ? d : new Date(d);
  return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`;
}

export function today() { return ymd(new Date()); }

export function parseYMD(s) {
  if (!s) return null;
  const [y, m, d] = String(s).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseYMD(s);
  if (!d) return s;
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function addMonths(s, n) {
  const d = parseYMD(s || today());
  if (!d) return s;
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  return ymd(d);
}

const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function weekdayCN(s) {
  const d = s instanceof Date ? s : parseYMD(s);
  return d ? WD[d.getDay()] : '';
}

/** 11月15日；跨年时带年份 */
export function fmtCN(s) {
  const d = s instanceof Date ? s : parseYMD(s);
  if (!d) return '';
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  return `${sameYear ? '' : d.getFullYear() + '年'}${d.getMonth() + 1}月${d.getDate()}日`;
}

export function fmtFullCN(s) {
  const d = s instanceof Date ? s : parseYMD(s);
  if (!d) return '';
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${WD[d.getDay()]}`;
}

/** 本周一（本地 00:00） */
export function weekStartDate(base = new Date()) {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  const dow = d.getDay();          // 0=周日
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diff);
  return d;
}

export function weekRange(base = new Date()) {
  const s = weekStartDate(base);
  const e = new Date(s);
  e.setDate(e.getDate() + 6);
  return { start: ymd(s), end: ymd(e) };
}

export function monthRange(base = new Date()) {
  const d = new Date(base);
  const s = new Date(d.getFullYear(), d.getMonth(), 1);
  const e = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return { start: ymd(s), end: ymd(e) };
}

export function inRange(dateStr, startStr, endStr) {
  return !!dateStr && dateStr >= startStr && dateStr <= endStr;
}

export function daysBetween(a, b) {
  const da = parseYMD(a), db = parseYMD(b);
  if (!da || !db) return 0;
  return Math.round((db - da) / 86400000);
}

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function nf(n) {
  const v = Number(n) || 0;
  return v.toLocaleString('zh-CN');
}

export function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function round1(v) {
  return Math.round((Number(v) || 0) * 10) / 10;
}

/** 小时数 → 1h30m / 45m */
export function hoursText(h) {
  const n = Number(h) || 0;
  if (n <= 0) return '0';
  const hh = Math.floor(n);
  const mm = Math.round((n - hh) * 60);
  if (mm === 0) return `${hh}h`;
  if (hh === 0) return `${mm}m`;
  return `${hh}h${mm}m`;
}

export function minutesText(m) {
  const n = Number(m) || 0;
  if (n < 60) return `${n} 分钟`;
  return `${Math.floor(n / 60)} 小时${n % 60 ? ' ' + (n % 60) + ' 分' : ''}`;
}

export function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

export function debounce(fn, ms = 300) {
  let t = null;
  const wrapped = (...args) => {
    clearTimeout(t);
    t = setTimeout(() => { t = null; fn(...args); }, ms);
  };
  wrapped.cancel = () => { clearTimeout(t); t = null; };
  return wrapped;
}

export function hhmm(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) {
    const m = String(iso).match(/(\d{2}):(\d{2})/);
    return m ? `${m[1]}:${m[2]}` : '';
  }
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

export function sortBy(arr, key, desc = false) {
  const out = [...arr];
  out.sort((a, b) => {
    const va = a[key] ?? '';
    const vb = b[key] ?? '';
    if (va === vb) return 0;
    return (va > vb ? 1 : -1) * (desc ? -1 : 1);
  });
  return out;
}

/** 生成 0..n-1 */
export function seq(n) { return Array.from({ length: n }, (_, i) => i); }

/** 取对象某字段的字符首字，用于无图封面 */
export function initial(text) {
  const s = String(text || '').trim();
  return s ? s.slice(0, 1) : '·';
}
