/* 阶段 B · 首页环形枢纽（8 块拼成一个整环） */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const fr = document.createElement('iframe');
  fr.style.cssText = 'width:1400px;height:1000px;border:0';
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const w = () => fr.contentWindow;
  const wait = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  // 无头环境里 CSS 过渡不会推进，测“终态”前先关掉过渡（只影响本测试页）
  const kill = d().createElement('style');
  kill.textContent = '*,*::before,*::after{transition:none !important}';
  d().head.appendChild(kill);

  const stage = d().querySelector('.hub-stage');
  ok('首页有环形枢纽容器', !!stage);

  const svg = d().querySelector('.hub-ring-svg');
  ok('有一个整环（SVG）', !!svg);
  ok('整环在浏览器里显示出来', svg && w().getComputedStyle(svg).display !== 'none',
    svg && w().getComputedStyle(svg).display);

  const segs = [...d().querySelectorAll('.hub-seg')];
  ok('环被分成 8 个扇区', segs.length === 8, segs.length);
  ok('每个扇区都是可点击链接',
    segs.every(s => String(s.tagName).toLowerCase() === 'a' && /^#\//.test(s.getAttribute('href'))));
  ok('扇区覆盖其余 8 个模块',
    ['plan', 'media', 'dev', 'consult', 'fitness', 'play', 'diet', 'settings']
      .every(k => segs.some(s => s.dataset.key === k)),
    segs.map(s => s.dataset.key).join(','));

  const ds = segs.map(s => s.querySelector('.hub-seg-path')?.getAttribute('d') || '');
  ok('每个扇区都有扇形路径', ds.every(x => x.startsWith('M') && x.includes('A')),
    ds[0]?.slice(0, 40));
  const outer = new Set(ds.map(x => (x.match(/A([\d.]+),/) || [])[1]));
  const inner = new Set(ds.map(x => {
    const m = x.match(/A([\d.]+),([\d.]+)/g) || [];
    return m.length > 1 ? (m[1].match(/A([\d.]+),/) || [])[1] : null;
  }));
  ok('8 段外半径一致（同一个环）', outer.size === 1 && !outer.has(undefined), [...outer]);
  ok('8 段内半径一致（同一个环）', inner.size === 1 && !inner.has(null), [...inner]);

  const core = d().querySelector('.hub-core');
  const rate = d().querySelector('.hub-rate');
  ok('中心主圆存在', !!core);
  ok('主圆显示完成率（0-100%）', !!rate && /^\d{1,3}%$/.test(rate.textContent.trim()), rate && rate.textContent);
  ok('主圆有进度环', !!d().querySelector('.hub-ring-fg'));
  ok('主圆显示“今日完成”', /今日完成/.test(core.textContent));

  /* 悬停：本段高亮、其余让位；不缩放、不变形
     注意重新查询：视图可能在这期间被重渲染，旧引用会变成游离节点 */
  const first = d().querySelectorAll('.hub-seg')[0];
  const other = d().querySelectorAll('.hub-seg')[1];
  const ring = d().querySelector('.hub-ring-svg');
  const fillBefore = w().getComputedStyle(other.querySelector('.hub-seg-path')).fill;
  first.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
  await sleep(400);
  ok('悬停后本段高亮', first.classList.contains('is-active'));
  ok('悬停后整环进入让位状态', ring.classList.contains('is-focusing'));
  const fillAfter = w().getComputedStyle(other.querySelector('.hub-seg-path')).fill;
  const fillActive = w().getComputedStyle(first.querySelector('.hub-seg-path')).fill;
  ok('其余扇区变淡让位', fillAfter !== fillBefore, { before: fillBefore, after: fillAfter });
  ok('本扇区变成蓝色高亮', /59,\s*130,\s*246/.test(fillActive), fillActive);
  const tf = w().getComputedStyle(first).transform;
  ok('没有缩放/拉伸（形状不变）', tf === 'none' || /^matrix\(1, 0, 0, 1,/.test(tf), tf);

  first.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
  await sleep(150);
  ok('移开后复位', !d().querySelector('.hub-ring-svg').classList.contains('is-focusing') && !d().querySelectorAll('.hub-seg')[0].classList.contains('is-active'));

  const list = d().querySelector('.hub-list');
  ok('窄屏卡片列表存在（8 项）', !!list && list.querySelectorAll('.hub-node').length === 8,
    list && list.querySelectorAll('.hub-node').length);
  ok('桌面端卡片列表隐藏', !!list && w().getComputedStyle(list).display === 'none',
    list && w().getComputedStyle(list).display);

  // SVG 里的 <a> 没有 HTML 的 .click()，用真实点击事件触发跳转
  const planSeg = segs.find(s => s.dataset.key === 'plan');
  planSeg.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: w() }));
  const navOk = await wait(() => d().getElementById('page-title').textContent === '今日计划', 4000);
  ok('点击扇区会跳到对应页面', navOk, d().getElementById('page-title').textContent);

  return checks;
}
