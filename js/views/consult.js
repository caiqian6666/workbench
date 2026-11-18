/* 工作台 · 咨询工作：客户 / 咨询记录 / 待跟进 */

import { store } from '../store.js';
import { esc, today, fmtCN, monthRange, inRange, minutesText } from '../util.js';
import { emptyHtml, openDrawer, toastUndo, confirmDanger, toast } from '../ui.js';

let selectedId = null;
let filter = 'all';
let search = '';
let focusSearch = false;

const SOURCES = ['朋友介绍', '老客户', '平台咨询', '社群', '其他'];

function clients() {
  let list = store.list('clients').filter(c => !c.archived);
  if (search) {
    const s = search.toLowerCase();
    list = list.filter(c => [c.name, c.contact, c.industry, c.note, c.source].filter(Boolean).join(' ').toLowerCase().includes(s));
  }
  if (filter === 'follow') list = list.filter(c => c.nextFollowUp && c.nextFollowUp <= today());
  if (filter === 'active') list = list.filter(c => !c.nextFollowUp || c.nextFollowUp > today());
  return list;
}

function sessionList(cid) {
  return store.list('sessions').filter(s => s.clientId === cid).sort((a, b) => (a.date < b.date ? 1 : -1));
}

const SESSION_LIMIT = 100;

function clientRow(c) {
  const overdue = c.nextFollowUp && c.nextFollowUp <= today();
  return `<div class="row ${c.id === selectedId ? 'is-active' : ''}" data-act="pick" data-id="${esc(c.id)}">
    <span class="row-main">
      <span class="row-title">${esc(c.name)}</span>
      <span class="row-sub">${esc(c.source || '')}${overdue ? ` · <span class="text-danger">${esc(fmtCN(c.nextFollowUp))} 待跟进</span>` : ''}</span>
    </span>
    <span class="row-actions">
      <button class="btn-ico" type="button" data-act="del-client" data-id="${esc(c.id)}" title="删除客户">✕</button>
    </span>
  </div>`;
}

function statsBar() {
  const { start, end } = monthRange();
  const all = store.list('sessions').filter(s => inRange(s.date, start, end));
  const minutes = all.reduce((a, b) => a + (Number(b.duration) || 0), 0);
  const follow = store.list('clients').filter(c => !c.archived && c.nextFollowUp && c.nextFollowUp <= today()).length;
  return `<div class="card"><div class="card-bd"><div class="stat-row">
    <div class="stat"><b>${all.length}</b><span>本月场次</span></div>
    <div class="stat"><b>${minutesText(minutes)}</b><span>本月总时长</span></div>
    <div class="stat"><b class="${follow ? 'text-danger' : ''}">${follow}</b><span>待跟进</span></div>
    <div class="stat"><b>${store.list('clients').filter(c => !c.archived).length}</b><span>客户数</span></div>
  </div></div></div>`;
}

function detail(c) {
  if (!c) return `<div class="card"><div class="empty"><p class="empty-t">左侧选一位客户</p>
    <button class="btn btn-primary" type="button" data-act="new-client">新建客户</button></div></div>`;

  const allSessions = sessionList(c.id);
  const ss = allSessions.slice(0, SESSION_LIMIT);
  const overdue = c.nextFollowUp && c.nextFollowUp <= today();

  return `<div class="stack">
    <section class="card">
      <div class="card-hd">
        <h3>${esc(c.name)}</h3>
        ${c.source ? `<span class="chip">${esc(c.source)}</span>` : ''}
        <div class="spacer"></div>
        <button class="btn btn-sm" type="button" data-act="edit-client" data-id="${esc(c.id)}">编辑</button>
        <button class="btn btn-sm" type="button" data-act="archive-client" data-id="${esc(c.id)}">归档</button>
        <button class="btn btn-sm btn-danger" type="button" data-act="del-client" data-id="${esc(c.id)}">删除</button>
      </div>
      <div class="card-bd">
        <dl class="kv">
          ${c.contact ? `<dt>联系方式</dt><dd>${esc(c.contact)}</dd>` : ''}
          ${c.industry ? `<dt>行业/身份</dt><dd>${esc(c.industry)}</dd>` : ''}
          ${c.startDate ? `<dt>开始于</dt><dd>${esc(fmtCN(c.startDate))}</dd>` : ''}
          ${c.note ? `<dt>备注</dt><dd>${esc(c.note)}</dd>` : ''}
        </dl>
      </div>
      ${c.nextFollowUp ? `<div class="card-ft flex gap-8 ${overdue ? 'text-danger' : ''}">
        <span>下次联系：${esc(fmtCN(c.nextFollowUp))}${c.nextFollowUpNote ? ` · ${esc(c.nextFollowUpNote)}` : ''}</span>
        <div class="spacer" style="flex:1"></div>
        <button class="btn btn-sm" type="button" data-act="followup-done" data-id="${esc(c.id)}">标记已跟进</button>
      </div>` : `<div class="card-ft flex gap-8">
        <span class="text-muted text-sm">还没有设置下次跟进</span>
        <div class="spacer" style="flex:1"></div>
        <button class="btn btn-sm" type="button" data-act="edit-client" data-id="${esc(c.id)}">设置跟进</button>
      </div>`}
    </section>

    <section class="card">
      <div class="card-hd"><h3>咨询记录</h3><div class="spacer"></div>
        <span class="hint">${allSessions.length} 次 · 共 ${allSessions.reduce((a, b) => a + (Number(b.duration) || 0), 0)} 分钟${allSessions.length > ss.length ? ` · 只显示最近 ${ss.length} 条` : ''}</span>
        <button class="btn btn-primary btn-sm" type="button" data-act="new-session" data-id="${esc(c.id)}">+ 记一次</button>
      </div>
      ${ss.length ? `<table class="table">
        <thead><tr><th style="width:96px">日期</th><th style="width:88px">时长</th><th>主题</th><th style="width:96px">收费</th><th style="width:40px"></th></tr></thead>
        <tbody>${ss.map(s => `<tr>
          <td>${esc(fmtCN(s.date))}</td>
          <td>${s.duration ? esc(s.duration) + ' 分' : '—'}</td>
          <td>${esc(s.topic || '—')}${s.note ? `<div class="text-xs text-faint">${esc(s.note)}</div>` : ''}</td>
          <td>${s.fee ? esc(s.fee) : '—'}</td>
          <td><button class="btn-ico" type="button" data-act="del-session" data-id="${esc(s.id)}" title="删除">✕</button></td>
        </tr>`).join('')}</tbody>
      </table>` : emptyHtml('还没有咨询记录', { sub: '第一次咨询完了就来记一笔', small: true })}
    </section>
  </div>`;
}

function paint(el) {
  let list = clients();
  const all = store.list('clients').filter(c => !c.archived);
  if (!selectedId || !all.some(c => c.id === selectedId)) selectedId = list[0]?.id || all[0]?.id || null;
  const c = all.find(x => x.id === selectedId) || null;

  const followCount = all.filter(x => x.nextFollowUp && x.nextFollowUp <= today()).length;

  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>咨询工作</h2>
      <span class="page-sub">${all.length} 位客户</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" type="button" data-act="new-client">+ 新建客户</button>
    </div>
    ${statsBar()}
    <div class="split-wide mt-16">
      <div class="stack">
        <div class="card"><div class="card-bd">
          <input class="input" id="client-search" placeholder="搜客户名 / 备注…" value="${esc(search)}">
          <div class="chip-row mt-8">
            <span class="chip chip-btn ${filter === 'all' ? 'on' : ''}" data-act="filter" data-f="all">全部 ${all.length}</span>
            <span class="chip chip-btn ${filter === 'follow' ? 'on' : ''}" data-act="filter" data-f="follow">待跟进 ${followCount}</span>
            <span class="chip chip-btn ${filter === 'active' ? 'on' : ''}" data-act="filter" data-f="active">活跃</span>
          </div>
        </div></div>
        <div class="card"><div class="card-bd flush">
          ${list.length ? list.map(clientRow).join('') : emptyHtml('没有匹配的客户', { small: true })}
        </div></div>
      </div>
      ${detail(c)}
    </div>
  </div>`;

  bind(el, c);
}

function bind(el, c) {
  const s = el.querySelector('#client-search');
  s?.addEventListener('input', () => {
    search = s.value;
    focusSearch = true;
    paint(el);
  });
  if (focusSearch) {
    const box = el.querySelector('#client-search');
    if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
    focusSearch = false;
  }

  el.querySelectorAll('[data-act="filter"]').forEach(ch => ch.addEventListener('click', () => {
    filter = ch.dataset.f;
    paint(el);
  }));
  el.querySelectorAll('[data-act="pick"]').forEach(r => r.addEventListener('click', () => {
    selectedId = r.dataset.id;
    paint(el);
  }));
  el.querySelectorAll('[data-act="new-client"]').forEach(b => b.addEventListener('click', () => clientDrawer(null)));
  el.querySelectorAll('[data-act="edit-client"]').forEach(b => b.addEventListener('click', () => {
    const cl = store.find('clients', b.dataset.id);
    if (cl) clientDrawer(cl);
  }));
  el.querySelectorAll('[data-act="archive-client"]').forEach(b => b.addEventListener('click', async () => {
    const cl = store.find('clients', b.dataset.id);
    if (!cl) return;
    const yes = await confirmDanger({ title: '归档客户', text: `归档「${cl.name}」？记录会保留，只是不在列表显示。`, okText: '归档' });
    if (yes) { store.patch('clients', cl.id, { archived: true }); selectedId = null; }
  }));

  el.querySelectorAll('[data-act="del-client"]').forEach(b => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    const cl = store.find('clients', b.dataset.id);
    if (!cl) return;
    const related = sessionList(cl.id);
    const yes = await confirmDanger({
      title: '删除客户',
      text: `删除「${cl.name}」${related.length ? `及其 ${related.length} 条咨询记录` : ''}？删除后可在 6 秒内撤销。`,
      okText: '删除',
    });
    if (!yes) return;

    // 先记下客户和它的咨询记录，删除后可以整体还原
    const backup = { client: JSON.parse(JSON.stringify(cl)), sessions: related.map(s => JSON.parse(JSON.stringify(s))) };
    store.update(s => {
      s.clients = s.clients.filter(x => x.id !== cl.id);
      s.sessions = s.sessions.filter(x => x.clientId !== cl.id);
    });
    if (selectedId === cl.id) selectedId = null;
    toastUndo(`已删除「${cl.name}」`, () => store.update(s => {
      s.clients.push(backup.client);
      s.sessions.push(...backup.sessions);
    }));
  }));
  el.querySelectorAll('[data-act="followup-done"]').forEach(b => b.addEventListener('click', () => {
    const cl = store.find('clients', b.dataset.id);
    if (!cl) return;
    store.patch('clients', cl.id, {
      nextFollowUp: null,
      lastFollowUpAt: new Date().toISOString(),
      followUpLog: [...(cl.followUpLog || []), { at: new Date().toISOString(), note: cl.nextFollowUpNote || '' }],
      nextFollowUpNote: '',
    });
    toast('已标记跟进，下次联系日期清空了');
  }));
  el.querySelectorAll('[data-act="new-session"]').forEach(b => b.addEventListener('click', () => sessionDrawer(b.dataset.id, null)));
  el.querySelectorAll('[data-act="del-session"]').forEach(b => b.addEventListener('click', () => {
    const s0 = store.find('sessions', b.dataset.id);
    const undo = store.remove('sessions', b.dataset.id);
    if (undo) toastUndo(`已删除「${s0?.topic || '咨询记录'}」`, undo);
  }));
}

function clientDrawer(cl) {
  openDrawer({
    title: cl ? '编辑客户' : '新建客户',
    fields: [
      { name: 'name', label: '称呼', required: true },
      { name: 'source', label: '来源', type: 'select', options: SOURCES.map(x => ({ value: x, label: x })) },
      { name: 'contact', label: '联系方式（可选）' },
      { name: 'industry', label: '行业 / 身份（可选）' },
      { name: 'startDate', label: '开始日期', type: 'date' },
      { name: 'nextFollowUp', label: '下次联系', type: 'date' },
      { name: 'nextFollowUpNote', label: '跟进要说什么', placeholder: '例如：问问合同进度' },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: cl || { source: '朋友介绍', startDate: today() },
    submitText: cl ? '保存' : '创建',
    onSave: (v) => {
      if (cl) store.patch('clients', cl.id, v);
      else { const created = store.add('clients', { ...v, archived: false }); selectedId = created.id; }
    },
  });
}

function sessionDrawer(clientId, s) {
  openDrawer({
    title: s ? '编辑咨询记录' : '记一次咨询',
    fields: [
      { name: 'date', label: '日期', type: 'date', required: true },
      { name: 'duration', label: '时长（分钟）', type: 'number', min: 0 },
      { name: 'topic', label: '主题', placeholder: '例如：职业方向梳理' },
      { name: 'fee', label: '收费（可选）' },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: s || { date: today(), duration: 60 },
    submitText: s ? '保存' : '记下',
    onSave: (v) => {
      if (s) store.patch('sessions', s.id, v);
      else store.add('sessions', { ...v, clientId });
    },
  });
}

export default { render: paint };
