/* 阶段 0 · 大肥鱼素材与可行性
   验的是「素材真的能用」：五个 webm 在、体积不像空文件、浏览器能解码出画面、
   静态兜底图带透明通道。任何一个不在，阶段 1 的播放层就无从谈起。

   两个无头环境的坑，写在这里免得下次再踩：
   1. 必须用真实事件等（loadeddata/seeked），不要轮询——--virtual-time-budget
      下 setInterval 会被瞬间烧完，而媒体解码还没开始，readyState 永远停在 1。
   2. video 要在 run() 的第一件事就建好并开始加载，再去做其它 fetch；否则页面
      一旦没有挂着的网络请求，虚拟时间会直接跑到底，视频来不及解码。 */

const ANIMS = ['idle', 'poke', 'poke2', 'drag', 'drowse', 'sleep', 'wake', 'eat', 'eat2', 'dance', 'dance2', 'code', 'desk'];
const MIN_BYTES = 150 * 1024;
const MAX_BYTES = 1.5 * 1024 * 1024;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/** 等条件成立，超时返回 false（只用于图片这类同步就绪的东西） */
async function until(fn, timeout = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    try { if (await fn()) return true; } catch { /* 还没好 */ }
    await sleep(50);
  }
  return false;
}

/** 等事件，且如果条件已经满足就直接返回 */
function waitEvent(el, type) {
  return new Promise((resolve) => {
    const done = () => { cleanup(); resolve(type); };
    const fail = () => { cleanup(); resolve('error'); };
    const ready = () => { cleanup(); resolve('ready'); };
    const cleanup = () => {
      el.removeEventListener(type, done);
      el.removeEventListener('error', fail);
    };
    if (type === 'loadeddata' && el.readyState >= 2) { ready(); return; }
    if (type === 'seeked' && !el.seeking) { ready(); return; }
    el.addEventListener(type, done, { once: true });
    el.addEventListener('error', fail, { once: true });
  });
}

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  /* 先把视频挂上去开始加载，别让虚拟时间空转（坑 2） */
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.src = '/assets/pet/feiyu/idle.webm';
  v.style.cssText = 'position:fixed;left:-9999px;top:0';
  document.body.appendChild(v);
  const videoLoaded = waitEvent(v, 'loadeddata');

  /* 1. 五个动画文件都在，体积合理 */
  for (const name of ANIMS) {
    const url = `/assets/pet/feiyu/${name}.webm`;
    let status = 0;
    let bytes = 0;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      status = r.status;
      bytes = (await r.arrayBuffer()).byteLength;
    } catch { /* 下面按 0 记 */ }
    ok(`${name}.webm 能取到`, status === 200, status);
    ok(`${name}.webm 体积在 150KB–1.5MB`, bytes > MIN_BYTES && bytes < MAX_BYTES, bytes);
  }

  /* 2. 静态兜底图 + 表情包 */
  const poster = '/assets/pet/feiyu/poster.png';
  let posterOk = false;
  let posterBytes = 0;
  try {
    const r = await fetch(poster, { cache: 'no-store' });
    posterOk = r.status === 200;
    posterBytes = (await r.arrayBuffer()).byteLength;
  } catch { /* noop */ }
  ok('poster.png 能取到', posterOk, posterBytes);
  ok('poster.png 不是空图', posterBytes > 4096, posterBytes);

  const memes = ['可爱.png', '压力一只大肥鱼.png', '厉害了我的鲸.png'];
  for (const m of memes) {
    const r = await fetch(`/assets/pet/feiyu/memes/${encodeURIComponent(m)}`, { cache: 'no-store' }).catch(() => null);
    ok(`表情包 ${m} 能取到`, !!r && r.status === 200, r && r.status);
  }

  /* 3. 浏览器能不能真的解码出画面（阶段 0 的核心） */
  const gotData = await videoLoaded;
  ok('idle.webm 能加载出画面（readyState ≥ 2）', v.readyState >= 2,
    { event: gotData, readyState: v.readyState, canPlay: v.canPlayType('video/webm; codecs="vp9"') });
  ok('idle.webm 有真实尺寸', v.videoWidth > 0 && v.videoHeight > 0, { w: v.videoWidth, h: v.videoHeight });

  /* 首帧能画进 canvas：解码成功且不是纯色块 */
  let drawn = null;
  try {
    if (v.readyState >= 2 && v.videoWidth > 0) {
      const seeked = waitEvent(v, 'seeked');
      v.currentTime = Math.min(0.1, (v.duration || 1) / 2);
      await seeked;
      const c = document.createElement('canvas');
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(v, 0, 0);
      const px = ctx.getImageData(0, 0, c.width, c.height).data;
      let alpha0 = 0;
      let opaque = 0;
      const colors = new Set();
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 8) alpha0++;
        else {
          opaque++;
          if (colors.size < 64) colors.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
        }
      }
      drawn = { w: c.width, h: c.height, transparentPct: Math.round(alpha0 / (px.length / 4) * 1000) / 10, colors: colors.size };
    }
  } catch (e) { drawn = { error: String(e && e.message || e) }; }
  ok('首帧能画进 canvas', !!drawn && !drawn.error, drawn && (drawn.error || drawn));
  ok('画面有内容（颜色种数 > 3）', !!drawn && !drawn.error && drawn.colors > 3, drawn && drawn.colors);

  /* 4. 静态兜底图也能画（说明 poster 能顶替视频） */
  let posterAlpha = null;
  try {
    const img = new Image();
    img.src = poster;
    const okImg = await until(() => img.complete && img.naturalWidth > 0, 8000);
    ok('poster 能解码', okImg, img.naturalWidth);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || 1;
    c.height = img.naturalHeight || 1;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, c.width, c.height).data;
    let transparent = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 8) transparent++;
    posterAlpha = Math.round(transparent / (px.length / 4) * 1000) / 10;
  } catch (e) { posterAlpha = 'err:' + String(e && e.message || e); }
  ok('poster 带透明通道（不是黑底块）', typeof posterAlpha === 'number' && posterAlpha > 1, posterAlpha);

  v.remove();
  return checks;
}
