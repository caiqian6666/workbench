/* 互动菜单 · 右键大肥鱼弹出动作选项（干饭 / 跳舞 / 写代码 / 敲桌面）
   验的是：菜单能开能关（Esc / 点空白）、点了真演对应素材、演完回待机；
   立绘是静态图，没有这套菜单。 */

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
  const wait = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { /* 还没好 */ } await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  const feiyu = d().getElementById('pet-feiyu');
  ok('桌面上有大肥鱼', !!feiyu);
  if (!feiyu) return checks;

  const menu = () => d().querySelector('.pet-menu');
  const active = () => {
    const ons = feiyu.querySelectorAll('.pet-video.on');
    return (ons.length ? ons[ons.length - 1] : null) || feiyu.querySelector('video');
  };
  const openMenu = () => {
    const r = feiyu.getBoundingClientRect();
    feiyu.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 60, clientY: r.top + 60 }));
  };
  const clickLabel = (label) => {
    const btn = menu() && [...menu().querySelectorAll('button')].find(b => b.textContent === label);
    if (btn) btn.click();
    return !!btn;
  };

  /* 打开菜单 */
  openMenu();
  await sleep(80);
  ok('右键弹出互动菜单', !!menu());
  ok('菜单里至少有 4 个动作', !!menu() && menu().querySelectorAll('button').length >= 4,
    menu() && menu().querySelectorAll('button').length);
  const labels = menu() ? [...menu().querySelectorAll('button')].map(b => b.textContent) : [];
  ok('有「干饭」和「跳舞」', labels.includes('干饭') && labels.includes('跳舞'), labels);

  /* 干饭 */
  ok('能找到干饭按钮', clickLabel('干饭'));
  await sleep(280);
  ok('选完菜单自动收起', !menu());
  ok('开始演动作（data-state=action）', feiyu.dataset.state === 'action', feiyu.dataset.state);
  const eatSrc = active().currentSrc.split('/').pop();
  ok('干饭放的是吃播片段', /eat2?\.webm/.test(eatSrc), eatSrc);
  const backToIdle = await wait(() => feiyu.dataset.state === 'idle', 12000);
  ok('演完回 idle', backToIdle, feiyu.dataset.state);

  /* 跳舞 */
  openMenu();
  await sleep(80);
  ok('跳舞按钮在', clickLabel('跳舞'));
  await sleep(280);
  const danceSrc = active().currentSrc.split('/').pop();
  ok('跳舞放的是舞曲片段', /dance2?\.webm/.test(danceSrc), danceSrc);
  await wait(() => feiyu.dataset.state === 'idle', 12000);

  /* 关闭方式 */
  openMenu();
  await sleep(80);
  ok('菜单能再次打开', !!menu());
  d().dispatchEvent(new (w().KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }));
  await sleep(60);
  ok('Esc 能关掉菜单', !menu());

  openMenu();
  await sleep(80);
  d().body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 10, clientY: 10, button: 0, pointerId: 91 }));
  await sleep(60);
  ok('点空白处也能关掉菜单', !menu());

  /* 立绘没有这套菜单 */
  const custom = d().getElementById('pet');
  custom.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 }));
  await sleep(80);
  ok('立绘没有互动菜单', !menu());

  return checks;
}
