/* 工作台 · 开发工作：项目 / 任务看板 / 开发日志 */

import { store } from '../store.js';
import { esc, today, fmtCN } from '../util.js';
import { emptyHtml, openDrawer, toastUndo, confirmDanger } from '../ui.js';

const COLS = [
  { key: 'todo', label: '待办' },
  { key: 'doing', label: '进行中' },
  { key: 'done', label: '完成' },
];
const PRIO = { high: '高', mid: '中', low: '低' };
const PSTATUS = { active: '进行中', paused: '暂停', done: '已完成' };

let selectedId = null;
let tab = 'tasks';
let onlyUnfinished = false;

function projectTasks(pid) {
  return store.list('tasks').filter(t => t.projectId === pid);
}

function projectList() {
  const projects = store.list('projects').filter(p => !p.archived);
  if (!projects.length) {
    return `<div class="card"><div class="empty empty-sm">
      <p class="empty-t">还没有项目</p>
      <button class="btn btn-primary" type="button" data-act="new-project">新建项目</button>
    </div></div>`;
  }
  return projects.map(p => {
    const open = projectTasks(p.id).filter(t => t.status !== 'done').length;
    const dot = p.status === 'active' ? 'ok' : p.status === 'paused' ? 'warn' : '';
    return `<div class="row ${p.id === selectedId ? 'is-active' : ''}" data-act="pick" data-id="${esc(p.id)}">
      <span class="dot ${dot}"></span>
      <span class="row-main">
        <span class="row-title">${esc(p.name)}</span>
        <span class="row-sub">${open} 个未完成</span>
      </span>
    </div>`;
  }).join('');
}

function taskCard(t) {
  const overdue = t.dueDate && t.dueDate < today() && t.status !== 'done';
  return `<div class="kcard ${t.status}" draggable="true" data-task="${esc(t.id)}" data-act="edit-task" data-id="${esc(t.id)}">
    <div class="kcard-title">${esc(t.title)}</div>
    <div class="kcard-meta">
      <span class="dot ${t.priority === 'high' ? 'danger' : t.priority === 'low' ? '' : 'warn'}"></span>${PRIO[t.priority] || '中'}
      ${t.dueDate ? `<span class="${overdue ? 'text-danger' : ''}">${esc(fmtCN(t.dueDate))}</span>` : ''}
    </div>
  </div>`;
}

function kanban(pid) {
  let tasks = projectTasks(pid);
  if (onlyUnfinished) tasks = tasks.filter(t => t.status !== 'done');
  return `<div class="kanban kanban-3">
    ${COLS.map(c => {
      const list = tasks.filter(t => (t.status || 'todo') === c.key);
      return `<div class="kcol" data-col="${c.key}">
        <div class="kcol-hd">${c.label} <span class="cnt">${list.length}</span></div>
        ${list.map(taskCard).join('')}
        <button class="btn-add" type="button" data-act="new-task" data-col="${c.key}">+ 新增任务</button>
      </div>`;
    }).join('')}
  </div>`;
}

function logPanel(pid) {
  const allLogs = store.list('devLogs').filter(l => l.projectId === pid).sort((a, b) => (a.date < b.date ? 1 : -1));
  const logs = allLogs.slice(0, 100);
  const t = today();
  const todayLog = allLogs.find(l => l.date === t);
  return `<div class="stack">
    <section class="card">
      <div class="card-hd"><h3>今天的日志</h3><div class="spacer"></div>
        <span class="hint">${todayLog ? '写下就是记录，随时可改' : '今天还没写'}</span></div>
      <div class="card-bd">
        <div class="field">
          <label>今天完成了什么</label>
          <textarea class="textarea" id="log-done" rows="3" placeholder="例如：把登录页的校验补完">${esc(todayLog?.done || '')}</textarea>
        </div>
        <div class="field" style="margin-bottom:0">
          <label>卡在哪 / 待解决</label>
          <textarea class="textarea" id="log-blocker" rows="2" placeholder="例如：接口返回 500，等后端确认">${esc(todayLog?.blocker || '')}</textarea>
        </div>
      </div>
    </section>
    <section class="card">
      <div class="card-hd"><h3>历史日志</h3><div class="spacer"></div><span class="hint">${allLogs.length} 条${allLogs.length > logs.length ? ` · 只显示最近 ${logs.length} 条` : ''}</span></div>
      <div class="card-bd flush">
        ${logs.length ? logs.map(l => `<div class="row row-static" style="align-items:flex-start">
            <span class="row-meta" style="width:72px">${esc(fmtCN(l.date))}</span>
            <span class="row-main" style="white-space:normal">
              <span class="row-title" style="white-space:normal">${esc(l.done || '（空）')}</span>
              ${l.blocker ? `<span class="row-sub" style="white-space:normal">卡点：${esc(l.blocker)}</span>` : ''}
            </span>
          </div>`).join('') : emptyHtml('还没有日志', { small: true })}
      </div>
    </section>
  </div>`;
}

function detail(p) {
  if (!p) return `<div class="card"><div class="empty"><p class="empty-t">左侧选择一个项目，或新建一个</p></div></div>`;
  const tasks = projectTasks(p.id);
  const done = tasks.filter(t => t.status === 'done').length;
  return `<div class="stack">
    <section class="card">
      <div class="card-hd">
        <h3>${esc(p.name)}</h3>
        <span class="chip">${PSTATUS[p.status] || '进行中'}</span>
        <div class="spacer"></div>
        <span class="hint">${done}/${tasks.length} 完成</span>
        <button class="btn btn-sm" type="button" data-act="edit-project" data-id="${esc(p.id)}">编辑</button>
        <button class="btn btn-sm" type="button" data-act="archive-project" data-id="${esc(p.id)}">归档</button>
      </div>
      <div class="card-bd">
        <dl class="kv">
          ${p.path ? `<dt>路径</dt><dd class="mono">${esc(p.path)}</dd>` : ''}
          ${p.startDate || p.dueDate ? `<dt>周期</dt><dd>${p.startDate ? esc(fmtCN(p.startDate)) : '—'} ~ ${p.dueDate ? esc(fmtCN(p.dueDate)) : '—'}</dd>` : ''}
          ${p.desc ? `<dt>说明</dt><dd>${esc(p.desc)}</dd>` : ''}
        </dl>
      </div>
      <div class="card-ft flex gap-8">
        <div class="seg">
          <button type="button" class="${tab === 'tasks' ? 'on' : ''}" data-act="tab" data-tab="tasks">任务看板</button>
          <button type="button" class="${tab === 'logs' ? 'on' : ''}" data-act="tab" data-tab="logs">开发日志</button>
        </div>
        <div class="spacer" style="flex:1"></div>
        ${tab === 'tasks' ? `<label class="check"><input type="checkbox" id="only-open" ${onlyUnfinished ? 'checked' : ''}> 只看未完成</label>` : ''}
      </div>
    </section>
    ${tab === 'tasks' ? kanban(p.id) : logPanel(p.id)}
  </div>`;
}

function paint(el) {
  const projects = store.list('projects').filter(p => !p.archived);
  if (!selectedId || !projects.some(p => p.id === selectedId)) selectedId = projects[0]?.id || null;
  const p = projects.find(x => x.id === selectedId) || null;

  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>开发工作</h2>
      <span class="page-sub">${projects.length} 个项目 · ${store.list('tasks').filter(t => t.status !== 'done').length} 个未完成任务</span>
      <div class="spacer"></div>
      <button class="btn btn-primary" type="button" data-act="new-project">+ 新建项目</button>
    </div>
    <div class="split">
      <div class="card card-list"><div class="card-bd flush">${projectList()}</div></div>
      ${detail(p)}
    </div>
  </div>`;

  bind(el, p);
}

function bind(el, p) {
  el.querySelectorAll('[data-act="pick"]').forEach(r => r.addEventListener('click', () => {
    selectedId = r.dataset.id;
    paint(el);
  }));
  el.querySelectorAll('[data-act="new-project"]').forEach(b => b.addEventListener('click', () => projectDrawer(null, el)));
  el.querySelectorAll('[data-act="edit-project"]').forEach(b => b.addEventListener('click', () => {
    const proj = store.find('projects', b.dataset.id);
    if (proj) projectDrawer(proj, el);
  }));
  el.querySelectorAll('[data-act="archive-project"]').forEach(b => b.addEventListener('click', async () => {
    const proj = store.find('projects', b.dataset.id);
    if (!proj) return;
    const yes = await confirmDanger({ title: '归档项目', text: `归档「${proj.name}」？归档后不在列表显示，任务和日志都会保留。`, okText: '归档' });
    if (!yes) return;
    store.patch('projects', proj.id, { archived: true });
    selectedId = null;
  }));
  el.querySelectorAll('[data-act="tab"]').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.tab;
    paint(el);
  }));

  const only = el.querySelector('#only-open');
  only?.addEventListener('change', () => { onlyUnfinished = only.checked; paint(el); });

  el.querySelectorAll('[data-act="new-task"]').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    taskDrawer(null, p.id, b.dataset.col, el);
  }));
  el.querySelectorAll('[data-act="edit-task"]').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="new-task"]')) return;
      const t = store.find('tasks', card.dataset.task);
      if (t) taskDrawer(t, p.id, t.status, el);
    });
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', card.dataset.task);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
  });

  el.querySelectorAll('.kcol').forEach(col => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain');
      const t = store.find('tasks', id);
      if (!t) return;
      store.patch('tasks', id, { status: col.dataset.col });
    });
  });

  /* 日志：输入时静默保存，避免重渲染丢焦点 */
  const doneTa = el.querySelector('#log-done');
  const blockerTa = el.querySelector('#log-blocker');
  const saveLog = () => {
    if (!p) return;
    const done = doneTa.value;
    const blocker = blockerTa.value;
    store.update(s => {
      let log = s.devLogs.find(l => l.projectId === p.id && l.date === today());
      if (!log) {
        log = { id: (crypto.randomUUID ? crypto.randomUUID() : 'log-' + Date.now()), projectId: p.id, date: today(), done: '', blocker: '' };
        s.devLogs.push(log);
      }
      log.done = done;
      log.blocker = blocker;
    }, { silent: true });
  };
  doneTa?.addEventListener('input', saveLog);
  blockerTa?.addEventListener('input', saveLog);
  doneTa?.addEventListener('blur', () => store.flush());
  blockerTa?.addEventListener('blur', () => store.flush());
}

function projectDrawer(proj, el) {
  openDrawer({
    title: proj ? '编辑项目' : '新建项目',
    fields: [
      { name: 'name', label: '项目名称', required: true, placeholder: '例如：工作台' },
      { name: 'status', label: '状态', type: 'select', options: [{ value: 'active', label: '进行中' }, { value: 'paused', label: '暂停' }, { value: 'done', label: '已完成' }] },
      { name: 'path', label: '路径或仓库（可选）', placeholder: 'D:\\code\\xxx' },
      { name: 'startDate', label: '开始日期', type: 'date' },
      { name: 'dueDate', label: '截止日期', type: 'date' },
      { name: 'desc', label: '一句话说明', type: 'textarea', rows: 2 },
    ],
    values: proj || { status: 'active' },
    submitText: proj ? '保存' : '创建',
    onSave: (v) => {
      if (proj) store.patch('projects', proj.id, v);
      else {
        const created = store.add('projects', { ...v, archived: false });
        selectedId = created.id;
      }
    },
  });
}

function taskDrawer(task, projectId, status, el) {
  openDrawer({
    title: task ? '编辑任务' : '新增任务',
    fields: [
      { name: 'title', label: '任务', required: true },
      { name: 'status', label: '状态', type: 'select', options: COLS.map(c => ({ value: c.key, label: c.label })) },
      { name: 'priority', label: '优先级', type: 'select', options: [{ value: 'high', label: '高' }, { value: 'mid', label: '中' }, { value: 'low', label: '低' }] },
      { name: 'dueDate', label: '截止日期', type: 'date' },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: task || { status: status || 'todo', priority: 'mid' },
    submitText: task ? '保存' : '创建',
    onSave: (v) => {
      if (task) store.patch('tasks', task.id, v);
      else store.add('tasks', { ...v, projectId, order: Date.now() });
    },
  });
}

export default { render: paint };
