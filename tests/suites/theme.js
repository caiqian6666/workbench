/* 阶段 A · 顶部导航里的深浅色切换 */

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
  const wait = async (fn, timeout = 10000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  const btn = d().getElementById('theme-toggle');
  ok('顶部导航有主题切换按钮', !!btn);
  ok('按钮在 topbar 里', !!btn.closest('.topbar'));
  ok('按钮含两个图标（日 / 月）', !!btn.querySelector('.ico-sun') && !!btn.querySelector('.ico-moon'));

  const theme0 = d().documentElement.dataset.theme;
  ok('默认是深色', theme0 === 'dark', theme0);

  btn.click();
  await sleep(350);
  const theme1 = d().documentElement.dataset.theme;
  ok('点一下就切到浅色', theme1 === 'light', theme1);
  ok('浅色时 aria-pressed 为 true', btn.getAttribute('aria-pressed') === 'true');

  const store = w().__wb.store;
  ok('主题写进了数据（会持久化）', store.state.settings.theme === 'light', store.state.settings.theme);

  btn.click();
  await sleep(350);
  ok('再点一下切回深色', d().documentElement.dataset.theme === 'dark', d().documentElement.dataset.theme);
  ok('深色也写进了数据', store.state.settings.theme === 'dark', store.state.settings.theme);

  ok('导航仍是 9 项（结构没被破坏）', d().querySelectorAll('.nav-item').length === 9,
    d().querySelectorAll('.nav-item').length);

  return checks;
}
