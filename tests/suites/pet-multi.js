/* 阶段 2 · 多实例 + 皮肤 / 大小 / 设置页
   验的是「两只各过各的」：默认两只都在、拖一只不影响另一只、各自的位置都写进
   settings.pet.list、刷新后还在原处、设置页能单独收掉一只；旧格式数据迁移不丢位置。 */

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
  const boot = () => wait(() => d() && d().documentElement.dataset.booted === '1');

  const booted = await boot();
  ok('应用启动', booted);
  if (!booted) return checks;

  /* 1. 默认两只都在 */
  const custom = d().getElementById('pet');
  const feiyu = d().getElementById('pet-feiyu');
  ok('默认渲染两只', !!custom && !!feiyu);
  ok('皮肤的 skin 分别是 custom / feiyu',
    custom && custom.dataset.skin === 'custom' && feiyu && feiyu.dataset.skin === 'feiyu',
    [custom && custom.dataset.skin, feiyu && feiyu.dataset.skin]);
  ok('立绘用 img、大肥鱼用 video',
    !!custom.querySelector('img') && custom.querySelectorAll('video').length === 0 &&
    feiyu.querySelectorAll('video').length >= 1);

  /* 2. 拖大肥鱼，立绘不动 */
  const customBefore = custom.getBoundingClientRect();
  const f0 = feiyu.getBoundingClientRect();
  const mx = f0.left + 50;
  const my = f0.top + 50;
  feiyu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: mx, clientY: my, button: 0, pointerId: 21 }));
  feiyu.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: mx + 160, clientY: my - 60, pointerId: 21 }));
  feiyu.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: mx + 160, clientY: my - 60, button: 0, pointerId: 21 }));
  await sleep(150);

  const f1 = feiyu.getBoundingClientRect();
  const customAfter = custom.getBoundingClientRect();
  ok('拖大肥鱼真的动了', Math.abs(f1.left - f0.left) > 60 || Math.abs(f1.top - f0.top) > 30,
    { from: { left: Math.round(f0.left), top: Math.round(f0.top) }, to: { left: Math.round(f1.left), top: Math.round(f1.top) } });
  ok('拖一只，另一只纹丝不动',
    Math.abs(customAfter.left - customBefore.left) < 1 && Math.abs(customAfter.top - customBefore.top) < 1,
    { before: { left: Math.round(customBefore.left), top: Math.round(customBefore.top) }, after: { left: Math.round(customAfter.left), top: Math.round(customAfter.top) } });

  /* 3. 两只位置都写进 settings.pet.list（先也拖一下立绘） */
  const c0 = custom.getBoundingClientRect();
  const cmx = c0.left + 40;
  const cmy = c0.top + 40;
  custom.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cmx, clientY: cmy, button: 0, pointerId: 22 }));
  custom.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: cmx - 120, clientY: cmy - 90, pointerId: 22 }));
  custom.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cmx - 120, clientY: cmy - 90, button: 0, pointerId: 22 }));
  await sleep(150);

  const cfg = () => w().__wb.store.state.settings.pet;
  const list = () => (w().__wb.pet.normalizePet(cfg()).list || []);
  ok('数据里有 list 且两只都在', list().length === 2, list().map(p => p.id));
  ok('两只的位置都写进了 list',
    list().every(p => typeof p.x === 'number' && typeof p.y === 'number'),
    list().map(p => ({ id: p.id, x: p.x, y: p.y })));
  ok('list 里的坐标和 DOM 对得上',
    (() => {
      const c = list().find(p => p.id === 'custom');
      const f = list().find(p => p.id === 'feiyu');
      const rc = custom.getBoundingClientRect();
      const rf = feiyu.getBoundingClientRect();
      return Math.abs(c.x - rc.left) < 2 && Math.abs(c.y - rc.top) < 2 &&
        Math.abs(f.x - rf.left) < 2 && Math.abs(f.y - rf.top) < 2;
    })(), list().map(p => ({ id: p.id, x: p.x, y: p.y })));

  /* 4. 刷新（重载 iframe）后两只都在原处 */
  w().__wb.store.flush();
  await sleep(700);
  const saved = list().map(p => ({ id: p.id, x: p.x, y: p.y }));

  fr.src = '/index.html#/home&r=' + Date.now();
  const booted2 = await boot();
  ok('重载后再次启动', booted2);

  const c2 = d().getElementById('pet');
  const f2 = d().getElementById('pet-feiyu');
  ok('重载后还是两只', !!c2 && !!f2);
  ok('重载后两只都在原处', (() => {
    const rc = c2.getBoundingClientRect();
    const rf = f2.getBoundingClientRect();
    const sc = saved.find(p => p.id === 'custom');
    const sf = saved.find(p => p.id === 'feiyu');
    return Math.abs(rc.left - sc.x) < 2 && Math.abs(rc.top - sc.y) < 2 &&
      Math.abs(rf.left - sf.x) < 2 && Math.abs(rf.top - sf.y) < 2;
  })(), { saved, now: { c: { left: Math.round(c2.getBoundingClientRect().left), top: Math.round(c2.getBoundingClientRect().top) } } });

  /* 5. 设置页：单独收掉一只，另一只还在；大小也能调 */
  w().location.hash = '#/settings';
  const onSettings = await wait(() => d().getElementById('page-title').textContent === '数据与设置', 6000);
  ok('进到设置页', onSettings);

  const rows = [...d().querySelectorAll('.pet-row')];
  ok('设置页每只一行', rows.length === 2, rows.map(r => r.dataset.pet));

  const feiyuToggle = d().querySelector('[data-act="pet-toggle"][data-id="feiyu"]');
  ok('大肥鱼有单独的显隐按钮', !!feiyuToggle);
  feiyuToggle.click();
  await sleep(150);
  ok('单独收掉大肥鱼', d().getElementById('pet-feiyu').hidden === true);
  ok('立绘那只还在', d().getElementById('pet').hidden === false);

  const customToggle = d().querySelector('[data-act="pet-toggle"][data-id="custom"]');
  customToggle.click();
  await sleep(150);
  ok('立绘也能单独收', d().getElementById('pet').hidden === true);
  customToggle.click();
  feiyuToggle.click();
  await sleep(150);
  ok('再点都回来了', d().getElementById('pet').hidden === false && d().getElementById('pet-feiyu').hidden === false);

  const scale = d().querySelector('[data-act="pet-scale"][data-id="feiyu"]');
  ok('大肥鱼有大小滑块', !!scale);
  scale.value = '120';
  scale.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(120);
  const h = d().getElementById('pet-feiyu').style.getPropertyValue('--pet-h');
  ok('调大小会改显示高度', h === '180px', h);

  /* 6. 旧数据迁移：{x,y,hidden} → list，位置不丢 */
  const migrated = w().__wb.pet.normalizePet({ x: 123, y: 456, hidden: true });
  ok('旧格式迁移成 list', Array.isArray(migrated.list) && migrated.list.length === 2, migrated.list.map(e => e.id));
  ok('迁移后位置保留', migrated.list[0].x === 123 && migrated.list[0].y === 456);
  ok('迁移后显隐保留', migrated.list[0].hidden === true);
  ok('迁移后第二只默认可见', migrated.list[1].hidden === false);

  return checks;
}
