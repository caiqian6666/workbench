/* 阶段 · 桌面宠物：拖动、停靠、点击说话、显隐 */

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
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch {} await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  const pet = d().getElementById('pet');
  ok('桌面上有宠物', !!pet);
  if (!pet) return checks;

  const img = pet.querySelector('img');
  ok('宠物图片加载成功', !!img && img.complete && img.naturalWidth > 0, img && img.naturalWidth);
  ok('宠物有可访问名称', !!pet.getAttribute('aria-label'));

  const r0 = pet.getBoundingClientRect();
  ok('默认停在右下角', r0.left > 1400 * 0.5 && r0.top > 900 * 0.4,
    { left: Math.round(r0.left), top: Math.round(r0.top) });

  /* 点击说话 */
  pet.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r0.left + 40, clientY: r0.top + 40, button: 0, pointerId: 1 }));
  pet.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r0.left + 40, clientY: r0.top + 40, button: 0, pointerId: 1 }));
  await sleep(120);
  const bubble = d().getElementById('pet-bubble');
  ok('点一下会冒气泡', bubble.classList.contains('on'), bubble.className);
  ok('气泡里说的话和计划有关', /完成|计划|件事/.test(bubble.textContent), bubble.textContent);

  /* 拖动 */
  const before = { left: pet.getBoundingClientRect().left, top: pet.getBoundingClientRect().top };
  const sx = before.left + 40, sy = before.top + 40;
  pet.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: sx, clientY: sy, button: 0, pointerId: 2 }));
  pet.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: sx - 260, clientY: sy - 200, pointerId: 2 }));
  pet.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: sx - 260, clientY: sy - 200, button: 0, pointerId: 2 }));
  await sleep(250);
  const after = pet.getBoundingClientRect();
  ok('可以拖动', Math.abs(after.left - before.left) > 100 || Math.abs(after.top - before.top) > 100,
    { before, after: { left: Math.round(after.left), top: Math.round(after.top) } });

  const saved = w().__wb.store.state.settings.pet;
  ok('位置写进了数据', saved && typeof saved.x === 'number' && typeof saved.y === 'number', saved);

  /* 停靠：拖到某张卡片的上边缘 */
  const card = d().querySelector('.home-top .card');
  const cr = card.getBoundingClientRect();
  const petR = pet.getBoundingClientRect();
  const dx = cr.left + 60 + 40 - (petR.left + 40);
  const dy = cr.top - 4 - (petR.top + petR.height - 6);
  const mx = petR.left + 40, my = petR.top + 40;
  pet.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: mx, clientY: my, button: 0, pointerId: 3 }));
  pet.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: mx + dx, clientY: my + dy, pointerId: 3 }));
  pet.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: mx + dx, clientY: my + dy, button: 0, pointerId: 3 }));
  await sleep(250);
  const perched = pet.getBoundingClientRect();
  ok('能停在卡片上边缘', Math.abs(perched.bottom - (cr.top + 6)) < 16,
    { petBottom: Math.round(perched.bottom), cardTop: Math.round(cr.top) });

  /* 双击 */
  pet.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await sleep(60);
  ok('双击有反应', pet.classList.contains('is-jumping'), pet.className);

  /* 设置页隐藏 / 显示 */
  w().location.hash = '#/settings';
  const onSettings = await wait(() => d().getElementById('page-title').textContent === '数据与设置', 5000);
  ok('进到设置页', onSettings);
  const hideBtn = d().querySelector('[data-act="pet-hide"]');
  ok('设置页有宠物开关', !!hideBtn && !!d().querySelector('[data-act="pet-show"]'));
  hideBtn.click();
  await sleep(120);
  ok('隐藏后宠物不见了', d().getElementById('pet').hidden === true, d().getElementById('pet').hidden);
  d().querySelector('[data-act="pet-show"]').click();
  await sleep(120);
  ok('再点显示又回来了', d().getElementById('pet').hidden === false, d().getElementById('pet').hidden);

  return checks;
}
