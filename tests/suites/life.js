/* M5 · 生活三模块：健身 / 饮食 / 游戏娱乐 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();
  const jsWd = new Date(today + 'T00:00:00').getDay();
  const wd = jsWd === 0 ? 7 : jsWd;

  await fetch('/api/state', {
    method: 'POST',
    body: JSON.stringify({
      version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
      dayPlans: [], todos: [], memos: [], contents: [], publishStats: [], accounts: [],
      projects: [], tasks: [], devLogs: [], clients: [], sessions: [],
      fitnessPlan: [], workouts: [], bodyMetrics: [],
      meals: [], foodLibrary: [], games: [], playLogs: [], leisure: [],
    }),
  });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1500px;height:950px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/fitness';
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
  const goPage = async (hash, title) => {
    win().location.hash = hash;
    await waitFor(() => doc().getElementById('page-title').textContent === title, 4000);
    return doc().getElementById('page-title').textContent === title;
  };
  const fillDrawer = async (vals) => {
    await sleep(150);
    const drawer = doc().querySelector('.drawer');
    if (!drawer) throw new Error('抽屉没打开');
    for (const [k, v] of Object.entries(vals)) {
      const n = drawer.querySelector(`[name="${k}"]`);
      if (!n) throw new Error('缺字段 ' + k);
      if (n.classList.contains('date-input')) { n.dataset.val = v; n.value = util.fmtCN(v); }
      else n.value = v;
      n.dispatchEvent(new Event('input', { bubbles: true }));
      n.dispatchEvent(new Event('change', { bubbles: true }));
    }
    drawer.querySelector('[data-x="save"]').click();
    await sleep(500);
  };

  /* ================= 健身 ================= */
  ok('进入健身计划', await goPage('#/fitness', '健身计划'));
  ok('没有计划时提示去设置', /没有训练安排/.test(doc().body.textContent) || /去设置训练计划/.test(doc().body.textContent),
    doc().body.textContent.slice(0, 80));

  $('[data-act="tab"][data-tab="plan"]').click();
  await sleep(300);
  ok('训练计划显示七天', $$('[data-act="edit-plan"]').length === 7, $$('[data-act="edit-plan"]').length);

  $(`[data-act="edit-plan"][data-wd="${wd}"]`).click();
  await sleep(200);
  let drawer = doc().querySelector('.drawer');
  ok('打开某天计划抽屉', !!drawer);
  drawer.querySelector('#ex-add').click();
  await sleep(100);
  drawer = doc().querySelector('.drawer');
  const row = drawer.querySelector('[data-ex="name"]');
  ok('加动作后有输入行', !!row);
  row.value = '深蹲';
  drawer.querySelector('[data-ex="sets"]').value = '4';
  drawer.querySelector('[data-ex="reps"]').value = '12';
  drawer.querySelector('[name="name"]').value = '腿部';
  drawer.querySelector('[name="name"]').dispatchEvent(new Event('input', { bubbles: true }));
  drawer.querySelector('[data-x="save"]').click();
  await sleep(600);
  let d = await disk();
  ok('训练计划写入文件', d.fitnessPlan.length === 1 && d.fitnessPlan[0].name === '腿部', JSON.stringify(d.fitnessPlan));
  ok('动作也写入了', d.fitnessPlan[0].exercises.length === 1 && d.fitnessPlan[0].exercises[0].name === '深蹲');

  $('[data-act="tab"][data-tab="today"]').click();
  await sleep(300);
  ok('今日训练出现开始按钮', !!$('[data-act="start"]'));
  $('[data-act="start"]').click();
  await sleep(600);
  d = await disk();
  ok('开始训练生成记录', d.workouts.length === 1 && d.workouts[0].items.length === 1, JSON.stringify(d.workouts));
  ok('训练记录带动作', d.workouts[0].items[0].name === '深蹲');

  const cb = $('[data-act="toggle-item"]');
  cb.checked = true;
  cb.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(700);
  d = await disk();
  ok('勾选动作落盘', d.workouts[0].items[0].done === true);
  ok('全部勾完标记完成', d.workouts[0].completed === true, JSON.stringify(d.workouts[0]));
  ok('界面显示今天练完了', /今天练完了/.test(doc().body.textContent));

  $('[data-act="tab"][data-tab="body"]').click();
  await sleep(300);
  $('[data-act="add-body"]').click();
  await fillDrawer({ date: today, weight: '80.5', bodyFat: '18' });
  d = await disk();
  ok('体重写入文件', d.bodyMetrics.length === 1 && String(d.bodyMetrics[0].weight) === '80.5', JSON.stringify(d.bodyMetrics));
  ok('界面显示最新体重', /80\.5/.test(doc().body.textContent));
  ok('统计显示本月次数', /1\s*本月次数/.test(doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' ')),
    doc().querySelector('.stat-row').textContent.replace(/\s+/g, ' '));

  /* ================= 饮食 ================= */
  ok('进入饮食计划', await goPage('#/diet', '饮食计划'));
  ok('四餐卡片齐全', $$('[data-meal]').length === 4, $$('[data-meal]').length);

  const bInp = $('[data-add="breakfast"]');
  bInp.value = '鸡蛋';
  bInp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(600);
  d = await disk();
  let meal = d.meals.find(m => m.type === 'breakfast');
  ok('早餐回车即记录', meal && meal.items[0].name === '鸡蛋', JSON.stringify(d.meals));

  const bInp2 = $('[data-add="breakfast"]');
  bInp2.value = '牛奶';
  bInp2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(600);
  d = await disk();
  ok('同一餐继续加不会新建多条记录', d.meals.filter(m => m.type === 'breakfast').length === 1,
    JSON.stringify(d.meals));
  ok('早餐两条内容', d.meals.find(m => m.type === 'breakfast').items.length === 2);
  ok('界面记录数更新为 1/4', /已记录 1\/4 餐/.test(doc().body.textContent));

  const del = $('[data-meal="breakfast"] [data-act="del-item"]');
  del.click();
  await sleep(500);
  d = await disk();
  ok('删除餐食条目生效', d.meals.find(m => m.type === 'breakfast').items.length === 1);
  const undoBtn = doc().querySelector('.toast .toast-act');
  ok('删除有撤销', !!undoBtn);
  if (undoBtn) { undoBtn.click(); await sleep(500); d = await disk(); ok('撤销恢复餐食条目', d.meals.find(m => m.type === 'breakfast').items.length === 2); }

  $('[data-act="tab"][data-tab="lib"]').click();
  await sleep(300);
  const foodInp = $('#food-input');
  foodInp.value = '鸡蛋';
  $('[data-act="add-food"]').click();
  await sleep(500);
  d = await disk();
  ok('常用食物写入文件', d.foodLibrary.length === 1 && d.foodLibrary[0].name === '鸡蛋');

  $('[data-act="tab"][data-tab="today"]').click();
  await sleep(300);
  const chip = $('[data-act="quick-add"]');
  ok('常用食物出现在今日页', !!chip);
  chip.click();
  await sleep(200);
  const pick = doc().querySelector('[data-meal-pick="lunch"]');
  ok('点常用食物弹出餐次选择', !!pick);
  pick.click();
  await sleep(600);
  d = await disk();
  ok('一键加入午餐', (d.meals.find(m => m.type === 'lunch')?.items || []).some(i => i.name === '鸡蛋'), JSON.stringify(d.meals));
  ok('弹窗已关闭', !doc().querySelector('.modal'));

  ok('饮食页只读展示体重', /80\.5/.test(doc().body.textContent));
  ok('饮食页没有体重录入入口', !doc().querySelector('[data-act="add-body"]'));

  /* ================= 游戏娱乐 ================= */
  ok('进入游戏娱乐', await goPage('#/play', '游戏娱乐'));
  ok('空清单提示', /清单是空的/.test(doc().body.textContent));

  $('[data-act="add-current"]').click();
  await fillDrawer({ name: '塞尔达', platform: 'Switch', status: 'want', rating: '5' });
  d = await disk();
  ok('游戏写入文件', d.games.length === 1 && d.games[0].name === '塞尔达', JSON.stringify(d.games));
  ok('游戏卡片出现在网格', /塞尔达/.test(doc().body.textContent));
  ok('状态筛选显示数量', /想玩 1/.test(doc().querySelector('.chip-row').textContent.replace(/\s+/g, ' ')));

  $('[data-act="tab"][data-tab="logs"]').click();
  await sleep(300);
  ok('本周条形图有 7 天', $$('.bar-col').length === 7, $$('.bar-col').length);
  $('[data-act="quick-hour"][data-h="0.5"]').click();
  await sleep(400);
  $('[data-act="quick-hour"][data-h="0.5"]').click();
  await sleep(600);
  d = await disk();
  ok('快捷记时长生成记录', d.playLogs.length === 2 && d.playLogs.every(l => Number(l.hours) === 0.5), JSON.stringify(d.playLogs));
  ok('合计显示 1h', /合计 1h/.test(doc().body.textContent), doc().body.textContent.match(/合计[^·]*/)?.[0]);

  $('[data-act="tab"][data-tab="leisure"]').click();
  await sleep(300);
  $('[data-act="add-current"]').click();
  await fillDrawer({ title: '某种电影', type: '电影', status: 'want', rating: '0' });
  d = await disk();
  ok('放松清单写入文件', d.leisure.length === 1 && d.leisure[0].title === '某种电影');
  ok('放松清单按状态分组显示', /想看/.test(doc().body.textContent) && /某种电影/.test(doc().body.textContent));

  return checks;
}
