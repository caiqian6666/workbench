/* 阶段 3 · 兼容与省电
   验三件现实里会咬人的事：
   1. 播不了 VP9 透明视频的浏览器（Safari）→ 静态图兜底，不能出黑块；
   2. 切走标签页 → 所有动画暂停；
   3. 切回来 → 接着播。 */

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

  ok('应用启动', await boot());

  /* 基线：能播的浏览器里，大肥鱼是 video */
  const feiyu = d().getElementById('pet-feiyu');
  ok('基线：大肥鱼是 video', !!feiyu && feiyu.querySelectorAll('video').length >= 1);
  if (!feiyu) return checks;   // 应用没起来时别往下崩，把上面的失败信息带回去

  /* 1. 切走 → 全暂停 */
  Object.defineProperty(d(), 'hidden', { configurable: true, get: () => true });
  d().dispatchEvent(new (w().Event)('visibilitychange'));
  await sleep(120);
  const vids = [...feiyu.querySelectorAll('video')];
  ok('页面隐藏后所有 video 暂停', vids.length >= 1 && vids.every(v => v.paused), vids.map(v => v.paused));

  /* 2. 切回来 → 接着播 */
  Object.defineProperty(d(), 'hidden', { configurable: true, get: () => false });
  d().dispatchEvent(new (w().Event)('visibilitychange'));
  await sleep(200);
  const front = feiyu.querySelector('.pet-video.on');
  ok('页面恢复后重新播放', !!front && !front.paused, { paused: front && front.paused });

  /* 3. 强制「播不了 VP9」→ 静态图兜底
     直接改 iframe 里的能力开关再重建宠物（重载页面会换一个 window，改原型没用）。 */
  w().__wb.pet.setVideoSupport(false);
  w().__wb.pet.initPet();
  await sleep(200);

  const f2 = d().getElementById('pet-feiyu');
  ok('兜底时大肥鱼还在', !!f2);
  ok('兜底时没有 video 元素', !!f2 && f2.querySelectorAll('video').length === 0);
  ok('兜底时用静态图', !!f2 && !!f2.querySelector('img'), f2 && f2.querySelector('img') && f2.querySelector('img').getAttribute('src'));
  ok('兜底时状态是 static', !!f2 && f2.dataset.state === 'static', f2 && f2.dataset.state);
  ok('立绘那只不受影响', !!d().getElementById('pet') && !!d().getElementById('pet').querySelector('img'));

  /* 恢复能力开关，别影响后面的用例 */
  w().__wb.pet.setVideoSupport(null);
  w().__wb.pet.initPet();
  await sleep(120);

  return checks;
}
