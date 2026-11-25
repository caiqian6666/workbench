/* 阶段 C · 背景氛围层（星空 / 粒子 / 线框 / 浅色降透明） */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const fr = document.createElement('iframe');
  fr.style.cssText = 'width:1400px;height:900px;border:0';
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const wait = async (fn, timeout = 10000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  const canvas = d().getElementById('ambient');
  ok('背景层 canvas 存在', !!canvas);
  ok('canvas 已初始化', canvas && canvas.dataset.ready === '1', canvas && canvas.dataset.ready);
  ok('星点数量 >= 60', Number(canvas.dataset.stars) >= 60, canvas && canvas.dataset.stars);

  const pCount = Number(canvas.dataset.particles);
  ok('光粒子数量明显增多（>= 70）', pCount >= 70, pCount);

  const [rMin, rMax] = (canvas.dataset.particleRange || '0-0').split('-').map(Number);
  ok('光粒子个头变大（最大 >= 3）', rMax >= 3, { rMin, rMax });
  ok('光粒子大小不一（最大 / 最小 > 2）', rMin > 0 && rMax / rMin > 2, { rMin, rMax, ratio: +(rMax / rMin).toFixed(2) });
  ok('canvas 尺寸已设置', canvas.width > 0 && canvas.height > 0, canvas && `${canvas.width}x${canvas.height}`);
  ok('初始模式是深色', canvas.dataset.mode === 'dark', canvas && canvas.dataset.mode);

  // 背景必须垫在内容下面，不能盖住正文
  const z = fr.contentWindow.getComputedStyle(canvas).zIndex;
  ok('canvas 层级在内容之下', Number(z) < 1, z);

  ok('有网格层', !!d().querySelector('.bg-grid'));
  ok('有噪点层', !!d().querySelector('.grain'));

  // 切到浅色：氛围层应自动降透明（数据标记随渲染更新）
  d().getElementById('theme-toggle').click();
  const toLight = await wait(() => canvas.dataset.mode === 'light', 3000);
  ok('切到浅色后氛围层跟随', toLight, canvas.dataset.mode);

  d().getElementById('theme-toggle').click();
  await wait(() => d().documentElement.dataset.theme === 'dark', 4000);
  const themeBack = d().documentElement.dataset.theme;
  ok('再次点击切回深色主题', themeBack === 'dark', themeBack);
  const toDark = await wait(() => canvas.dataset.mode === 'dark', 5000);
  ok('切回深色后氛围层跟随', toDark, { mode: canvas.dataset.mode, err: canvas.dataset.err || null });

  return checks;
}
