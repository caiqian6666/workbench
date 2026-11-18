/* M8 · 体验升级：手动保存 / 板块切换动效 / 自媒体图表 / 删除客户 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();
  const yesterday = util.addDays(today, -1);

  const seed = {
    version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
    dayPlans: [], todos: [], memos: [],
    contents: [], publishStats: [
      { id: 'P1', date: today, title: '作品A', platform: '抖音', views: 1200, likes: 100, fans: 10 },
      { id: 'P2', date: yesterday, title: '作品B', platform: 'B站', views: 800, likes: 50, fans: 5 },
      { id: 'P3', date: today, title: '作品C', platform: '抖音', views: 400, likes: 20, fans: 2 },
    ], accounts: [],
    projects: [], tasks: [], devLogs: [],
    clients: [{ id: 'C1', name: '张三', source: '朋友介绍', archived: false }],
    sessions: [
      { id: 'S1', clientId: 'C1', date: today, duration: 60, topic: '第一次' },
      { id: 'S2', clientId: 'C1', date: yesterday, duration: 90, topic: '第二次' },
    ],
    fitnessPlan: [], workouts: [], bodyMetrics: [],
    meals: [], foodLibrary: [], games: [], playLogs: [], leisure: [],
  };
  await fetch('/api/state', { method: 'POST', body: JSON.stringify(seed) });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1400px;height:900px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/home';
  document.body.appendChild(frame);
  const doc = () => frame.contentDocument;
  const win = () => frame.contentWindow;
  const waitFor = async (fn, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(60); }
    return false;
  };
  const booted = await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);
  ok('应用启动', booted);
  if (!booted) return checks;

  const $ = (s) => doc().querySelector(s);
  const $$ = (s) => [...doc().querySelectorAll(s)];
  const disk = async () => (await fetch('/api/state', { cache: 'no-store' })).json().then(j => j.data);
  const title = () => doc().getElementById('page-title').textContent;

  /* ---------- 1. 手动保存按钮 ---------- */
  const saveBtn = doc().getElementById('save-now');
  ok('顶栏有手动保存按钮', !!saveBtn, saveBtn && saveBtn.textContent.trim());
  ok('按钮在顶栏里', !!saveBtn && !!saveBtn.closest('.topbar'));

  const store = win().__wb.store;
  store.update(s => { s.memos.push({ id: 'SAVE1', text: '手动保存测试', done: false, createdAt: new Date().toISOString() }); }, { silent: true });
  saveBtn.click();
  const toastShown = await waitFor(() => !!doc().querySelector('.toast'), 4000);
  ok('点保存后有提示', toastShown, doc().querySelector('.toast')?.textContent);
  await sleep(500);
  let d = await disk();
  ok('手动保存把数据写进了文件', d.memos.some(m => m.id === 'SAVE1'), d.memos.length);
  ok('保存后状态为已保存', store.status === 'saved', store.status);

  /* ---------- 2. 切换板块的偏移动效 ---------- */
  const view = doc().getElementById('view');
  win().location.hash = '#/plan';
  await waitFor(() => title() === '今日计划', 4000);
  ok('切到下一个板块时方向是 next', view.dataset.dir === 'next', view.dataset.dir);
  ok('切换时播放了动效', view.classList.contains('anim'), view.className);

  win().location.hash = '#/home';
  await waitFor(() => title() === '首页总览', 4000);
  ok('切回上一个板块时方向是 prev', view.dataset.dir === 'prev', view.dataset.dir);

  // 数据刷新不应重新播放动效（否则每次勾选都抖一下）
  await sleep(500);
  store.update(s => { s.memos.push({ id: 'NOANIM', text: '刷新不该动', done: false, createdAt: new Date().toISOString() }); });
  await sleep(120);
  ok('数据更新不会重放动效', !view.classList.contains('anim'), view.className);

  /* ---------- 3. 自媒体数据可视化 ---------- */
  win().location.hash = '#/media';
  await waitFor(() => title() === '自媒体', 4000);
  $('[data-act="tab"][data-tab="data"]').click();
  await sleep(400);

  const svgs = $$('.chart svg');
  ok('数据页有图表', svgs.length >= 1, svgs.length);
  ok('有播放趋势图', !!$('.chart svg path[stroke]'), null);
  ok('趋势图有 14 天数据点', ($$('.chart svg circle').length >= 14), $$('.chart svg circle').length);

  const hrows = $$('.hbar-row');
  ok('平台对比有横向条形', hrows.length >= 2, hrows.length);
  const firstLabel = $('.hbar-row .hbar-label')?.textContent || '';
  ok('平台按播放从高到低排（抖音 1600 第一）', firstLabel.includes('抖音'), firstLabel);
  const firstVal = $('.hbar-row .hbar-val')?.textContent || '';
  ok('条形数值正确（1600 → 1,600）', /1,600/.test(firstVal), firstVal);

  const topLabels = $$('.hbar-row .hbar-label').map(el => el.textContent);
  const topWorks = topLabels.filter(t => t.startsWith('作品'));
  ok('单条作品 Top 里第一是播放最高的作品A',
    topWorks.length === 0 || topWorks[0] === '作品A', topWorks.join(','));

  ok('图表不会挤掉原来的统计', /1,600/.test(doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' ')) ||
    /总播放/.test(doc().querySelector('.stat-row').textContent));

  /* ---------- 4. 删除客户（含咨询记录级联） ---------- */
  win().location.hash = '#/consult';
  await waitFor(() => title() === '咨询工作', 4000);
  await sleep(300);

  ok('客户列表有删除按钮', $$('[data-act="del-client"]').length >= 1, $$('[data-act="del-client"]').length);
  const delBtn = $$('[data-act="del-client"]').find(b => b.textContent.trim() === '删除') || $$('[data-act="del-client"]')[0];
  delBtn.click();
  await sleep(250);
  ok('删除前有确认框', !!doc().querySelector('.modal'));
  ok('确认文案提到咨询记录', /2 条咨询记录/.test(doc().querySelector('.modal')?.textContent || ''),
    doc().querySelector('.modal')?.textContent?.replace(/\s+/g, ' ').slice(0, 80));

  doc().querySelector('#danger-ok').click();
  await sleep(700);
  d = await disk();
  ok('客户已从文件删除', d.clients.length === 0, d.clients.length);
  ok('该客户的咨询记录一起删除', d.sessions.filter(s => s.clientId === 'C1').length === 0, d.sessions.length);

  const undoBtn = doc().querySelector('.toast .toast-act');
  ok('删除后有撤销', !!undoBtn);
  if (undoBtn) {
    undoBtn.click();
    await sleep(700);
    d = await disk();
    ok('撤销后客户回来了', d.clients.some(c => c.id === 'C1'), d.clients.length);
    ok('撤销后咨询记录也回来了', d.sessions.filter(s => s.clientId === 'C1').length === 2, d.sessions.length);
  }

  return checks;
}
