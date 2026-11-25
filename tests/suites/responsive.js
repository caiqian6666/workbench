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

  const nodeWide = wd.querySelector('.hub-node');
  const posWide = ww.getComputedStyle(nodeWide).position;
  ok('桌面端板块是绝对定位（环形）', posWide === 'absolute', posWide);

  const labelWide = ww.getComputedStyle(wd.querySelector('.nav-label')).display;
  ok('桌面端导航显示文字标签', labelWide !== 'none', labelWide);

  /* 窄屏：退化 */
  const narrow = await openFrame(760, 900);
  const nd = narrow.contentDocument;
  const nw = narrow.contentWindow;
  ok('窄屏应用启动', nd.documentElement.dataset.booted === '1');

  const nodeNarrow = nd.querySelector('.hub-node');
  const posNarrow = nw.getComputedStyle(nodeNarrow).position;
  ok('窄屏板块改为常规流（卡片列表）', posNarrow === 'static', posNarrow);

  const gridCols = nw.getComputedStyle(nd.querySelector('.hub-stage')).gridTemplateColumns;
  ok('窄屏环形区域变成两列网格', (gridCols.split(' ').length === 2), gridCols);

  const labelNarrow = nw.getComputedStyle(nd.querySelector('.nav-label')).display;
  ok('窄屏导航收起文字，只留图标', labelNarrow === 'none', labelNarrow);

  const coreNarrow = nd.querySelector('.hub-core').getBoundingClientRect();
  ok('窄屏主圆仍在最上方', coreNarrow.top > 0, Math.round(coreNarrow.top));

  return checks;
}
