/* 阶段 D · 响应式：窄屏下环形退化为卡片列表、导航收起标签 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function openFrame(width, height) {
  const fr = document.createElement('iframe');
  fr.style.cssText = `width:${width}px;height:${height}px;border:0`;
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const t0 = Date.now();
  while (Date.now() - t0 < 12000) {
    try { if (d() && d().documentElement.dataset.booted === '1') break; } catch { }
    await sleep(80);
  }
  await sleep(300);
  return fr;
}

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  /* 桌面：环形 */
  const wide = await openFrame(1400, 900);
  const wd = wide.contentDocument;
  const ww = wide.contentWindow;
  ok('桌面端应用启动', wd.documentElement.dataset.booted === '1');

  const ringWide = ww.getComputedStyle(wd.querySelector('.hub-ring-svg')).display;
  ok('桌面端显示整环', ringWide !== 'none', ringWide);
  const listWide = ww.getComputedStyle(wd.querySelector('.hub-list')).display;
  ok('桌面端不显示卡片列表', listWide === 'none', listWide);

  const labelWide = ww.getComputedStyle(wd.querySelector('.nav-label')).display;
  ok('桌面端导航显示文字标签', labelWide !== 'none', labelWide);

  /* 窄屏：退化 */
  const narrow = await openFrame(760, 900);
  const nd = narrow.contentDocument;
  const nw = narrow.contentWindow;
  ok('窄屏应用启动', nd.documentElement.dataset.booted === '1');

  const ringNarrow = nw.getComputedStyle(nd.querySelector('.hub-ring-svg')).display;
  ok('窄屏隐藏整环', ringNarrow === 'none', ringNarrow);

  const listNarrow = nw.getComputedStyle(nd.querySelector('.hub-list'));
  ok('窄屏改为卡片列表', listNarrow.display === 'grid', listNarrow.display);
  ok('窄屏列表两列', listNarrow.gridTemplateColumns.split(' ').length === 2, listNarrow.gridTemplateColumns);

  const nodeNarrow = nd.querySelector('.hub-node');
  ok('窄屏卡片是常规流', nw.getComputedStyle(nodeNarrow).position === 'static',
    nw.getComputedStyle(nodeNarrow).position);

  const labelNarrow = nw.getComputedStyle(nd.querySelector('.nav-label')).display;
  ok('窄屏导航收起文字，只留图标', labelNarrow === 'none', labelNarrow);

  const coreNarrow = nd.querySelector('.hub-core').getBoundingClientRect();
  ok('窄屏主圆仍在最上方', coreNarrow.top > 0, Math.round(coreNarrow.top));

  return checks;
}
