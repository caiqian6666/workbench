/* 工作台 · 首页总览 */

import { store } from '../store.js';
import { esc, today, fmtCN, weekdayCN, hoursText } from '../util.js';
import { emptyHtml, openDrawer, toast, toastUndo } from '../ui.js';
import { SLOTS, planItems, planStats, addPlanItem, togglePlanItem, removePlanItem, addMemo, activeMemos, patchPlanItem } from '../model.js';
import { getSummary } from '../summary.js';

/** 环形枢纽：中心主圆 + 内外两圈 8 个板块 */
function hubHtml(date, stats, sum) {
  const rate = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
  const C = 2 * Math.PI * 92;

  /* 一个整环套在中心圆外：8 个等分扇区拼成同一个圆环 */
  const CX = 320, RI = 134, RO = 252, GAP = 1.1;
  const pt = (r, deg) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [(CX + r * Math.cos(rad)).toFixed(2), (CX + r * Math.sin(rad)).toFixed(2)];
  };
  const sector = (a1, a2) => {
    const [x1, y1] = pt(RO, a1);
    const [x2, y2] = pt(RO, a2);
    const [x3, y3] = pt(RI, a2);
    const [x4, y4] = pt(RI, a1);
    return `M${x1},${y1} A${RO},${RO} 0 0 1 ${x2},${y2} L${x3},${y3} A${RI},${RI} 0 0 0 ${x4},${y4} Z`;
  };

  const nodes = [
    { key: 'plan', hash: '#/plan', label: '今日计划', ico: '☰', a: 0, metric: `${stats.done}/${stats.total} 项` },
    { key: 'dev', hash: '#/dev', label: '开发工作', ico: '⌗', a: 45, metric: `${sum.dev.value} 个项目` },
    { key: 'fitness', hash: '#/fitness', label: '健身计划', ico: '⬢', a: 90, metric: `本周 ${sum.fitness.value}/3` },
    { key: 'diet', hash: '#/diet', label: '饮食计划', ico: '◐', a: 135, metric: `${sum.diet.value}/4 餐` },
    { key: 'media', hash: '#/media', label: '自媒体', ico: '◉', a: 180, metric: `本周 ${sum.media.value} 条` },
    { key: 'consult', hash: '#/consult', label: '咨询工作', ico: '✉', a: 225, metric: `本周 ${sum.consult.value} 场` },
    { key: 'play', hash: '#/play', label: '游戏娱乐', ico: '◈', a: 270, metric: `本周 ${hoursText(sum.play.value)}` },
    { key: 'settings', hash: '#/settings', label: '数据与设置', ico: '⚙︎', a: 315, metric: '备份 · 主题' },
  ];

  const segs = nodes.map(n => {
    const [tx, ty] = pt(193, n.a);
    return `<a class="hub-seg" href="${n.hash}" data-key="${n.key}" aria-label="${n.label} ${n.metric}">
        <path class="hub-seg-path" d="${sector(n.a - 22.5 + GAP, n.a + 22.5 - GAP)}"></path>
        <text class="hub-seg-text" x="${tx}" y="${ty}" text-anchor="middle">
          <tspan class="hub-seg-ico" x="${tx}" dy="-21">${n.ico}</tspan>
          <tspan class="hub-seg-label" x="${tx}" dy="19">${n.label}</tspan>
          <tspan class="hub-seg-metric" x="${tx}" dy="14">${n.metric}</tspan>
        </text>
      </a>`;
  }).join('');

  const list = nodes.map(n => `<a class="hub-node" href="${n.hash}" data-key="${n.key}">
      <span class="hub-ico">${n.ico}</span>
      <span class="hub-label">${n.label}</span>
      <span class="hub-metric">${n.metric}</span>
    </a>`).join('');

  return `<section class="hub" aria-label="板块导航">
    <div class="hub-stage">
      <svg class="hub-ring-svg" viewBox="0 0 640 640" role="group" aria-label="板块环形导航">${segs}</svg>
      <div class="hub-core" data-key="home">
        <svg class="hub-ring" viewBox="0 0 200 200" aria-hidden="true">
          <circle class="hub-ring-bg" cx="100" cy="100" r="92"></circle>
          <circle class="hub-ring-fg" cx="100" cy="100" r="92"
            style="stroke-dasharray:${C.toFixed(1)};stroke-dashoffset:${(C * (1 - rate / 100)).toFixed(1)}"></circle>
        </svg>
        <div class="hub-core-text">
          <b class="hub-rate">${rate}%</b>
          <span class="hub-core-label">今日完成</span>
          <em class="hub-core-sub">${stats.done}/${stats.total} 项 · ${fmtCN(date)} ${weekdayCN(date)}</em>
        </div>
      </div>
      <div class="hub-list">${list}</div>
    </div>
  </section>`;
}

function planRow(it) {
  return `<label class="row ${it.done ? 'done' : ''}">
    <input class="cb" type="checkbox" data-act="toggle" data-id="${esc(it.id)}" ${it.done ? 'checked' : ''}>
    <span class="row-main">
      <span class="row-title">${it.time ? `<b class="text-muted">${esc(it.time)}</b> ` : ''}${esc(it.title)}</span>
      ${it.note ? `<span class="row-sub">${esc(it.note)}</span>` : ''}
    </span>
    <span class="row-meta">${esc(SLOTS.find(s => s.key === it.slot)?.label || '')}</span>
  </label>`;
}

function memoRow(m) {
  return `<div class="row" data-memo="${esc(m.id)}">
    <input class="cb" type="checkbox" data-act="memo-done" data-id="${esc(m.id)}">
    <span class="row-main"><span class="row-title">${esc(m.text)}</span></span>
    <span class="row-actions">
      <button class="btn-ico" type="button" data-act="memo-edit" data-id="${esc(m.id)}" title="编辑">✎</button>
      <button class="btn-ico" type="button" data-act="memo-del" data-id="${esc(m.id)}" title="删除">✕</button>
    </span>
  </div>`;
}

// 只用蓝 / 白 / 黑：所有模块统一蓝色，靠透明度区分轻重
const MOD_COLOR = {
  '自媒体': 'rgba(59, 130, 246, .95)',
  '开发工作': 'rgba(59, 130, 246, .85)',
  '咨询工作': 'rgba(59, 130, 246, .75)',
  '健身计划': 'rgba(59, 130, 246, .65)',
  '饮食计划': 'rgba(59, 130, 246, .55)',
  '游戏娱乐': 'rgba(59, 130, 246, .45)',
};

function summaryCard(s) {
  const accent = MOD_COLOR[s.title] || 'var(--primary)';
  if (s.empty) {
    return `<a class="card sum-card hoverable" href="${s.href}" style="--accent-line:${accent}">
      <div class="sum-title"><i class="sum-dot"></i>${s.title}</div>
      <div class="sum-main" style="color:var(--faint);font-weight:500">还没开始</div>
    </a>`;
  }
  return `<a class="card sum-card hoverable" href="${s.href}" style="--accent-line:${accent}">
    <div class="sum-title"><i class="sum-dot"></i>${s.title}</div>
    <div class="sum-main">${esc(s.main)}</div>
    <div class="sum-sub">${esc(s.sub)}</div>
  </a>`;
}

function paint(el) {
  const date = today();
  const items = planItems(date);
  const stats = planStats(date);
  const memos = activeMemos(5);
  const sum = getSummary();
  const bySlot = SLOTS.map(s => ({ ...s, items: items.filter(i => i.slot === s.key) }));
  const hasPlan = items.length > 0;

  el.innerHTML = `
  <div class="view-inner">
    ${hubHtml(date, stats, sum)}
    <div class="home-top">
      <section class="card">
        <div class="card-hd">
          <h3>今日计划</h3>
          <span class="hint">${fmtCN(date)} ${weekdayCN(date)}</span>
          <div class="spacer"></div>
          <span class="hint">今天完成 <b>${stats.done}</b>/${stats.total}</span>
        </div>
        <div class="card-bd flush" id="home-plan">
          ${hasPlan ? bySlot.filter(s => s.items.length).map(s => `
            <div class="text-xs text-faint" style="padding:8px 16px 2px">${s.label} · ${s.range}</div>
            ${s.items.map(planRow).join('')}
          `).join('') : emptyHtml('今天还没安排', { sub: '先挑两件最重要的事', small: true, action: { label: '安排一件事', act: 'add-plan' } })}
        </div>
        <div class="card-ft"><button class="btn-add" type="button" data-act="add-plan">+ 安排一件事</button></div>
      </section>

      <section class="card">
        <div class="card-hd">
          <h3>快速备忘</h3>
          <div class="spacer"></div>
          <span class="hint">Ctrl+K</span>
        </div>
        <div class="card-bd">
          <input class="input" id="memo-input" placeholder="写一条…（回车保存）" autocomplete="off">
        </div>
        <div class="card-bd flush" id="memo-list">
          ${memos.length ? memos.map(memoRow).join('') : emptyHtml('没有待处理的备忘', { small: true })}
        </div>
      </section>
    </div>

    <div class="bento" id="summary">
      ${[sum.media, sum.dev, sum.consult, sum.fitness, sum.diet, sum.play].map(summaryCard).join('')}
    </div>
  </div>`;

  /* ---------- 事件 ---------- */
  /* 环形枢纽：悬停时该扇区高亮、其余让位（只改颜色与透明度，不改形状） */
  const stage = el.querySelector('.hub-stage');
  if (stage) {
    const ring = el.querySelector('.hub-ring-svg');
    const clear = () => {
      stage.classList.remove('is-focusing');
      if (ring) ring.classList.remove('is-focusing');
      el.querySelectorAll('.hub-seg.is-active, .hub-node.is-active')
        .forEach(n => n.classList.remove('is-active'));
    };
    const bind = (nodes, box) => {
      nodes.forEach(node => {
        const on = () => {
          clear();
          node.classList.add('is-active');
          if (box) box.classList.add('is-focusing');
        };
        node.addEventListener('pointerenter', on);
        node.addEventListener('focus', on);
        node.addEventListener('pointerleave', clear);
        node.addEventListener('blur', clear);
      });
    };
    bind(stage.querySelectorAll('.hub-seg'), ring);
    bind(stage.querySelectorAll('.hub-node'), null);
    stage.addEventListener('pointerleave', clear);
  }

  el.querySelectorAll('[data-act="toggle"]').forEach(cb => {
    cb.addEventListener('change', () => {
      togglePlanItem(date, cb.dataset.id, cb.checked);
    });
  });

  el.querySelectorAll('[data-act="add-plan"]').forEach(b => {
    b.addEventListener('click', () => openPlanDrawer(date));
  });

  /* 备忘 */
  const input = el.querySelector('#memo-input');
  input?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const v = input.value.trim();
    if (!v) return;
    addMemo(v);
    input.value = '';
  });

  el.querySelectorAll('[data-act="memo-done"]').forEach(cb => {
    cb.addEventListener('change', () => {
      store.patch('memos', cb.dataset.id, { done: true, doneAt: new Date().toISOString() });
      toast('已处理一条备忘');
    });
  });

  el.querySelectorAll('[data-act="memo-del"]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const id = b.dataset.id;
      const m = store.find('memos', id);
      const undo = store.remove('memos', id);
      if (undo) toastUndo(`已删除「${m?.text || '备忘'}」`, undo);
    });
  });

  el.querySelectorAll('[data-act="memo-edit"]').forEach(b => {
    b.addEventListener('click', (e) => {
      e.preventDefault();
      const id = b.dataset.id;
      const m = store.find('memos', id);
      if (!m) return;
      openDrawer({
        title: '编辑备忘',
        fields: [{ name: 'text', label: '内容', required: true }],
        values: { text: m.text },
        onSave: (v) => { store.patch('memos', id, { text: v.text }); },
      });
    });
  });
}

export function openPlanDrawer(date, slot = 'morning') {
  openDrawer({
    title: '安排一件事',
    fields: [
      { name: 'title', label: '做什么', required: true, placeholder: '例如：整理周报' },
      { name: 'slot', label: '时段', type: 'select', options: SLOTS.map(s => ({ value: s.key, label: `${s.label} ${s.range}` })) },
      { name: 'time', label: '时间（可选）', placeholder: '09:30' },
      { name: 'note', label: '备注（可选）', type: 'textarea', rows: 2 },
    ],
    values: { slot },
    submitText: '加进今天',
    onSave: (v) => {
      addPlanItem(date, v.slot || 'morning', { title: v.title, time: v.time, note: v.note });
    },
  });
}

export default { render: paint };
