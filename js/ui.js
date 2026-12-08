/* 工作台 · 交互组件：抽屉、弹窗、确认、toast、日期选择、行内编辑
   所有页面共用这一套，不要在视图里手写。 */

import { esc, fmtCN, today, addDays, weekdayCN, pad2 } from './util.js';

const layerHost = () => document.getElementById('layer') || document.body;

/* ============================================================
   层级栈：Esc 关闭最上层
   ============================================================ */
const stack = [];

function pushLayer(close) {
  stack.push(close);
  if (!pushLayer._bound) {
    pushLayer._bound = true;
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const top = stack[stack.length - 1];
      if (top) { e.preventDefault(); top(); }
    }, true);
  }
}

function popLayer(close) {
  const i = stack.indexOf(close);
  if (i >= 0) stack.splice(i, 1);
}

export function closeTopLayer() {
  const top = stack[stack.length - 1];
  if (top) top();
}

/* ============================================================
   Toast（带撤销）
   ============================================================ */
export function toast(text, opts = {}) {
  const wrap = document.getElementById('toast-wrap') || document.body;
  const node = document.createElement('div');
  node.className = 'toast';
  node.innerHTML = `<span>${esc(text)}</span>`;

  let timer = null;
  const close = () => {
    clearTimeout(timer);
    if (node.parentNode) node.parentNode.removeChild(node);
  };

  if (opts.action) {
    const btn = document.createElement('button');
    btn.className = 'toast-act';
    btn.type = 'button';
    btn.textContent = opts.action.label || '撤销';
    btn.addEventListener('click', () => {
      close();
      try { opts.action.run(); } catch (e) { console.error(e); }
    });
    node.appendChild(btn);
  }

  wrap.appendChild(node);
  timer = setTimeout(close, opts.duration ?? 6000);
  while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
  return close;
}

/** 删除并给出可撤销提示 */
export function toastUndo(text, undoFn) {
  return toast(text, { action: { label: '撤销', run: undoFn } });
}

/* ============================================================
   弹窗
   ============================================================ */
export function openModal({ title = '', body = '', actions = [], closable = true }) {
  const mask = document.createElement('div');
  mask.className = 'layer-mask';
  const box = document.createElement('div');
  box.className = 'modal';
  box.setAttribute('role', 'dialog');

  box.innerHTML = `
    <div class="modal-hd">${esc(title)}</div>
    <div class="modal-bd">${body}</div>
    <div class="modal-ft"></div>`;

  const ft = box.querySelector('.modal-ft');
  const close = () => {
    popLayer(onEsc);
    mask.remove();
    box.remove();
  };
  const onEsc = () => { if (closable) close(); };

  for (const a of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn' + (a.kind === 'primary' ? ' btn-primary' : a.kind === 'danger' ? ' btn-danger' : '');
    b.textContent = a.label;
    if (a.id) b.id = a.id;
    b.disabled = !!a.disabled;
    b.addEventListener('click', async () => {
      if (a.run) {
        b.disabled = true;
        try {
          const keep = await a.run(box);
          if (keep === false) { b.disabled = false; return; }
        } catch (e) {
          b.disabled = false;
          console.error(e);
          return;
        }
      }
      if (a.keepOpen !== true) close();
    });
    ft.appendChild(b);
  }

  if (closable) mask.addEventListener('click', close);
  layerHost().appendChild(mask);
  layerHost().appendChild(box);
  pushLayer(onEsc);
  return { el: box, close };
}

/** 危险操作：需要手动输入指定词才能确认 */
export function confirmDanger({ title = '确认操作', text = '', expectWord = null, okText = '确认', cancelText = '取消' }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => { if (!settled) { settled = true; resolve(v); } };

    const body = `
      <p>${esc(text)}</p>
      ${expectWord ? `<div class="field mt-12">
        <label>请输入「${esc(expectWord)}」以确认</label>
        <input class="input" id="danger-word" autocomplete="off" placeholder="${esc(expectWord)}">
      </div>` : ''}`;

    const m = openModal({
      title,
      body,
      actions: [
        { label: cancelText, run: () => { done(false); } },
        { label: okText, kind: 'danger', id: 'danger-ok', disabled: !!expectWord, run: () => { done(true); } },
      ],
    });

    if (expectWord) {
      const input = m.el.querySelector('#danger-word');
      const ok = m.el.querySelector('#danger-ok');
      input.addEventListener('input', () => { ok.disabled = input.value.trim() !== expectWord; });
      setTimeout(() => input.focus(), 30);
    }
    m.el.addEventListener('click', () => { });
    // 遮罩关闭视为取消
    const mask = layerHost().querySelectorAll('.layer-mask');
    const last = mask[mask.length - 1];
    if (last) last.addEventListener('click', () => done(false));
    stack[stack.length - 1] = () => { done(false); m.close(); };
  });
}

/* ============================================================
   日期选择
   ============================================================ */
export function openCalendar({ anchor, value, onPick, allowClear = true }) {
  const wrap = document.createElement('div');
  wrap.className = 'cal-pop';
  wrap.style.cssText = 'position:fixed;z-index:70;background:var(--card);border:1px solid var(--line);border-radius:10px;box-shadow:var(--shadow-lg);width:268px;';

  let view = value || today();
  let d = new Date(view.slice(0, 4), Number(view.slice(5, 7)) - 1, 1);

  function render() {
    const y = d.getFullYear(), mo = d.getMonth();
    const first = new Date(y, mo, 1);
    const startPad = (first.getDay() + 6) % 7;      // 周一为首列
    const days = new Date(y, mo + 1, 0).getDate();
    const prevDays = new Date(y, mo, 0).getDate();
    const cells = [];

    for (let i = startPad - 1; i >= 0; i--) cells.push({ day: prevDays - i, mute: true, date: new Date(y, mo - 1, prevDays - i) });
    for (let i = 1; i <= days; i++) cells.push({ day: i, mute: false, date: new Date(y, mo, i) });
    while (cells.length % 7 !== 0) {
      const n = cells.length - startPad - days + 1;
      cells.push({ day: n, mute: true, date: new Date(y, mo + 1, n) });
    }

    const dstr = (dt) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
    const isToday = (dt) => dstr(dt) === today();
    const isSel = (dt) => value && dstr(dt) === value;

    wrap.innerHTML = `
      <div class="cal-head">
        <button class="btn-ico" type="button" data-nav="-1">‹</button>
        <strong>${y} 年 ${mo + 1} 月</strong>
        <button class="btn-ico" type="button" data-nav="1">›</button>
        <div class="spacer"></div>
      </div>
      <div class="cal-grid" style="padding:0 10px">
        ${['一', '二', '三', '四', '五', '六', '日'].map(w => `<div class="cal-dow">${w}</div>`).join('')}
        ${cells.map(c => `<div class="cal-mini ${c.mute ? 'mute' : ''} ${isToday(c.date) ? 'today' : ''} ${isSel(c.date) ? 'sel' : ''}"
            data-date="${dstr(c.date)}">${c.day}</div>`).join('')}
      </div>
      <div class="flex gap-8" style="padding:8px 10px 10px;border-top:1px solid var(--line-soft);margin-top:6px">
        <button class="btn btn-sm" type="button" data-quick="0">今天</button>
        <button class="btn btn-sm" type="button" data-quick="1">明天</button>
        <div class="spacer" style="flex:1"></div>
        ${allowClear ? '<button class="btn btn-sm" type="button" data-quick="clear">清除</button>' : ''}
      </div>`;

    wrap.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', (e) => {
      e.stopPropagation();
      d.setMonth(d.getMonth() + Number(b.dataset.nav));
      render();
    }));
    wrap.querySelectorAll('[data-date]').forEach(c => c.addEventListener('click', (e) => {
      e.stopPropagation();
      finish(c.dataset.date);
    }));
    wrap.querySelectorAll('[data-quick]').forEach(b => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const q = b.dataset.quick;
      if (q === 'clear') finish(null);
      else finish(addDays(today(), Number(q)));
    }));
  }

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    popLayer(close);
    wrap.remove();
    document.removeEventListener('mousedown', outside, true);
  };
  const finish = (v) => { close(); onPick(v); };
  const outside = (e) => { if (!wrap.contains(e.target) && e.target !== anchor) close(); };

  render();
  layerHost().appendChild(wrap);

  const r = anchor.getBoundingClientRect();
  const top = Math.min(r.bottom + 6, window.innerHeight - 340);
  const left = Math.max(8, Math.min(r.left, window.innerWidth - 280));
  wrap.style.top = Math.max(8, top) + 'px';
  wrap.style.left = left + 'px';

  setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  pushLayer(close);
  return { close };
}

/* 小日历格样式（只在打开日历时注入一次） */
function ensureCalStyle() {
  if (document.getElementById('cal-mini-style')) return;
  const s = document.createElement('style');
  s.id = 'cal-mini-style';
  s.textContent = `
  .cal-mini{height:30px;display:grid;place-items:center;font-size:12.5px;border-radius:6px;cursor:pointer;color:var(--text)}
  .cal-mini:hover{background:var(--line-soft)}
  .cal-mini.mute{color:var(--faint)}
  .cal-mini.today{color:var(--primary);font-weight:600}
  .cal-mini.sel{background:var(--primary);color:#fff}
  .date-input{cursor:pointer;caret-color:transparent}`;
  document.head.appendChild(s);
}
ensureCalStyle();

/* ============================================================
   抽屉表单
   ============================================================ */
export function openDrawer({ title, fields = [], values = {}, submitText = '保存', cancelText = '取消', onSave, validate, hint = '' }) {
  const flat = flattenFields(fields);
  const mask = document.createElement('div');
  mask.className = 'layer-mask';
  const box = document.createElement('div');
  box.className = 'drawer';
  box.setAttribute('role', 'dialog');

  box.innerHTML = `
    <div class="drawer-hd">
      <h3>${esc(title)}</h3>
      <div class="spacer"></div>
      <button class="btn-ico" type="button" data-x="close" title="关闭 (Esc)">✕</button>
    </div>
    <div class="drawer-bd">
      ${hint ? `<p class="text-sm text-muted mb-12">${esc(hint)}</p>` : ''}
      <div class="drawer-err text-danger text-sm mb-12" hidden></div>
      ${fields.map(f => fieldHtml(f, values[f.name] ?? f.value ?? '')).join('')}
    </div>
    <div class="drawer-ft">
      <button class="btn" type="button" data-x="cancel">${esc(cancelText)}</button>
      <button class="btn btn-primary" type="button" data-x="save">${esc(submitText)}</button>
    </div>`;

  const errBox = box.querySelector('.drawer-err');
  let dirty = false;
  let closed = false;

  box.querySelectorAll('input, textarea, select').forEach(i => {
    i.addEventListener('input', () => { dirty = true; });
    i.addEventListener('change', () => { dirty = true; });
  });
  hookDates(box);

  const close = () => {
    if (closed) return;
    closed = true;
    popLayer(onEsc);
    document.removeEventListener('keydown', onKey, true);
    mask.remove();
    box.remove();
    if (onCloseCb) onCloseCb();
  };
  let onCloseCb = null;

  const requestClose = () => {
    if (closed) return;
    if (!dirty) { close(); return; }
    confirmDanger({
      title: '放弃未保存的内容？',
      text: '抽屉里的改动还没有保存，关掉就没了。',
      okText: '放弃',
      cancelText: '继续编辑',
    }).then(yes => { if (yes) close(); });
  };

  const onEsc = () => requestClose();
  const onKey = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doSave(); }
  };

  function collect() {
    const out = { ...values };
    for (const f of flat) {
      if (f.type === 'custom' || f.readonly) continue;
      const node = box.querySelector(`[name="${f.name}"]`);
      if (!node) continue;
      if (f.type === 'check') out[f.name] = node.checked;
      else if (f.type === 'number') out[f.name] = node.value === '' ? null : Number(node.value);
      else if (f.type === 'date') out[f.name] = node.dataset.val || null;
      else if (f.type === 'tags') out[f.name] = [...node.querySelectorAll('.chip.on')].map(c => c.dataset.tag);
      else out[f.name] = node.value.trim();
    }
    return out;
  }

  async function doSave() {
    const vals = collect();
    errBox.hidden = true;
    for (const f of flat) {
      if (f.required && (vals[f.name] === '' || vals[f.name] == null)) {
        errBox.hidden = false;
        errBox.textContent = `请填写「${f.label}」`;
        const node = box.querySelector(`[name="${f.name}"]`);
        if (node) node.focus();
        return;
      }
    }
    if (validate) {
      const msg = validate(vals);
      if (msg) { errBox.hidden = false; errBox.textContent = msg; return; }
    }
    try {
      const ret = await onSave(vals);
      if (ret === false) return;
    } catch (e) {
      errBox.hidden = false;
      errBox.textContent = String((e && e.message) || e);
      return;
    }
    close();
  }

  box.querySelector('[data-x="close"]').addEventListener('click', requestClose);
  box.querySelector('[data-x="cancel"]').addEventListener('click', requestClose);
  box.querySelector('[data-x="save"]').addEventListener('click', doSave);
  mask.addEventListener('click', requestClose);

  layerHost().appendChild(mask);
  layerHost().appendChild(box);
  pushLayer(onEsc);
  document.addEventListener('keydown', onKey, true);

  const first = box.querySelector('.drawer-bd input, .drawer-bd textarea');
  if (first) setTimeout(() => first.focus(), 40);

  return { el: box, close, requestClose };
}

/* ---------- 字段渲染 ---------- */
/** 把 type:'row' 的分组展开成一维字段列表（用于读写值） */
function flattenFields(fields) {
  const out = [];
  for (const f of fields) {
    if (f.type === 'row') {
      for (const g of (f.fields || [])) out.push(g);
    } else {
      out.push(f);
    }
  }
  return out;
}

function fieldHtml(f, v) {
  const name = esc(f.name);
  const label = f.label ? `<label>${esc(f.label)}${f.required ? ' <span class="text-danger">*</span>' : ''}</label>` : '';
  const hint = f.hint ? `<div class="text-xs text-faint" style="margin-top:4px">${esc(f.hint)}</div>` : '';

  if (f.type === 'custom') {
    return `<div class="field" data-custom="${name}">${f.html || ''}${hint}</div>`;
  }
  if (f.type === 'textarea') {
    return `<div class="field">${label}<textarea class="textarea" name="${name}" rows="${f.rows || 3}"
      placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea>${hint}</div>`;
  }
  if (f.type === 'select') {
    const opts = (f.options || []).map(o => {
      const val = typeof o === 'string' ? o : o.value;
      const lab = typeof o === 'string' ? o : o.label;
      return `<option value="${esc(val)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(lab)}</option>`;
    }).join('');
    return `<div class="field">${label}<select class="select" name="${name}">${opts}</select>${hint}</div>`;
  }
  if (f.type === 'number') {
    return `<div class="field">${label}<input class="input" type="number" name="${name}" value="${v === null || v === undefined ? '' : esc(v)}"
      ${f.min !== undefined ? `min="${f.min}"` : ''} ${f.max !== undefined ? `max="${f.max}"` : ''} step="${f.step || 1}"
      placeholder="${esc(f.placeholder || '')}">${hint}</div>`;
  }
  if (f.type === 'check') {
    return `<div class="field"><label class="check"><input type="checkbox" name="${name}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>${hint}</div>`;
  }
  if (f.type === 'date') {
    return `<div class="field">${label}
      <input class="input date-input" readonly name="${name}" value="${v ? esc(fmtCN(v)) : ''}" data-val="${esc(v || '')}" placeholder="选择日期">
      ${hint}</div>`;
  }
  if (f.type === 'tags') {
    const all = f.options || [];
    const cur = Array.isArray(v) ? v : [];
    return `<div class="field">${label}
      <div class="chip-row" name="${name}">
        ${all.map(t => `<span class="chip chip-btn ${cur.includes(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)}</span>`).join('')}
      </div>${hint}</div>`;
  }
  if (f.type === 'row') {
    return `<div class="field-row">${(f.fields || []).map(g => `<div>${fieldHtml(g, g.value ?? '')}</div>`).join('')}</div>`;
  }
  return `<div class="field">${label}<input class="input" type="text" name="${name}" value="${esc(v)}"
    placeholder="${esc(f.placeholder || '')}">${hint}</div>`;
}

/* 给抽屉里的日期输入挂日历、标签挂切换 */
function hookDates(root) {
  root.querySelectorAll('.date-input').forEach(input => {
    input.addEventListener('click', () => {
      openCalendar({
        anchor: input,
        value: input.dataset.val || null,
        onPick: (v) => {
          input.dataset.val = v || '';
          input.value = v ? fmtCN(v) : '';
          input.dispatchEvent(new Event('change', { bubbles: true }));
        },
      });
    });
  });
  root.querySelectorAll('.chip-row').forEach(row => {
    row.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      chip.classList.toggle('on');
      // 触发校验状态更新
      const input = row.closest('.field')?.querySelector('input');
      if (input) input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });
}

/* ============================================================
   行内编辑
   ============================================================ */
export function inlineInput({ value = '', placeholder = '', onCommit, onCancel, className = '', numeric = false }) {
  const input = document.createElement('input');
  input.className = 'cell-edit ' + className;
  input.value = value;
  input.placeholder = placeholder;
  if (numeric) input.inputMode = 'numeric';

  let done = false;
  const commit = () => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (v === String(value ?? '').trim()) { input.blur(); return; }
    onCommit?.(numeric ? Number(v) || 0 : v);
  };
  const cancel = () => {
    if (done) return;
    done = true;
    input.value = value;
    onCancel?.();
    input.blur();
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); commit(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
  });
  input.addEventListener('blur', () => commit());
  return input;
}

/* ============================================================
   小组件 HTML
   ============================================================ */
export function emptyHtml(text, { sub = '', action = null, small = false } = {}) {
  return `<div class="empty ${small ? 'empty-sm' : ''}">
    <p class="empty-t">${esc(text)}</p>
    ${sub ? `<p class="empty-s">${esc(sub)}</p>` : ''}
    ${action ? `<button class="btn btn-primary" type="button" data-act="${esc(action.act)}">${esc(action.label)}</button>` : ''}
  </div>`;
}

export function starsHtml(n, { size = '' } = {}) {
  const v = Math.max(0, Math.min(5, Number(n) || 0));
  return `<span class="stars ${size}">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= v ? '' : 'off'}" data-star="${i}">★</span>`).join('')}</span>`;
}

export function segHtml(items, active, act = 'seg') {
  return `<div class="seg">${items.map(it => {
    const v = typeof it === 'string' ? it : it.value;
    const l = typeof it === 'string' ? it : it.label;
    return `<button type="button" class="${String(active) === String(v) ? 'on' : ''}" data-${act}="${esc(v)}">${esc(l)}</button>`;
  }).join('')}</div>`;
}

export function statusChip(text, kind = '') {
  const cls = kind === 'ok' ? 'dot ok' : kind === 'warn' ? 'dot warn' : kind === 'danger' ? 'dot danger' : 'dot';
  return `<span class="chip"><i class="${cls}" style="margin-right:2px"></i>${esc(text)}</span>`;
}

export function progressHtml(done, total) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return `<div class="progress ${pct >= 100 ? 'ok' : ''}"><i style="width:${pct}%"></i></div>`;
}

/** 取容器上的 data-act 委托：handler(act, el, event) */
export function delegate(root, selector, handler) {
  root.addEventListener('click', (e) => {
    const el = e.target.closest(selector);
    if (!el || !root.contains(el)) return;
    handler(el, e);
  });
}

export { esc, fmtCN, today, addDays, weekdayCN, pad2 };
