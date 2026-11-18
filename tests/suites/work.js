/* M4 · 工作三模块：开发工作 / 咨询工作 / 自媒体 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();
  const yesterday = util.addDays(today, -1);

  await fetch('/api/state', {
    method: 'POST',
    body: JSON.stringify({
      version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
      dayPlans: [], todos: [], memos: [], contents: [], publishStats: [], accounts: [],
      projects: [], tasks: [], devLogs: [],
      clients: [], sessions: [],
      fitnessPlan: [], workouts: [], bodyMetrics: [],
      meals: [], foodLibrary: [], games: [], playLogs: [], leisure: [],
    }),
  });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1500px;height:950px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/dev';
  document.body.appendChild(frame);
  const doc = () => frame.contentDocument;
  const win = () => frame.contentWindow;
  const waitFor = async (fn, timeout = 6000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (fn()) return true; } catch { } await sleep(80); }
    return false;
  };
  const booted = await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);
  ok('应用启动', booted);
  if (!booted) return checks;

  const $ = (s) => doc().querySelector(s);
  const $$ = (s) => [...doc().querySelectorAll(s)];
  const disk = async () => (await fetch('/api/state', { cache: 'no-store' })).json().then(j => j.data);

  const setField = (drawer, name, value) => {
    const n = drawer.querySelector(`[name="${name}"]`);
    if (!n) throw new Error('缺少字段 ' + name);
    if (n.classList.contains('date-input')) {
      n.dataset.val = value;
      n.value = util.fmtCN(value);
    } else {
      n.value = value;
    }
    n.dispatchEvent(new Event('input', { bubbles: true }));
    n.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const fillDrawer = async (vals, saveSel = '[data-x="save"]') => {
    await sleep(120);
    const drawer = doc().querySelector('.drawer');
    if (!drawer) throw new Error('抽屉没打开');
    for (const [k, v] of Object.entries(vals)) setField(drawer, k, v);
    drawer.querySelector(saveSel).click();
    await sleep(500);
  };

  const dragTo = async (fromSel, toSel) => {
    const from = doc().querySelector(fromSel);
    const to = doc().querySelector(toSel);
    if (!from || !to) throw new Error('拖拽元素不存在 ' + fromSel + ' / ' + toSel);
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt }));
    to.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
    from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    await sleep(600);
  };

  const goPage = async (hash, title) => {
    win().location.hash = hash;
    await waitFor(() => doc().getElementById('page-title').textContent === title, 4000);
    return doc().getElementById('page-title').textContent === title;
  };

  /* ================= 开发工作 ================= */
  ok('进入开发工作', await goPage('#/dev', '开发工作'));

  $('[data-act="new-project"]').click();
  await fillDrawer({ name: '工作台开发', status: 'active', path: 'D:\\code\\workbench' });
  let d = await disk();
  ok('新建项目写入文件', d.projects.length === 1 && d.projects[0].name === '工作台开发', JSON.stringify(d.projects));
  ok('项目出现在左侧列表', doc().body.textContent.includes('工作台开发'));

  $('[data-act="new-task"][data-col="todo"]').click();
  await fillDrawer({ title: '写登录页', priority: 'high', dueDate: today });
  d = await disk();
  const task = d.tasks.find(t => t.title === '写登录页');
  ok('新增任务写入文件', !!task, JSON.stringify(d.tasks));
  ok('任务出现在待办列', !!$('.kcol[data-col="todo"] .kcard'));
  ok('任务卡片显示优先级', /高/.test($('.kcol[data-col="todo"] .kcard').textContent));

  await dragTo('.kcol[data-col="todo"] .kcard', '.kcol[data-col="doing"]');
  d = await disk();
  ok('拖拽后任务状态变为 doing', d.tasks.find(t => t.id === task.id).status === 'doing',
    d.tasks.find(t => t.id === task.id).status);

  await dragTo('.kcol[data-col="doing"] .kcard', '.kcol[data-col="done"]');
  d = await disk();
  ok('拖到完成列状态变为 done', d.tasks.find(t => t.id === task.id).status === 'done');

  const onlyOpen = $('[data-act="tab"][data-tab="tasks"]');
  ok('任务看板 tab 存在', !!onlyOpen);
  const openChk = $('#only-open');
  openChk.checked = true;
  openChk.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(300);
  ok('只看未完成会隐藏已完成任务', !$('.kcol[data-col="done"] .kcard'),
    doc().querySelectorAll('.kcard').length);
  const openChk2 = $('#only-open');
  openChk2.checked = false;
  openChk2.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(300);
  ok('取消筛选后任务回来', !!$('.kcol[data-col="done"] .kcard'));

  $('[data-act="tab"][data-tab="logs"]').click();
  await sleep(300);
  ok('切到开发日志', !!$('#log-done'));
  const ta = $('#log-done');
  ta.value = '完成了登录页校验';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('写开发日志落盘', d.devLogs.length === 1 && d.devLogs[0].done === '完成了登录页校验',
    JSON.stringify(d.devLogs));
  const ta2 = $('#log-done');
  ta2.value = '登录页校验 + 接口联调';
  ta2.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('同一天再写只保留一条', d.devLogs.length === 1 && d.devLogs[0].done.includes('接口联调'),
    JSON.stringify(d.devLogs));

  /* ================= 咨询工作 ================= */
  ok('进入咨询工作', await goPage('#/consult', '咨询工作'));

  $('[data-act="new-client"]').click();
  await fillDrawer({ name: '李四', source: '朋友介绍', nextFollowUp: yesterday, nextFollowUpNote: '问合同' });
  d = await disk();
  const client = d.clients[0];
  ok('新建客户写入文件', d.clients.length === 1 && d.clients[0].name === '李四');
  ok('客户出现在列表', doc().body.textContent.includes('李四'));
  ok('逾期跟进标红', !!$('.text-danger') , '有 .text-danger 元素');
  ok('待跟进筛选有 1 位', /待跟进 1/.test(doc().querySelector('.chip-row').textContent),
    doc().querySelector('.chip-row').textContent.replace(/\s+/g, ' '));

  $('[data-act="followup-done"]').click();
  await sleep(500);
  d = await disk();
  ok('标记已跟进后清空下次联系', d.clients[0].nextFollowUp === null, d.clients[0].nextFollowUp);
  ok('跟进记录留痕', Array.isArray(d.clients[0].followUpLog) && d.clients[0].followUpLog.length === 1);

  $('[data-act="new-session"]').click();
  await fillDrawer({ date: today, duration: 90, topic: '职业方向梳理', fee: '600' });
  d = await disk();
  ok('咨询记录写入文件', d.sessions.length === 1 && d.sessions[0].topic === '职业方向梳理', JSON.stringify(d.sessions));
  ok('咨询记录出现在表格', doc().body.textContent.includes('职业方向梳理'));
  ok('本月场次统计为 1', /1\s*本月场次/.test(doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' ')),
    doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' '));

  /* ================= 自媒体 ================= */
  ok('进入自媒体', await goPage('#/media', '自媒体'));

  $('[data-act="new-content"][data-col="idea"]').click();
  await fillDrawer({ title: '选题一', status: 'idea', planDate: today, platforms: '抖音' });
  d = await disk();
  ok('新建选题写入文件', d.contents.length === 1 && d.contents[0].title === '选题一', JSON.stringify(d.contents));
  ok('选题出现在想法列', /选题一/.test(doc().querySelector('.kcol[data-col="idea"]').textContent));

  await dragTo('.kcol[data-col="idea"] .kcard', '.kcol[data-col="script"]');
  d = await disk();
  ok('拖到脚本列状态更新', d.contents[0].status === 'script', d.contents[0].status);

  $('[data-act="tab"][data-tab="cal"]').click();
  await sleep(300);
  ok('日历视图出现当月格子', doc().querySelectorAll('.cal-cell').length >= 28);
  ok('日历显示选题', /选题一/.test(doc().body.textContent));

  $('[data-act="tab"][data-tab="data"]').click();
  await sleep(300);
  $('[data-act="new-stat"]').click();
  await fillDrawer({ date: today, title: '作品A', platform: '抖音', views: 500, likes: 40, fans: 12 });
  d = await disk();
  ok('发布数据写入文件', d.publishStats.length === 1 && d.publishStats[0].views === 500, JSON.stringify(d.publishStats));
  ok('表格出现数据行', /作品A/.test(doc().body.textContent));
  ok('总播放统计为 500', /500\s*总播放/.test(doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' ')),
    doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' '));

  const viewsInput = doc().querySelector('input[data-edit="views"]');
  viewsInput.value = '800';
  viewsInput.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('表格行内改播放数落盘', d.publishStats[0].views === 800, d.publishStats[0].views);
  ok('统计随之更新', /800\s*总播放/.test(doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' ')));

  $('[data-act="new-account"]').click();
  await fillDrawer({ platform: '抖音', name: '我的账号', fans: 1234 });
  d = await disk();
  ok('账号写入文件', d.accounts.length === 1 && d.accounts[0].fans === 1234, JSON.stringify(d.accounts));
  ok('账号显示粉丝数', /1,234/.test(doc().body.textContent));

  return checks;
}
