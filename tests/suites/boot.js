/* M1 · 浏览器侧检查：真实加载 index.html（iframe 同源），看外壳是否成型 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function waitFor(fn, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (fn()) return true; } catch { }
    await sleep(100);
  }
  return false;
}

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1280px;height:800px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/home';
  document.body.appendChild(frame);
  const fdoc = () => frame.contentDocument;
  const fwin = () => frame.contentWindow;

  const booted = await waitFor(() => fdoc() && fdoc().documentElement.dataset.booted === '1', 10000);
  ok('应用启动完成（iframe 内 index.html）', booted, booted ? null : '超时');
  if (!booted) return checks;

  const dl = () => fdoc().documentElement.dataset;

  ok('9 个导航入口', fdoc().querySelectorAll('.nav-item').length === 9,
    fdoc().querySelectorAll('.nav-item').length);
  ok('主题已解析成 light/dark', ['light', 'dark'].includes(dl().theme), dl().theme);
  ok('顶栏日期已渲染', /\d+年\d+月\d+日/.test(fdoc().getElementById('today-label').textContent),
    fdoc().getElementById('today-label').textContent);

  const ind = fdoc().getElementById('save-indicator');
  ok('保存指示灯存在', !!ind);
  ok('首屏没有报错条', fdoc().getElementById('alert-bar').hidden === true);

  // 路由切换
  fwin().location.hash = '#/dev';
  await waitFor(() => fdoc().getElementById('page-title').textContent === '开发工作', 4000);
  ok('路由切换后标题正确', fdoc().getElementById('page-title').textContent === '开发工作',
    fdoc().getElementById('page-title').textContent);
  const on = fdoc().querySelector('.nav-item.on');
  ok('导航高亮跟随', on && on.dataset.key === 'dev', on && on.dataset.key);

  // 保存指示灯状态机：操作 iframe 内真实运行的 store 实例
  const store = fwin().__wb && fwin().__wb.store;
  ok('iframe 内暴露了 store', !!store);
  if (!store) return checks;
  ok('store 已加载数据', !!store.state);
  ok('store 状态是 idle 或 saved', ['idle', 'saved'].includes(store.status), store.status);

  // 改动 → 待保存 → 已保存
  store.update(s => { s.memos.push({ id: 'test-memo', text: '浏览器测试', done: false, createdAt: new Date().toISOString() }); });
  ok('改动后状态变 pending', store.status === 'pending', store.status);

  const saved = await waitFor(() => store.status === 'saved', 6000);
  ok('写入完成后状态变 saved', saved, store.status);

  const indText = fdoc().getElementById('save-indicator').querySelector('.save-text').textContent;
  ok('指示灯显示已保存与时间', /已保存\s+\d{2}:\d{2}/.test(indText), indText);

  const disk = await (await fetch('/api/state', { cache: 'no-store' })).json();
  ok('数据已落盘（可从服务端读回）', (disk.data.memos || []).some(m => m.id === 'test-memo'));

  // 主题持久化：写成 dark 后整页重新加载
  store.update(s => { s.settings.theme = 'dark'; });
  await store.flush();
  frame.src = '/index.html?r=' + Date.now() + '#/home';
  await sleep(400);
  const booted2 = await waitFor(() => fdoc() && fdoc().documentElement.dataset.booted === '1', 10000);
  ok('再次启动成功', booted2);
  ok('主题按数据恢复为 dark', dl().theme === 'dark', dl().theme);

  return checks;
}
