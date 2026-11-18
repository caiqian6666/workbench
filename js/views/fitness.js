/* 工作台 · 健身计划：今日训练 / 训练计划 / 身体数据 */

import { store } from '../store.js';
import { esc, today, fmtCN, weekdayCN, num, round1, minutesText } from '../util.js';
import { emptyHtml, openDrawer, toast, toastUndo, progressHtml } from '../ui.js';
import { weekRange, inRange } from '../util.js';
import { weekStreak } from '../summary.js';

const WEEK = [
  { n: 1, label: '周一' }, { n: 2, label: '周二' }, { n: 3, label: '周三' }, { n: 4, label: '周四' },
  { n: 5, label: '周五' }, { n: 6, label: '周六' }, { n: 7, label: '周日' },
];

let tab = 'today';

function jsWeekday(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const w = d.getDay();
  return w === 0 ? 7 : w;
}

function planFor(dateStr) {
  return store.list('fitnessPlan').find(p => Number(p.weekday) === jsWeekday(dateStr)) || null;
}

function workoutOn(dateStr) {
  return store.list('workouts').find(w => w.date === dateStr) || null;
}

function startWorkout(dateStr, plan) {
  const items = (plan?.exercises || []).map(e => ({
    name: e.name, sets: e.sets, reps: e.reps, weight: e.weight, done: false,
  }));
  return store.add('workouts', {
    date: dateStr, planId: plan?.id || null, name: plan?.name || '训练',
    items, completed: false,
  });
}

/* ---------- 今日训练 ---------- */
function todayPanel() {
  const t = today();
  const plan = planFor(t);
  const w = workoutOn(t);
  const wd = jsWeekday(t);

  if (!w) {
    if (!plan || plan.rest) {
      return `<div class="card"><div class="empty">
        <p class="empty-t">今天（${WEEK[wd - 1].label}）没有训练安排</p>
        <p class="empty-s">可以先在「训练计划」里给这天配一套动作，或者今天休息。</p>
        <button class="btn btn-primary" type="button" data-act="tab" data-tab="plan">去设置训练计划</button>
      </div></div>`;
    }
    return `<div class="card"><div class="empty">
      <p class="empty-t">今天练「${esc(plan.name)}」，${(plan.exercises || []).length} 个动作</p>
      <p class="empty-s">开始后逐个勾选，勾完就记为完成。</p>
      <button class="btn btn-primary" type="button" data-act="start">开始今天的训练</button>
    </div></div>`;
  }

  const items = w.items || [];
  const done = items.filter(i => i.done).length;
  const all = items.length > 0 && done === items.length;

  return `<div class="card">
    <div class="card-hd">
      <h3>${esc(w.name || '训练')}</h3>
      ${all ? '<span class="chip" style="color:var(--ok)">今天练完了</span>' : ''}
      <div class="spacer"></div>
      <span class="hint">${done}/${items.length}</span>
      <button class="btn btn-sm" type="button" data-act="switch-day">换个训练日</button>
    </div>
    <div class="card-bd">
      ${progressHtml(done, items.length)}
    </div>
    <div class="card-bd flush">
      ${items.map((it, i) => `<label class="row ${it.done ? 'done' : ''}">
        <input class="cb" type="checkbox" data-act="toggle-item" data-i="${i}" ${it.done ? 'checked' : ''}>
        <span class="row-main"><span class="row-title">${esc(it.name)}</span>
          <span class="row-sub">${it.sets ? esc(it.sets) + ' 组' : ''}${it.reps ? ' × ' + esc(it.reps) + ' 次' : ''}${it.weight ? ' · ' + esc(it.weight) + 'kg' : ''}</span>
        </span>
      </label>`).join('')}
    </div>
  </div>`;
}

/* ---------- 训练计划 ---------- */
function planPanel() {
  const plans = store.list('fitnessPlan');
  return `<div class="card">
    <div class="card-hd"><h3>每周安排</h3><div class="spacer"></div><span class="hint">点一行编辑，留空就是休息</span></div>
    <div class="card-bd flush">
      ${WEEK.map(w => {
        const p = plans.find(x => Number(x.weekday) === w.n);
        const ex = p?.exercises || [];
        return `<div class="row" data-act="edit-plan" data-wd="${w.n}">
          <span class="row-meta" style="width:48px">${w.label}</span>
          <span class="row-main">
            <span class="row-title">${p && !p.rest ? esc(p.name || '训练') : '<span class="text-faint">休息</span>'}</span>
            ${ex.length ? `<span class="row-sub">${ex.map(e => esc(e.name)).join('、')}</span>` : ''}
          </span>
          <span class="row-meta">${ex.length ? ex.length + ' 个动作' : ''}</span>
        </div>`;
      }).join('')}
    </div>
  </div>`;
}

/* ---------- 身体数据 ---------- */
function sparkline(points) {
  if (points.length < 2) return '';
  const w = 520, h = 90, pad = 6;
  const vals = points.map(p => p.v);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const step = (w - pad * 2) / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = pad + i * step;
    const y = h - pad - ((p.v - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="90" preserveAspectRatio="none" style="display:block">
    <polyline points="${coords}" fill="none" stroke="var(--primary)" stroke-width="2" />
    ${coords.split(' ').map(c => `<circle cx="${c.split(',')[0]}" cy="${c.split(',')[1]}" r="2.5" fill="var(--primary)"/>`).join('')}
  </svg>`;
}

function bodyPanel() {
  const list = store.list('bodyMetrics').slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const recent = list.slice(0, 30);
  const pts = list.slice(0, 12).reverse().map(x => ({ date: x.date, v: num(x.weight) })).filter(p => p.v > 0);
  const latest = list[0];
  const prev = list[1];
  const diff = latest && prev ? round1(num(latest.weight) - num(prev.weight)) : null;

  return `<div class="stack">
    <div class="card">
      <div class="card-hd"><h3>身体数据</h3><div class="spacer"></div>
        <button class="btn btn-primary btn-sm" type="button" data-act="add-body">+ 记一次</button></div>
      <div class="card-bd">
        ${latest ? `<div class="stat-row">
          <div class="stat"><b>${esc(latest.weight)}</b><span>最新体重 kg</span></div>
          <div class="stat"><b class="${diff > 0 ? 'text-danger' : diff < 0 ? 'text-ok' : ''}">${diff === null ? '—' : (diff > 0 ? '+' : '') + diff}</b><span>比上次</span></div>
          <div class="stat"><b>${list.length}</b><span>记录次数</span></div>
        </div>` : '<p class="text-muted">还没有体重记录</p>'}
        ${pts.length >= 2 ? `<div class="mt-16">${sparkline(pts)}</div>` : ''}
      </div>
      ${recent.length ? `<div class="card-bd flush">
        ${recent.map(m => `<div class="row row-static">
          <span class="row-meta" style="width:80px">${esc(fmtCN(m.date))}</span>
          <span class="row-main"><span class="row-title">${esc(m.weight)} kg${m.bodyFat ? ` · 体脂 ${esc(m.bodyFat)}%` : ''}</span>
            ${m.note ? `<span class="row-sub">${esc(m.note)}</span>` : ''}</span>
          <span class="row-actions"><button class="btn-ico" type="button" data-act="del-body" data-id="${esc(m.id)}">✕</button></span>
        </div>`).join('')}
      </div>` : ''}
    </div>
  </div>`;
}

function statsRow() {
  const { start, end } = weekRange();
  const workouts = store.list('workouts').filter(w => w.completed);
  const weekDone = workouts.filter(w => inRange(w.date, start, end)).length;
  const month = today().slice(0, 7);
  const monthDone = workouts.filter(w => (w.date || '').slice(0, 7) === month).length;
  const streak = weekStreak(workouts);
  return `<div class="card"><div class="card-bd"><div class="stat-row">
    <div class="stat"><b>${weekDone}/3</b><span>本周训练</span></div>
    <div class="stat"><b>${monthDone}</b><span>本月次数</span></div>
    <div class="stat"><b>${streak}</b><span>连续周数</span></div>
  </div></div></div>`;
}

function paint(el) {
  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>健身计划</h2>
      <span class="page-sub">${weekdayCN(today())} · ${fmtCN(today())}</span>
      <div class="spacer"></div>
      <div class="seg">
        <button type="button" class="${tab === 'today' ? 'on' : ''}" data-act="tab" data-tab="today">今日训练</button>
        <button type="button" class="${tab === 'plan' ? 'on' : ''}" data-act="tab" data-tab="plan">训练计划</button>
        <button type="button" class="${tab === 'body' ? 'on' : ''}" data-act="tab" data-tab="body">身体数据</button>
      </div>
    </div>
    ${statsRow()}
    <div class="mt-16 stack">
      ${tab === 'today' ? todayPanel() : tab === 'plan' ? planPanel() : bodyPanel()}
    </div>
  </div>`;

  bind(el);
}

function bind(el) {
  el.querySelectorAll('[data-act="tab"]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; paint(el); }));

  el.querySelectorAll('[data-act="start"]').forEach(b => b.addEventListener('click', () => {
    const plan = planFor(today());
    startWorkout(today(), plan);
    toast('训练开始了，勾一项记一项');
  }));

  el.querySelectorAll('[data-act="toggle-item"]').forEach(cb => {
    cb.addEventListener('change', () => {
      const w = workoutOn(today());
      if (!w) return;
      const i = Number(cb.dataset.i);
      store.update(s => {
        const rec = s.workouts.find(x => x.id === w.id);
        if (!rec) return;
        rec.items[i].done = cb.checked;
        rec.completed = rec.items.length > 0 && rec.items.every(x => x.done);
        if (rec.completed) rec.completedAt = new Date().toISOString();
      });
      if (store.list('workouts').find(x => x.id === w.id)?.completed) toast('今天练完了');
    });
  });

  el.querySelectorAll('[data-act="switch-day"]').forEach(b => b.addEventListener('click', () => {
    const plans = store.list('fitnessPlan');
    openDrawer({
      title: '换个训练日',
      fields: [{
        name: 'planId', label: '今天练哪套', type: 'select',
        options: plans.map(p => ({ value: p.id, label: `${WEEK[Number(p.weekday) - 1]?.label || ''} ${p.name}${p.rest ? '（休息）' : ''}` })),
      }],
      values: { planId: workoutOn(today())?.planId || plans[0]?.id || '' },
      submitText: '就用这套',
      onSave: (v) => {
        const plan = plans.find(p => p.id === v.planId);
        if (!plan) return;
        const w = workoutOn(today());
        const items = (plan.exercises || []).map(e => ({ name: e.name, sets: e.sets, reps: e.reps, weight: e.weight, done: false }));
        if (w) store.patch('workouts', w.id, { planId: plan.id, name: plan.name, items, completed: false });
        else store.add('workouts', { date: today(), planId: plan.id, name: plan.name, items, completed: false });
      },
    });
  }));

  el.querySelectorAll('[data-act="edit-plan"]').forEach(row => {
    row.addEventListener('click', () => planDrawer(Number(row.dataset.wd), el));
  });

  el.querySelectorAll('[data-act="add-body"]').forEach(b => b.addEventListener('click', () => {
    openDrawer({
      title: '记一次身体数据',
      fields: [
        { name: 'date', label: '日期', type: 'date', required: true },
        { name: 'weight', label: '体重（kg）', type: 'number', step: 0.1, required: true },
        { name: 'bodyFat', label: '体脂率（%，可选）', type: 'number', step: 0.1 },
        { name: 'note', label: '备注', type: 'textarea', rows: 2 },
      ],
      values: { date: today() },
      submitText: '记下',
      onSave: (v) => store.add('bodyMetrics', v),
    });
  }));

  el.querySelectorAll('[data-act="del-body"]').forEach(b => b.addEventListener('click', () => {
    const m = store.find('bodyMetrics', b.dataset.id);
    const undo = store.remove('bodyMetrics', b.dataset.id);
    if (undo) toastUndo(`已删除 ${m?.date || ''} 的记录`, undo);
  }));
}

function planDrawer(wd, el) {
  const existing = store.list('fitnessPlan').find(p => Number(p.weekday) === wd) || null;
  let rows = (existing?.exercises || []).map(x => ({ ...x }));
  const label = WEEK[wd - 1]?.label || '';

  const rowHtml = () => rows.map((r, i) => `<div class="flex gap-4" style="margin-bottom:6px" data-ex-row="${i}">
    <input class="input input-sm" data-ex="name" data-i="${i}" value="${esc(r.name || '')}" placeholder="动作">
    <input class="input input-sm" style="width:56px" data-ex="sets" data-i="${i}" value="${esc(r.sets || '')}" placeholder="组">
    <input class="input input-sm" style="width:56px" data-ex="reps" data-i="${i}" value="${esc(r.reps || '')}" placeholder="次">
    <input class="input input-sm" style="width:64px" data-ex="weight" data-i="${i}" value="${esc(r.weight || '')}" placeholder="kg">
    <button class="btn-ico" type="button" data-ex-del="${i}">✕</button>
  </div>`).join('');

  const h = openDrawer({
    title: `${label}的训练`,
    fields: [
      { name: 'name', label: '训练名', placeholder: '例如：腿部' },
      { name: 'rest', label: '这天休息', type: 'check' },
      { type: 'custom', name: 'ex', html: `<div id="ex-list">${rowHtml()}</div>
        <button class="btn btn-sm mt-8" type="button" id="ex-add">+ 加一个动作</button>` },
    ],
    values: existing || { name: '', rest: false },
    submitText: '保存',
    onSave: (v) => {
      const trs = [...h.el.querySelectorAll('[data-ex-row]')].map(tr => {
        const get = (f) => tr.querySelector(`[data-ex="${f}"]`)?.value.trim() || '';
        return { name: get('name'), sets: get('sets'), reps: get('reps'), weight: get('weight') };
      }).filter(x => x.name);
      const payload = { weekday: wd, name: v.name || '训练', rest: !!v.rest, exercises: trs };
      if (existing) store.patch('fitnessPlan', existing.id, payload);
      else store.add('fitnessPlan', payload);
    },
  });

  const rerender = () => {
    const box = h.el.querySelector('#ex-list');
    box.innerHTML = rowHtml();
    bindRows();
  };
  const bindRows = () => {
    h.el.querySelectorAll('[data-ex-del]').forEach(b => b.addEventListener('click', () => {
      // 先把当前输入读回，避免删一行时丢掉别的改动
      rows = [...h.el.querySelectorAll('[data-ex-row]')].map(tr => ({
        name: tr.querySelector('[data-ex="name"]').value,
        sets: tr.querySelector('[data-ex="sets"]').value,
        reps: tr.querySelector('[data-ex="reps"]').value,
        weight: tr.querySelector('[data-ex="weight"]').value,
      }));
      rows.splice(Number(b.dataset.exDel), 1);
      rerender();
    }));
  };
  h.el.querySelector('#ex-add').addEventListener('click', () => {
    // 先把已填内容读回 rows，避免丢失
    rows = [...h.el.querySelectorAll('[data-ex-row]')].map(tr => ({
      name: tr.querySelector('[data-ex="name"]').value,
      sets: tr.querySelector('[data-ex="sets"]').value,
      reps: tr.querySelector('[data-ex="reps"]').value,
      weight: tr.querySelector('[data-ex="weight"]').value,
    }));
    rows.push({ name: '', sets: '3', reps: '10', weight: '' });
    rerender();
  });
  bindRows();
}

export default { render: paint };
