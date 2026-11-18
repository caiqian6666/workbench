/* 工作台 · 轻量图表（纯 SVG，无依赖）
   所有函数返回 HTML 字符串，视图直接插进 innerHTML。 */

import { esc, nf, num } from './util.js';

const PALETTE = ['#2563eb', '#0ea5e9', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444'];

function shortNum(n) {
  const v = Number(n) || 0;
  if (v >= 100000000) return (v / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return nf(v);
}

/**
 * 面积折线图
 * data: [{ label, value }]
 */
export function areaChart(data, opts = {}) {
  const rows = (data || []).map(d => ({ label: d.label, value: num(d.value) }));
  if (!rows.length) return emptyChart('还没有数据');
  const W = 900, H = opts.height || 148;
  const padL = 6, padR = 6, padT = 22, padB = 24;
  const max = Math.max(1, ...rows.map(r => r.value));
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const step = rows.length > 1 ? innerW / (rows.length - 1) : 0;
  const color = opts.color || PALETTE[0];

  const pts = rows.map((r, i) => {
    const x = padL + (rows.length > 1 ? step * i : innerW / 2);
    const y = padT + innerH - (r.value / max) * innerH;
    return { x, y, ...r };
  });

  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${padT + innerH} L${pts[0].x.toFixed(1)},${padT + innerH} Z`;
  const gid = 'g' + Math.random().toString(36).slice(2, 8);

  const grid = [0.25, 0.5, 0.75].map(p =>
    `<line x1="${padL}" x2="${W - padR}" y1="${(padT + innerH * p).toFixed(1)}" y2="${(padT + innerH * p).toFixed(1)}"
       stroke="var(--line-soft)" stroke-width="1" stroke-dasharray="3 4"/>`).join('');

  const dots = pts.map(p =>
    `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="var(--card)" stroke="${color}" stroke-width="2">
       <title>${esc(p.label)}：${shortNum(p.value)}</title>
     </circle>`).join('');

  // 只标首、中、尾三个横轴标签，避免拥挤
  const labelIdx = rows.length <= 3
    ? rows.map((_, i) => i)
    : [0, Math.floor((rows.length - 1) / 2), rows.length - 1];
  const xlabels = labelIdx.map(i => {
    const p = pts[i];
    const anchor = i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle';
    return `<text x="${p.x.toFixed(1)}" y="${H - 6}" font-size="10" fill="var(--faint)" text-anchor="${anchor}">${esc(p.label)}</text>`;
  }).join('');

  return `<div class="chart">
    <div class="chart-head"><span class="chart-max">峰值 ${shortNum(max)}</span></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img">
      <defs>
        <linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${color}" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="${color}" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      ${grid}
      <path d="${area}" fill="url(#${gid})"/>
      <path d="${line}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
      ${dots}
      ${xlabels}
    </svg>
  </div>`;
}

/**
 * 竖向柱状图
 * data: [{ label, value }]
 */
export function barChart(data, opts = {}) {
  const rows = (data || []).map(d => ({ label: d.label, value: num(d.value) }));
  if (!rows.length) return emptyChart('还没有数据');
  const W = 900, H = opts.height || 148;
  const padT = 20, padB = 24, padX = 8;
  const max = Math.max(1, ...rows.map(r => r.value));
  const innerW = W - padX * 2;
  const innerH = H - padT - padB;
  const slot = innerW / rows.length;
  const bw = Math.max(6, Math.min(34, slot * 0.55));
  const color = opts.color || PALETTE[0];

  const bars = rows.map((r, i) => {
    const hgt = Math.max(2, (r.value / max) * innerH);
    const x = padX + slot * i + (slot - bw) / 2;
    const y = padT + innerH - hgt;
    return `<g>
      <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}"
            rx="4" fill="${color}" opacity="${r.value ? 0.85 : 0.15}">
        <title>${esc(r.label)}：${shortNum(r.value)}</title>
      </rect>
      <text x="${(x + bw / 2).toFixed(1)}" y="${H - 6}" font-size="10" fill="var(--faint)" text-anchor="middle">${esc(r.label)}</text>
    </g>`;
  }).join('');

  return `<div class="chart">
    <div class="chart-head"><span class="chart-max">合计 ${shortNum(rows.reduce((a, b) => a + b.value, 0))}</span></div>
    <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" role="img">${bars}</svg>
  </div>`;
}

/**
 * 横向条形榜（平台对比 / 作品 Top）
 * data: [{ label, value, sub }]
 */
export function hBarChart(data, opts = {}) {
  const rows = (data || []).map((d, i) => ({
    label: d.label, value: num(d.value), sub: d.sub || '', color: d.color || PALETTE[i % PALETTE.length],
  }));
  if (!rows.length) return emptyChart(opts.empty || '还没有数据');
  const max = Math.max(1, ...rows.map(r => r.value));
  return `<div class="hbars">
    ${rows.map(r => `<div class="hbar-row">
      <div class="hbar-label" title="${esc(r.label)}">${esc(r.label)}</div>
      <div class="hbar-track">
        <div class="hbar-fill" style="width:${Math.max(r.value ? 3 : 0, (r.value / max) * 100)}%;background:${r.color}"></div>
      </div>
      <div class="hbar-val">${shortNum(r.value)}</div>
    </div>`).join('')}
  </div>`;
}

function emptyChart(text) {
  return `<div class="chart chart-empty">${esc(text)}</div>`;
}

export { PALETTE, shortNum };
