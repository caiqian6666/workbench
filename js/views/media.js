/* 工作台 · 自媒体：选题看板 / 内容日历 / 发布数据 */

import { store } from '../store.js';
import { esc, today, fmtCN, monthRange, inRange, nf, num, pad2, addDays } from '../util.js';
import { emptyHtml, openDrawer, toastUndo, openCalendar, toast } from '../ui.js';
import { areaChart, hBarChart } from '../charts.js';

const PLATFORMS = ['抖音', '小红书', 'B站', '公众号', '视频号', '其他'];
const COLS = [
  { key: 'idea', label: '想法' },
  { key: 'script', label: '脚本' },
  { key: 'shoot', label: '拍摄' },
  { key: 'published', label: '已发布' },
];
const STATUS_LABEL = Object.fromEntries(COLS.map(c => [c.key, c.label]));

let tab = 'board';
let month = today().slice(0, 7);

/* ---------- 看板 ---------- */
function cardHtml(c) {
  const plats = (c.platforms || []).join(' / ');
  return `<div class="kcard" draggable="true" data-content="${esc(c.id)}" data-act="edit-content" data-id="${esc(c.id)}">
    <div class="kcard-title">${esc(c.title || '未命名选题')}</div>
    <div class="kcard-meta">
      ${plats ? `<span class="chip">${esc(plats)}</span>` : ''}
      ${c.planDate ? `<span>${esc(fmtCN(c.planDate))}</span>` : ''}
    </div>
  </div>`;
}

function boardHtml() {
  const all = store.list('contents');
  return `<div class="kanban">
    ${COLS.map(col => {
      const list = all.filter(c => (c.status || 'idea') === col.key);
      return `<div class="kcol" data-col="${col.key}">
        <div class="kcol-hd">${col.label} <span class="cnt">${list.length}</span></div>
        ${list.map(cardHtml).join('')}
        <button class="btn-add" type="button" data-act="new-content" data-col="${col.key}">+ 加一个</button>
      </div>`;
    }).join('')}
  </div>`;
}

/* ---------- 日历 ---------- */
function calendarHtml() {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const startPad = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(y, m, 0).getDate();
  const prevDays = new Date(y, m - 1, 0).getDate();
  const contents = store.list('contents');
  const dstr = (dt) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;

  const cells = [];
  for (let i = startPad - 1; i >= 0; i--) cells.push({ date: new Date(y, m - 2, prevDays - i), mute: true });
  for (let i = 1; i <= daysInMonth; i++) cells.push({ date: new Date(y, m - 1, i), mute: false });
  while (cells.length % 7 !== 0) {
    const n = cells.length - startPad - daysInMonth + 1;
    cells.push({ date: new Date(y, m, n), mute: true });
  }

  return `<div class="card">
    <div class="cal-head">
      <button class="btn btn-ico" type="button" data-act="month" data-d="-1">‹</button>
      <strong>${y} 年 ${m} 月</strong>
      <button class="btn btn-ico" type="button" data-act="month" data-d="1">›</button>
      <div class="spacer"></div>
      <button class="btn btn-sm" type="button" data-act="month" data-d="0">本月</button>
    </div>
    <div class="cal">
      <div class="cal-grid">
        ${['一', '二', '三', '四', '五', '六', '日'].map(w => `<div class="cal-dow">${w}</div>`).join('')}
        ${cells.map(c => {
          const ds = dstr(c.date);
          const evs = contents.filter(x => x.planDate === ds);
          return `<div class="cal-cell ${c.mute ? 'mute' : ''} ${ds === today() ? 'today' : ''}" data-date="${ds}">
            <div class="cal-date">${c.date.getDate()}</div>
            ${evs.slice(0, 2).map(e => `<div class="cal-ev ${e.status === 'published' ? 's3' : e.status === 'idea' ? 's1' : ''}"
              data-act="edit-content" data-id="${esc(e.id)}" title="${esc(e.title)}">${esc(e.title || '未命名')}</div>`).join('')}
            ${evs.length > 2 ? `<div class="cal-more">+${evs.length - 2}</div>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>
  </div>`;
}

/* ---------- 数据 ---------- */
function dataHtml() {
  const { start, end } = monthRange();
  const rowsAll = store.list('publishStats').filter(r => inRange(r.date, start, end)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const rows = rowsAll.slice(0, 100);
  const totalViews = rowsAll.reduce((a, b) => a + num(b.views), 0);
  const totalLikes = rowsAll.reduce((a, b) => a + num(b.likes), 0);
  const totalFans = rowsAll.reduce((a, b) => a + num(b.fans), 0);
  const avg = rowsAll.length ? Math.round(totalViews / rowsAll.length) : 0;
  const accounts = store.list('accounts');

  /* 图表数据 */
  const allStats = store.list('publishStats');
  const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(today(), -i);
    const v = allStats.filter(r => r.date === d).reduce((a, b) => a + num(b.views), 0);
    trend.push({ label: `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`, value: v });
  }
  const byPlatform = {};
  for (const r of allStats) {
    const k = r.platform || '未填平台';
    byPlatform[k] = (byPlatform[k] || 0) + num(r.views);
  }
  const platformRows = Object.entries(byPlatform)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
  const topRows = allStats.slice()
    .sort((a, b) => num(b.views) - num(a.views))
    .slice(0, 5)
    .map(r => ({ label: r.title || '未命名作品', value: num(r.views) }));

  return `<div class="stack">
    <div class="card"><div class="card-bd"><div class="stat-row">
      <div class="stat"><b>${rows.length}</b><span>本月发布</span></div>
      <div class="stat"><b>${nf(totalViews)}</b><span>总播放</span></div>
      <div class="stat"><b>${nf(avg)}</b><span>单条均播</span></div>
      <div class="stat"><b>${nf(totalLikes)}</b><span>总点赞</span></div>
      <div class="stat"><b>${totalFans >= 0 ? '+' : ''}${nf(totalFans)}</b><span>粉丝净增</span></div>
    </div></div></div>

    <section class="card">
      <div class="card-hd"><h3>数据可视化</h3><div class="spacer"></div><span class="hint">最近 14 天播放</span></div>
      <div class="card-bd">
        <div class="chart-title">播放趋势</div>
        ${areaChart(trend, { height: 156 })}
        <div class="chart-split">
          <div>
            <div class="chart-title">平台播放对比</div>
            ${hBarChart(platformRows, { empty: '还没有平台数据' })}
          </div>
          <div>
            <div class="chart-title">单条播放 Top 5</div>
            ${hBarChart(topRows, { empty: '还没有作品数据' })}
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-hd"><h3>发布数据</h3><div class="spacer"></div><span class="hint">单元格可直接改${rowsAll.length > rows.length ? ` · 只显示最近 ${rows.length} 条` : ''}</span>
        <button class="btn btn-primary btn-sm" type="button" data-act="new-stat">+ 记一条</button></div>
      ${rows.length ? `<table class="table">
        <thead><tr><th style="width:88px">日期</th><th>标题</th><th style="width:88px">平台</th>
          <th style="width:88px" class="num">播放</th><th style="width:80px" class="num">点赞</th>
          <th style="width:80px" class="num">涨粉</th><th style="width:40px"></th></tr></thead>
        <tbody>${rows.map(r => `<tr>
          <td>${esc(fmtCN(r.date))}</td>
          <td>${esc(r.title || '—')}</td>
          <td>${esc(r.platform || '—')}</td>
          <td class="num"><input class="cell-edit num" style="text-align:right" data-edit="views" data-id="${esc(r.id)}" value="${esc(r.views ?? 0)}"></td>
          <td class="num"><input class="cell-edit num" style="text-align:right" data-edit="likes" data-id="${esc(r.id)}" value="${esc(r.likes ?? 0)}"></td>
          <td class="num"><input class="cell-edit num" style="text-align:right" data-edit="fans" data-id="${esc(r.id)}" value="${esc(r.fans ?? 0)}"></td>
          <td><button class="btn-ico" type="button" data-act="del-stat" data-id="${esc(r.id)}">✕</button></td>
        </tr>`).join('')}</tbody>
      </table>` : emptyHtml('这个月还没有发布数据', { small: true })}
    </section>

    <section class="card">
      <div class="card-hd"><h3>账号</h3><div class="spacer"></div><span class="hint">粉丝数手动更新</span>
        <button class="btn btn-sm" type="button" data-act="new-account">+ 添加账号</button></div>
      <div class="card-bd flush">
        ${accounts.length ? accounts.map(a => `<div class="row row-static">
          <span class="row-main"><span class="row-title">${esc(a.name || a.platform)}</span>
            <span class="row-sub">${esc(a.platform)}${a.updatedAt ? ' · 更新于 ' + esc(fmtCN(a.updatedAt.slice(0, 10))) : ''}</span></span>
          <span class="row-meta">${nf(a.fans)} 粉丝</span>
          <span class="row-actions"><button class="btn-ico" type="button" data-act="edit-account" data-id="${esc(a.id)}">✎</button></span>
        </div>`).join('') : emptyHtml('还没有账号', { small: true })}
      </div>
    </section>
  </div>`;
}

/* ---------- 页面 ---------- */
function paint(el) {
  el.innerHTML = `<div class="view-inner">
    <div class="page-head">
      <h2>自媒体</h2>
      <span class="page-sub">想法 → 脚本 → 拍摄 → 发布</span>
      <div class="spacer"></div>
      <div class="seg">
        <button type="button" class="${tab === 'board' ? 'on' : ''}" data-act="tab" data-tab="board">看板</button>
        <button type="button" class="${tab === 'cal' ? 'on' : ''}" data-act="tab" data-tab="cal">日历</button>
        <button type="button" class="${tab === 'data' ? 'on' : ''}" data-act="tab" data-tab="data">数据</button>
      </div>
      <button class="btn btn-primary" type="button" data-act="new-content" data-col="idea">+ 新选题</button>
    </div>
    ${tab === 'board' ? boardHtml() : tab === 'cal' ? calendarHtml() : dataHtml()}
  </div>`;

  bind(el);
}

function bind(el) {
  el.querySelectorAll('[data-act="tab"]').forEach(b => b.addEventListener('click', () => { tab = b.dataset.tab; paint(el); }));

  /* 看板拖拽 */
  el.querySelectorAll('[data-content]').forEach(card => {
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', card.dataset.content);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('click', () => {
      const c = store.find('contents', card.dataset.content);
      if (c) contentDrawer(c);
    });
  });
  el.querySelectorAll('.kcol').forEach(col => {
    col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drop'); });
    col.addEventListener('dragleave', () => col.classList.remove('drop'));
    col.addEventListener('drop', (e) => {
      e.preventDefault();
      col.classList.remove('drop');
      const id = e.dataTransfer.getData('text/plain');
      if (id) store.patch('contents', id, { status: col.dataset.col });
    });
  });

  el.querySelectorAll('[data-act="new-content"]').forEach(b => b.addEventListener('click', () => {
    contentDrawer(null, { status: b.dataset.col || 'idea' });
  }));

  /* 日历 */
  el.querySelectorAll('[data-act="month"]').forEach(b => b.addEventListener('click', () => {
    const [y, m] = month.split('-').map(Number);
    const d = b.dataset.d;
    if (d === '0') { month = today().slice(0, 7); }
    else {
      const nd = new Date(y, m - 1 + Number(d), 1);
      month = `${nd.getFullYear()}-${pad2(nd.getMonth() + 1)}`;
    }
    paint(el);
  }));
  el.querySelectorAll('.cal-cell').forEach(cell => {
    cell.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="edit-content"]')) return;
      contentDrawer(null, { planDate: cell.dataset.date });
    });
  });
  el.querySelectorAll('[data-act="edit-content"]').forEach(ev => {
    ev.addEventListener('click', (e) => {
      e.stopPropagation();
      const c = store.find('contents', ev.dataset.id);
      if (c) contentDrawer(c);
    });
  });

  /* 数据表 */
  el.querySelectorAll('[data-edit]').forEach(inp => {
    inp.addEventListener('change', () => {
      store.patch('publishStats', inp.dataset.id, { [inp.dataset.edit]: Number(inp.value) || 0 });
    });
  });
  el.querySelectorAll('[data-act="new-stat"]').forEach(b => b.addEventListener('click', () => statDrawer(null)));
  el.querySelectorAll('[data-act="del-stat"]').forEach(b => b.addEventListener('click', () => {
    const r = store.find('publishStats', b.dataset.id);
    const undo = store.remove('publishStats', b.dataset.id);
    if (undo) toastUndo(`已删除「${r?.title || '数据'}」`, undo);
  }));
  el.querySelectorAll('[data-act="new-account"]').forEach(b => b.addEventListener('click', () => accountDrawer(null)));
  el.querySelectorAll('[data-act="edit-account"]').forEach(b => b.addEventListener('click', () => {
    const a = store.find('accounts', b.dataset.id);
    if (a) accountDrawer(a);
  }));
}

/* ---------- 抽屉 ---------- */
function contentDrawer(c, preset = {}) {
  openDrawer({
    title: c ? '编辑选题' : '新选题',
    fields: [
      { name: 'title', label: '标题', required: true, placeholder: '这条要讲什么' },
      { name: 'platforms', label: '平台（可多选）', type: 'tags', options: PLATFORMS },
      { name: 'status', label: '状态', type: 'select', options: COLS.map(x => ({ value: x.key, label: x.label })) },
      { name: 'planDate', label: '计划发布', type: 'date' },
      { name: 'desc', label: '选题说明', type: 'textarea', rows: 2 },
      { name: 'script', label: '脚本要点', type: 'textarea', rows: 3 },
      { name: 'link', label: '作品链接（发布后填）', placeholder: '粘贴作品链接' },
    ],
    values: c || { status: 'idea', platforms: [], ...preset },
    submitText: c ? '保存' : '创建',
    onSave: (v) => {
      if (c) store.patch('contents', c.id, v);
      else store.add('contents', { ...v, createdAt: new Date().toISOString() });
    },
  });
}

function statDrawer(r, preset = {}) {
  openDrawer({
    title: r ? '编辑发布数据' : '记一条发布数据',
    fields: [
      { name: 'date', label: '日期', type: 'date', required: true },
      { name: 'title', label: '标题', required: true },
      { name: 'platform', label: '平台', type: 'select', options: PLATFORMS.map(p => ({ value: p, label: p })) },
      {
        type: 'row', fields: [
          { name: 'views', label: '播放', type: 'number', min: 0 },
          { name: 'likes', label: '点赞', type: 'number', min: 0 },
        ]
      },
      { name: 'fans', label: '新增粉丝', type: 'number' },
      { name: 'note', label: '备注', type: 'textarea', rows: 2 },
    ],
    values: r || { date: today(), platform: '抖音', views: 0, likes: 0, fans: 0, ...preset },
    submitText: r ? '保存' : '记下',
    onSave: (v) => {
      if (r) store.patch('publishStats', r.id, v);
      else store.add('publishStats', v);
    },
  });
}

function accountDrawer(a) {
  openDrawer({
    title: a ? '编辑账号' : '添加账号',
    fields: [
      { name: 'platform', label: '平台', type: 'select', options: PLATFORMS.map(p => ({ value: p, label: p })) },
      { name: 'name', label: '账号名', required: true },
      { name: 'fans', label: '粉丝数', type: 'number', min: 0 },
    ],
    values: a || { platform: '抖音', fans: 0 },
    submitText: a ? '保存' : '添加',
    onSave: (v) => {
      if (a) store.patch('accounts', a.id, { ...v, updatedAt: new Date().toISOString() });
      else store.add('accounts', { ...v, updatedAt: new Date().toISOString() });
    },
  });
}

export default { render: paint };
