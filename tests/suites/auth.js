/* 登录页 E2E：对着启用登录的 Python 服务器跑真实应用
   覆盖：未登录弹登录页 → 错密码提示 → 正确密码进入 → 服务器模式 →
   刷新免登录（记住会话）→ 设置页退出登录 → 回到登录页。 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const fr = document.createElement('iframe');
  fr.style.cssText = 'width:1400px;height:900px;border:0';
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const w = () => fr.contentWindow;
  const wait = async (fn, timeout = 15000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { /* 还没好 */ } await sleep(70); }
    return false;
  };
  const overlay = () => d().querySelector('.auth-overlay');

  /* 1. 未登录 → 登录页，应用不启动 */
  const showed = await wait(() => !!overlay(), 15000);
  ok('未登录时弹出登录页', showed);
  ok('没登录时应用不启动', d().documentElement.dataset.booted !== '1', d().documentElement.dataset.booted);

  /* 2. 错密码 */
  const pw = d().getElementById('auth-password');
  pw.value = 'wrong-password';
  d().querySelector('.auth-submit').click();
  const errShown = await wait(() => {
    const e = d().getElementById('auth-error');
    return e && !e.hidden && /密码不对/.test(e.textContent);
  }, 8000);
  ok('错误密码有提示', errShown);
  ok('错误密码后仍停在登录页', !!overlay());

  /* 3. 正确密码 */
  d().getElementById('auth-password').value = 'm13-pass-123';
  d().querySelector('.auth-submit').click();
  const entered = await wait(() => !overlay() && d().documentElement.dataset.booted === '1', 15000);
  ok('正确密码进入应用', entered);
  ok('进入后是服务器模式', w().__wb && w().__wb.mode === 'server', w().__wb && w().__wb.mode);
  ok('进入后宠物渲染出来', !!d().getElementById('pet-feiyu'));

  /* 4. 刷新免登录（会话记住） */
  fr.src = '/index.html#/home&r=' + Date.now();
  const kept = await wait(() => d().documentElement.dataset.booted === '1', 15000);
  await sleep(300);
  ok('刷新后直接进入（记住登录）', kept && !overlay());

  /* 5. 设置页退出登录 */
  w().location.hash = '#/settings';
  const onSettings = await wait(() => d().getElementById('page-title').textContent === '数据与设置', 8000);
  ok('进到设置页', onSettings);
  const btn = d().querySelector('[data-act="logout"]');
  ok('设置页有退出登录按钮', !!btn);
  btn.click();
  const backToLogin = await wait(() => !!overlay(), 15000);
  ok('退出后回到登录页', backToLogin);

  return checks;
}
