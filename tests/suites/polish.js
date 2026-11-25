/* M7 · 打磨：快捷键 / 长列表 / 空状态 / 单页刷新 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();

  /* 长列表种子：150 条时长记录、120 条咨询记录 */
  const logs = Array.from({ length: 150 }, (_, i) => ({
    id: 'L' + i, date: util.addDays(today, -(i % 30)), game: '游戏' + i, hours: 0.5, note: '',
  }));
  const sessions = Array.from({ length: 120 }, (_, i) => ({
    id: 'S' + i, clientId: 'C1', date: util.addDays(today, -(i % 60)), duration: 60, topic: '咨询' + i,
  }));
  await fetch('/api/state', {
    method: 'POST',
    body: JSON.stringify({
      version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
      dayPlans: [], todos: [], memos: [], contents: [], publishStats: [], accounts: [],
      projects: [], tasks: [], devLogs: [],
      clients: [{ id: 'C1', name: '测试客户', archived: false, nextFollowUp: null }],
      sessions,
      fitnessPlan: [], workouts: [], bodyMetrics: [], meals: [], foodLibrary: [],
      games: [], playLogs: logs, leisure: [],
    }),
  });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1366px;height:768px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/home';
  document.body.appendChild(frame);
  const doc = () => frame.contentDocument;
  const win = () => frame.contentWindow;
  const waitFor = async (fn, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(80); }
    return false;
  };
  const booted = await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);
  ok('应用启动', booted);
  if (!booted) return checks;

  const $ = (s) => doc().querySelector(s);
  const $$ = (s) => [...doc().querySelectorAll(s)];
  const title = () => doc().getElementById('page-title').textContent;

  /* ---------- 快捷键 ---------- */
  const memoInp = $('#memo-input');
  ok('首页有备忘输入框', !!memoInp);
  win().dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
  await sleep(200);
  ok('Ctrl+K 聚焦快速备忘', doc().activeElement?.id === 'memo-input', doc().activeElement?.id);

  win().dispatchEvent(new KeyboardEvent('keydown', { key: '4', ctrlKey: true, bubbles: true }));
  await waitFor(() => title() === '饮食计划', 3000);
  ok('Ctrl+4 跳到饮食计划', title() === '饮食计划', title());

  win().dispatchEvent(new KeyboardEvent('keydown', { key: '9', ctrlKey: true, bubbles: true }));
  await waitFor(() => title() === '数据与设置', 3000);
  ok('Ctrl+9 跳到数据与设置', title() === '数据与设置', title());

  win().dispatchEvent(new KeyboardEvent('keydown', { key: '1', ctrlKey: true, bubbles: true }));
  await waitFor(() => title() === '首页总览', 3000);
  ok('Ctrl+1 回到首页', title() === '首页总览', title());

  // Ctrl+S：把一次改动立刻落盘
  const store = win().__wb.store;
  store.update(s => { s.memos.push({ id: 'KS', text: 'Ctrl+S 测试', done: false, createdAt: new Date().toISOString() }); }, { silent: true });
  win().dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
  await sleep(900);
  let d = await (await fetch('/api/state', { cache: 'no-store' })).json().then(j => j.data);
  ok('Ctrl+S 立即保存', d.memos.some(m => m.id === 'KS'), d.memos.length);

  /* ---------- 长列表截断 ---------- */
  win().location.hash = '#/play';
  await waitFor(() => title() === '游戏娱乐', 4000);
  $('[data-act="tab"][data-tab="logs"]').click();
  await sleep(400);
  const logRows = $$('.card')[1].querySelectorAll('.row-static').length;
  ok('时长记录最多渲染 100 条', logRows === 100, logRows);
  ok('长列表有截断提示', /只显示最近 100 条/.test(doc().body.textContent));

  win().location.hash = '#/consult';
  await waitFor(() => title() === '咨询工作', 4000);
  await sleep(300);
  const sessionRows = $$('table.table tbody tr').length;
  ok('咨询记录最多渲染 100 条', sessionRows === 100, sessionRows);
  ok('咨询表有总数说明', /120 次/.test(doc().body.textContent), (doc().body.textContent.match(/\d+ 次/) || [])[0]);

  /* ---------- 空状态巡检 ---------- */
  const emptyState = {
    version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
    dayPlans: [], todos: [], memos: [], contents: [], publishStats: [], accounts: [],
    projects: [], tasks: [], devLogs: [], clients: [], sessions: [],
    fitnessPlan: [], workouts: [], bodyMetrics: [], meals: [], foodLibrary: [],
    games: [], playLogs: [], leisure: [],
  };
  await fetch('/api/state', { method: 'POST', body: JSON.stringify(emptyState) });
  frame.src = '/index.html?empty=1#/home';
  await sleep(400);
  await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);

  const pages = [
    ['#/home', '首页总览'], ['#/plan', '今日计划'], ['#/fitness', '健身计划'], ['#/diet', '饮食计划'],
    ['#/media', '自媒体'], ['#/dev', '开发工作'], ['#/consult', '咨询工作'], ['#/play', '游戏娱乐'],
    ['#/settings', '数据与设置'],
  ];
  for (const [hash, name] of pages) {
    win().location.hash = hash;
    await waitFor(() => title() === name, 5000);
    await sleep(250);
    const body = doc().body.textContent;
    const crashed = /页面渲染出错|渲染出错/.test(body);
    const inner = doc().querySelector('.view-inner');
    const hasContent = !!inner && inner.textContent.trim().length > 10;
    ok(`空数据下「${name}」不崩`, !crashed && hasContent, crashed ? body.slice(0, 120) : (hasContent ? null : '页面没有内容'));
  }

  /* ---------- 单页刷新停在同一页 ---------- */
  win().location.hash = '#/dev';
  await waitFor(() => title() === '开发工作', 4000);
  frame.src = '/index.html#/dev';
  await sleep(400);
  await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);
  await waitFor(() => title() === '开发工作', 4000);
  ok('刷新后停在开发工作页', title() === '开发工作', title());
  ok('刷新后导航高亮一致', doc().querySelector('.nav-item.on')?.dataset.key === 'dev',
    doc().querySelector('.nav-item.on')?.dataset.key);

  /* ---------- 1366×768 首屏 ---------- */
  win().location.hash = '#/home';
  await waitFor(() => title() === '首页总览', 4000);
  await sleep(300);
  // 首页改为环形枢纽后：首屏看主圆，今日计划仍在页面里（向下滚动可达）
  const core = $('.hub-core');
  const crect = core?.getBoundingClientRect();
  ok('1366×768 首屏能看到环形枢纽主圆', !!crect && crect.top >= 0 && crect.bottom <= 768,
    crect ? `${Math.round(crect.top)}~${Math.round(crect.bottom)}` : null);
  ok('主圆里显示完成率', /^\d{1,3}%$/.test(($('.hub-rate')?.textContent || '').trim()),
    $('.hub-rate')?.textContent);
  const planCard = $('.home-top .card');
  const rect = planCard?.getBoundingClientRect();
  ok('今日计划块仍在首页（可滚动到达）', !!rect && rect.top > 0 && rect.height > 40,
    rect ? `${Math.round(rect.top)}~${Math.round(rect.bottom)}` : null);
  ok('首屏能看到完成度', /今天完成/.test(doc().body.textContent));

  return checks;
}
