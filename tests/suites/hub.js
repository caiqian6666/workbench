/* 阶段 B · 首页环形枢纽 */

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

  const stage = d().querySelector('.hub-stage');
  ok('首页有环形枢纽容器', !!stage);

  const nodes = [...d().querySelectorAll('.hub-node')];
  ok('环绕 8 个板块', nodes.length === 8, nodes.length);
  ok('内圈 4 个 / 外圈 4 个',
    nodes.filter(n => n.classList.contains('hub-in')).length === 4 &&
    nodes.filter(n => n.classList.contains('hub-out')).length === 4,
    nodes.map(n => n.classList.contains('hub-in') ? 'in' : 'out').join(','));
  ok('每个板块都有可点击链接',
    nodes.every(n => n.tagName === 'A' && /^#\//.test(n.getAttribute('href'))));
  ok('板块 key 覆盖其余 8 个模块',
    ['plan', 'media', 'dev', 'consult', 'fitness', 'play', 'diet', 'settings']
      .every(k => nodes.some(n => n.dataset.key === k)),
    nodes.map(n => n.dataset.key).join(','));

  const core = d().querySelector('.hub-core');
  const rate = d().querySelector('.hub-rate');
  ok('中心主圆存在', !!core);
  ok('主圆显示完成率（0-100%）', !!rate && /^\d{1,3}%$/.test(rate.textContent.trim()), rate && rate.textContent);
  ok('主圆有进度环', !!d().querySelector('.hub-ring-fg'));
  ok('主圆显示“今日完成”', /今日完成/.test(core.textContent));

  /* 悬停：本体放大、其余让位，形状不变（只有 scale） */
  const first = nodes[0];
  const other = nodes[1];
  first.dispatchEvent(new PointerEvent('pointerenter', { bubbles: true }));
  await sleep(120);
  ok('悬停后本体高亮', first.classList.contains('is-active'));
  ok('悬停后容器进入让位状态', stage.classList.contains('is-focusing'));
  const s1 = w().getComputedStyle(first).getPropertyValue('--s').trim();
  const s2 = w().getComputedStyle(other).getPropertyValue('--s').trim();
  ok('本体等比放大 1.06', Math.abs(Number(s1) - 1.06) < 1e-6, s1);
  ok('其余板块缩小到 0.95', Math.abs(Number(s2) - 0.95) < 1e-6, s2);

  const tf = w().getComputedStyle(first).transform;
  const scaleOnly = /^matrix\((-?[\d.]+), 0, 0, (-?[\d.]+),/.test(tf);
  const a = tf.startsWith('matrix(') ? tf.slice(7).split(',').map(Number) : [];
  ok('只有等比缩放，没有拉伸', scaleOnly && Math.abs(a[0] - a[3]) < 1e-3,
    { transform: tf.slice(0, 60), sx: a[0], sy: a[3] });

  first.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
  await sleep(120);
  ok('移开后复位', !stage.classList.contains('is-focusing') && !first.classList.contains('is-active'));

  /* 点击进入板块 */
  nodes.find(n => n.dataset.key === 'plan').click();
  const navOk = await wait(() => d().getElementById('page-title').textContent === '今日计划', 4000);
  ok('点击板块会跳到对应页面', navOk, d().getElementById('page-title').textContent);

  return checks;
}
