/* M3 · 首页 + 今日计划 + 待办池引用关系（真实浏览器驱动） */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();
  const yesterday = util.addDays(today, -1);

  /* ---------- 1. 种一份已知数据，再打开 App ---------- */
  const seed = {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: { theme: 'light' },
    dayPlans: [{
      id: 'DP1', date: today, review: '', slots: {
        morning: [{ id: 'I1', time: '09:00', title: '整理周报', note: '', source: 'manual', refId: null, done: false }],
        afternoon: [{ id: 'I2', time: '', title: '待办一', note: '', source: 'todo', refId: 'T1', done: false }],
        evening: [], night: [],
      },
    }],
    todos: [
      { id: 'T1', title: '待办一', due: today, done: false, doneAt: null, priority: 'mid', createdAt: today },
      { id: 'T2', title: '待办二', due: today, done: false, doneAt: null, priority: 'high', createdAt: today },
      { id: 'T3', title: '待办三', due: today, done: false, doneAt: null, priority: 'mid', createdAt: today },
    ],
    memos: [{ id: 'M1', text: '买跑步鞋', done: false, doneAt: null, createdAt: today }],
    contents: [{ id: 'C1', title: '选题A', status: 'idea', platforms: ['抖音'], planDate: today }],
    publishStats: [{ id: 'P1', date: today, title: '作品一', platform: '抖音', views: 100, likes: 10, fans: 2 }],
    accounts: [],
    projects: [],
    tasks: [],
    devLogs: [],
    clients: [{ id: 'CL1', name: '张三', nextFollowUp: yesterday, source: '朋友介绍', archived: false }],
    sessions: [{ id: 'S1', date: today, clientId: 'CL1', duration: 60, topic: '第一次咨询' }],
    fitnessPlan: [],
    workouts: [{ id: 'W1', date: today, name: '腿部', completed: true, items: [] }],
    bodyMetrics: [],
    meals: [{ id: 'ME1', date: today, type: 'breakfast', items: [{ name: '鸡蛋' }] }],
    foodLibrary: [],
    games: [{ id: 'G1', name: '某游戏', status: 'want', platform: 'PC' }],
    playLogs: [],
    leisure: [],
  };
  await fetch('/api/state', { method: 'POST', body: JSON.stringify(seed) });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1400px;height:900px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/home';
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
  const text = (s) => ($(s) ? $(s).textContent.replace(/\s+/g, ' ').trim() : '');
  const disk = async () => (await fetch('/api/state', { cache: 'no-store' })).json().then(j => j.data);

  /* ---------- 2. 首页内容 ---------- */
  ok('首页显示今日计划区块', /今日计划/.test(text('.home-top')) , text('.home-top').slice(0, 60));
  ok('首页列出计划条目', doc().body.textContent.includes('整理周报'));
  ok('首页完成度显示 0/2', /今天完成\s*0\s*\/\s*2/.test(text('.home-top')), text('.home-top'));
  ok('首页显示备忘内容', doc().body.textContent.includes('买跑步鞋'));

  const sumText = text('#summary');
  ok('摘要·自媒体：本周发布 1 条', /本周发布 1 条/.test(sumText), sumText);
  ok('摘要·自媒体：草稿 1 条', /草稿 1 条/.test(sumText));
  ok('摘要·开发：无数据时显示还没开始', /还没开始/.test(sumText), sumText);
  ok('摘要·咨询：本周 1 场 + 待跟进 1 位', /本周 1 场/.test(sumText) && /待跟进 1 位客户/.test(sumText));
  ok('摘要·健身：本周 1/3 次', /本周 1\/3 次/.test(sumText));
  ok('摘要·饮食：今日记录 1/4 餐', /今日记录 1\/4 餐/.test(sumText));
  ok('摘要·游戏：想玩 1 款', /想玩 1 款/.test(sumText));
  ok('摘要卡可点击跳转', !!$('#summary a[href="#/media"]'));

  /* ---------- 3. 首页勾选计划项 ---------- */
  const cb1 = $('[data-act="toggle"][data-id="I1"]');
  ok('计划项有勾选框', !!cb1);
  cb1.checked = true;
  cb1.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(700);
  let d = await disk();
  ok('勾选写入文件', d.dayPlans[0].slots.morning[0].done === true, JSON.stringify(d.dayPlans[0].slots.morning[0]));
  await waitFor(() => /今天完成\s*1\s*\/\s*2/.test(text('.home-top')), 3000);
  ok('首页完成度更新为 1/2', /今天完成\s*1\s*\/\s*2/.test(text('.home-top')), text('.home-top'));

  /* ---------- 4. 备忘：新增 / 处理 ---------- */
  const input = $('#memo-input');
  input.value = '下午去买菜';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('备忘回车即存', d.memos.some(m => m.text === '下午去买菜'), d.memos.map(m => m.text).join(','));
  ok('新备忘出现在列表', doc().body.textContent.includes('下午去买菜'));

  const memoCb = $('[data-memo="M1"] [data-act="memo-done"]');
  ok('备忘行有勾选框', !!memoCb);
  memoCb.checked = true;
  memoCb.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('备忘勾选后标记完成', d.memos.find(m => m.id === 'M1').done === true);
  ok('已处理备忘从首页消失', !doc().body.textContent.includes('买跑步鞋'));

  /* ---------- 5. 跳到今日计划页 ---------- */
  win().location.hash = '#/plan';
  await waitFor(() => doc().getElementById('page-title').textContent === '今日计划', 3000);
  ok('进入今日计划页', doc().getElementById('page-title').textContent === '今日计划');
  ok('四个时段都在', $$('.card[data-slot]').length === 4, $$('.card[data-slot]').length);
  ok('计划项按内容出现', doc().body.textContent.includes('整理周报'));

  /* ---------- 6. 待办池 ---------- */
  ok('待办池里有 T2', !!$('[data-todo="T2"]'), $$('[data-todo]').map(r => r.dataset.todo).join(','));
  ok('已排进时段的 T1 不在池里', !$('[data-todo="T1"]'));
  ok('待办池有快捷排入按钮', $$('[data-todo="T2"] [data-act="schedule"]').length === 4);

  $('[data-todo="T2"] [data-act="schedule"][data-slot="evening"]').click();
  await sleep(700);
  d = await disk();
  const dp = d.dayPlans.find(p => p.date === today);
  const moved = dp.slots.evening.find(i => i.refId === 'T2');
  ok('点快捷按钮把待办排进时段', !!moved, JSON.stringify(dp.slots.evening));
  ok('排入后保留来源标记', moved && moved.source === 'todo', moved && moved.source);
  await waitFor(() => !$('[data-todo="T2"]'), 3000);
  ok('排入后从待办池消失', !$('[data-todo="T2"]'));

  /* ---------- 7. 拖拽把待办排进时段（AC-11 的真拖拽路径） ---------- */
  const from = $('[data-todo="T3"]');
  ok('待办池里有 T3 可拖', !!from);
  if (from) {
    const target = $('.card[data-slot="night"]');
    const dt = new DataTransfer();
    from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
    await sleep(700);
    d = await disk();
    const night = d.dayPlans.find(p => p.date === today).slots.night;
    ok('拖拽把待办排进晚上时段', night.some(i => i.refId === 'T3' && i.source === 'todo'), JSON.stringify(night));
    ok('T3 从待办池消失', !$('[data-todo="T3"]'));
  }

  /* ---------- 8. 勾选来自待办的计划项 → 回写待办 ---------- */
  const todoCb = $('.card[data-slot="afternoon"] [data-act="toggle"]');
  todoCb.checked = true;
  todoCb.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(700);
  d = await disk();
  ok('计划项勾选写入', d.dayPlans.find(p => p.date === today).slots.afternoon[0].done === true);
  ok('回写待办完成状态', d.todos.find(t => t.id === 'T1').done === true,
    JSON.stringify(d.todos.find(t => t.id === 'T1')));

  /* ---------- 8. 抽屉新增计划项 ---------- */
  $$('[data-act="add"][data-slot="night"]')[0].click();
  await sleep(150);
  const drawer = doc().querySelector('.drawer');
  ok('「加一件事」抽屉打开', !!drawer);
  drawer.querySelector('[name="title"]').value = '晚上练腿';
  drawer.querySelector('[name="time"]').value = '20:00';
  drawer.querySelector('[data-x="save"]').click();
  await sleep(700);
  d = await disk();
  const night = d.dayPlans.find(p => p.date === today).slots.night;
  ok('抽屉新增写入晚上时段', night.some(i => i.title === '晚上练腿' && i.time === '20:00'), JSON.stringify(night));

  /* ---------- 9. 日期切换 ---------- */
  const dateTitleBefore = text('.page-head h2');
  $('[data-act="prev"]').click();
  await sleep(120);
  const dateTitleAfter = text('.page-head h2');
  ok('可以切到前一天', dateTitleBefore !== dateTitleAfter, dateTitleBefore + ' → ' + dateTitleAfter);
  ok('前一天的计划为空', doc().body.textContent.includes('没有待办的今天'));
  $('[data-act="next"]').click();
  await sleep(120);
  ok('可以切回今天', text('.page-head h2') === dateTitleBefore, text('.page-head h2'));

  /* ---------- 10. 今日复盘 ---------- */
  const ta = $('#review');
  ta.value = '今天还行';
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(700);
  d = await disk();
  ok('复盘自动保存进文件', d.dayPlans.find(p => p.date === today).review === '今天还行',
    d.dayPlans.find(p => p.date === today).review);

  /* ---------- 11. 删除可撤销 ---------- */
  const beforeCount = d.dayPlans.find(p => p.date === today).slots.morning.length;
  $('.card[data-slot="morning"] [data-act="del"]').click();
  await sleep(400);
  d = await disk();
  ok('删除计划项生效', d.dayPlans.find(p => p.date === today).slots.morning.length === beforeCount - 1);
  const undoBtn = doc().querySelector('.toast .toast-act');
  ok('删除后出现撤销按钮', !!undoBtn);
  if (undoBtn) {
    undoBtn.click();
    await sleep(600);
    d = await disk();
    ok('撤销恢复计划项', d.dayPlans.find(p => p.date === today).slots.morning.length === beforeCount);
  }

  return checks;
}
