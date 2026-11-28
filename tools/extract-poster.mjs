/* 从 idle.webm 抽一帧当静态兜底图（poster.png），不依赖 ffmpeg。
   用法：node tools/extract-poster.mjs
   做法：临时起一个静态服务 → Edge 无头打开一个页面 → 页面里 seek 到首帧
   → canvas 抓帧 → 回传 dataURL → 这里写盘。顺带把 alpha 极值报出来，
   用来确认透明通道没丢（丢了就是黑底，阶段 0 的退出条件）。 */

import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const VIDEO = '/assets/pet/feiyu/idle.webm';
const OUT = path.join(ROOT, 'assets', 'pet', 'feiyu', 'poster.png');

const PAGE = `<!doctype html><meta charset="utf-8"><pre id="out">pending</pre>
<script type="module">
const out = document.getElementById('out');
const done = (o) => { out.textContent = 'RESULT:' + JSON.stringify(o); };
try {
  const v = document.createElement('video');
  v.src = ${JSON.stringify(VIDEO)};
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:-9999px';
  document.body.appendChild(v);
  const ev = (t, ms = 12000) => new Promise((res, rej) => {
    const t0 = Date.now();
    const h = () => { if (v.readyState >= (t === 'loadeddata' ? 2 : 1)) { cleanup(); res(); } };
    const cleanup = () => { v.removeEventListener(t, h); clearInterval(iv); };
    const iv = setInterval(() => { if (Date.now() - t0 > ms) { cleanup(); rej(new Error('超时 ' + t)); } h(); }, 30);
    v.addEventListener(t, () => { cleanup(); res(); });
  });
  await ev('loadeddata');
  v.currentTime = Math.min(0.1, (v.duration || 1) / 2);
  await new Promise(r => v.addEventListener('seeked', r, { once: true }));
  const c = document.createElement('canvas');
  c.width = v.videoWidth; c.height = v.videoHeight;
  const ctx = c.getContext('2d');
  ctx.drawImage(v, 0, 0);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  let aMin = 255, aMax = 0, transparent = 0;
  for (let i = 3; i < px.length; i += 4) { const a = px[i]; if (a < aMin) aMin = a; if (a > aMax) aMax = a; if (a < 8) transparent++; }
  done({ ok: true, w: c.width, h: c.height, aMin, aMax,
         transparentPct: Math.round(transparent / (px.length / 4) * 1000) / 10,
         png: c.toDataURL('image/png') });
} catch (e) { out.textContent = 'ERROR:' + (e && e.message || e); }
</script>`;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webm': 'video/webm', '.png': 'image/png', '.json': 'application/json; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/__poster.html') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
    return;
  }
  const file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  try {
    const buf = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': buf.length }).end(buf);
  } catch { res.writeHead(404).end(); }
});

const port = await new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)));
const profile = mkdtempSync(path.join(tmpdir(), 'wb-poster-'));
const dom = await new Promise((resolve, reject) => {
  const p = spawn(EDGE, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--mute-audio', `--user-data-dir=${profile}`,
    '--dump-dom', '--virtual-time-budget=15000', `http://127.0.0.1:${port}/__poster.html`],
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d.toString('utf8'); });
  p.stderr.on('data', d => { err += d.toString('utf8'); });
  p.on('error', reject);
  p.on('close', () => resolve(out || ('(空输出) ' + err.slice(-500))));
});
server.close();
try { rmSync(profile, { recursive: true, force: true }); } catch { }

const m = dom.match(/RESULT:([\s\S]*?)<\/pre>/);
if (!m) {
  const e = dom.match(/ERROR:([\s\S]*?)<\/pre>/);
  console.error('抓帧失败：' + (e ? e[1] : dom.slice(-600)));
  process.exit(1);
}
const info = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
const png = Buffer.from(info.png.split(',')[1], 'base64');
writeFileSync(OUT, png);
const colorType = png[25];
console.log(JSON.stringify({
  file: path.relative(ROOT, OUT), bytes: statSync(OUT).size, w: info.w, h: info.h,
  alphaMin: info.aMin, alphaMax: info.aMax, transparentPct: info.transparentPct,
  pngColorType: colorType, hasAlpha: colorType === 6,
}, null, 2));
if (info.aMax === 0 || info.transparentPct < 1) {
  console.error('警告：几乎不透明，透明通道可能没播出来（阶段 0 的停止条件）');
  process.exit(2);
}
