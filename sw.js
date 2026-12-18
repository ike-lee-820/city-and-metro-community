'use strict';
/* 社区改版 · 离线 Service Worker
   网页版首次进入后台预缓存全部游戏资源；之后所有地理数据、词典、图片与脚本都从本地 Cache Storage 读取。
   安装包（APK / EXE）内资源已内嵌，不依赖本文件。 */
const CACHE = 'cm-community-v1';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(['./', 'index.html', 'css/style.css', 'css/community.css', 'game-manifest.json']).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return; // 云存档等外部请求不拦截
  // 版本清单始终取最新，避免旧缓存让资源版本校验失效。
  if (url.pathname.endsWith('/game-manifest.json')) {
    event.respondWith(fetch(req).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  // 预缓存由 offline-runtime 的后台批次写入（每文件只写一次）；此处只读缓存，
  // 不对每个请求再 clone + put 一遍，避免首次启动时把 60MB 资源写两遍拖慢主线程。
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).catch(() => caches.match('index.html', { ignoreSearch: true })))
  );
});
