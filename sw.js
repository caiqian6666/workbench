/* 工作台 · Service Worker（只在网页版注册）
   策略：网络优先，成功就顺手更新缓存；断网时用缓存，保证手机加到主屏后离线也能开。
   /api/ 请求一律直连，不缓存（本地服务模式用不到，网页版也没有）。 */

const CACHE = 'workbench-v1';
const PRECACHE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/store.js',
  './js/persist.js',
  './js/ambient.js',
  './js/util.js',
  './js/ui.js',
  './js/model.js',
  './js/summary.js',
  './js/charts.js',
  './js/views/home.js',
  './js/views/plan.js',
  './js/views/media.js',
  './js/views/dev.js',
  './js/views/consult.js',
  './js/views/fitness.js',
  './js/views/diet.js',
  './js/views/play.js',
  './js/views/settings.js',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()).catch(() => { })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => { })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/api/') === 0) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => { });
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
