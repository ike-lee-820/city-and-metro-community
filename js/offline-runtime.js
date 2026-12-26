'use strict';
/* 社区改版 · 本地资源运行时
   原版的 21 张城市地理数据、英译词典、分块索引、模型与图片都随包发布，模拟 / 寻路 / 瓦片全部在
   客户端 Worker 与 WASM 内核中计算。本模块把首次联网读取收敛为「下载到本地一次」，之后完全离线：
   - 网页版：Service Worker + Cache Storage 预缓存 dist 内全部资源，可断点续缓存；
   - APK / EXE：资源已内嵌在安装包，由本地 WebView 服务提供，不发任何外网数据请求。
   云存档是唯一可选的外网连接，且失败时自动降级为本地存档。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.offline.v2', CACHE = 'cm-community-v2';
  var protocol = location.protocol;
  var native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  var embedded = native || /^(file|capacitor|app|electron):$/i.test(protocol);
  var swSupported = 'serviceWorker' in navigator && /^https?:$/.test(protocol) && !native;
  var state = { embedded: embedded, swSupported: swSupported, total: 0, done: 0, failed: 0, running: false, complete: false };
  var queue = [];

  var lastEmit = 0, emitTimer = 0;
  function emit(force) {
    var fire = function () {
      lastEmit = Date.now();
      try { window.dispatchEvent(new CustomEvent('cm:offlineprogress', { detail: progress() })); } catch (e) {}
    };
    var now = Date.now(), gap = now - lastEmit;
    // 进度事件最多每 250ms 一次，避免每批下载都触发面板重排；开始/结束立即通知。
    if (force || gap >= 250) { clearTimeout(emitTimer); emitTimer = 0; fire(); }
    else if (!emitTimer) emitTimer = setTimeout(function () { emitTimer = 0; fire(); }, 250 - gap);
  }
  function progress() { return { embedded: embedded, swSupported: swSupported, total: state.total, done: state.done, failed: state.failed, running: state.running, complete: state.complete, percent: state.total ? Math.floor(state.done * 100 / state.total) : (embedded ? 100 : 0) }; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ done: state.done, complete: state.complete })); } catch (e) {} }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function isLocal(url) {
    try { return new URL(url, document.baseURI).origin === location.origin; } catch (e) { return false; }
  }
  function register() {
    if (!swSupported) return;
    try { navigator.serviceWorker.register('sw.js').catch(function () {}); } catch (e) {}
  }
  function priority(file) {
    if (/^js\/(?:geo_|data_|blocks_|locales\/)/.test(file)) return 3;
    if (/^(img|licenses)\//.test(file)) return 2;
    return 1;
  }
  async function plan() {
    var res = await fetch('game-manifest.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('manifest ' + res.status);
    var manifest = await res.json();
    var files = Object.keys(manifest.hashes || {}).filter(function (f) { return !/\.md$/i.test(f) && f !== '404.html'; });
    files.sort(function (a, b) { return priority(a) - priority(b) || (a < b ? -1 : 1); });
    queue = files.map(function (f) { return f.replace(/^\.\//, ''); });
    state.total = queue.length;
    var saved = load();
    if (saved && saved.complete && saved.done >= state.total) { state.done = state.total; state.complete = true; queue = []; emit(); return; }
    state.done = 0; state.failed = 0; state.complete = false;
    emit();
    pump();
  }
  async function pump() {
    if (state.running || state.complete || !queue.length || !('caches' in window)) return;
    state.running = true; emit(true);
    try {
      var cache = await caches.open(CACHE), sinceSave = 0;
      while (queue.length) {
        // 交互中、页面隐藏或帧预算吃紧时完全让出主线程；恢复后再续，不丢进度。
        var busy = (CM.R && CM.R.interacting) || document.hidden ||
          (CM.R && CM.R.lastFrameMs > 22) || (CM.game && CM.game.pending);
        if (busy) { await new Promise(function (r) { setTimeout(r, 500); }); continue; }
        var batch = queue.splice(0, 1);
        await Promise.all(batch.map(async function (f) {
          try { await cache.add(f); state.done++; }
          catch (e) { state.failed++; }
        }));
        if (++sinceSave >= 8) { save(); sinceSave = 0; }
        emit();
        // 单文件小批 + 500ms 间隔；在 APK/EXE 内嵌资源时本逻辑不运行。
        await new Promise(function (r) { setTimeout(r, 500); });
      }
      state.complete = true; save();
    } catch (e) { /* 缓存不可用时仍可按原版方式在线游玩 */ }
    finally { state.running = false; emit(true); }
  }
  var Runtime = CM.OfflineRuntime = {
    progress: progress,
    isLocal: isLocal,
    retry: function () { if (!embedded) { queue = []; state.complete = false; plan().catch(function () {}); } },
    start: function () {
      register();
      if (embedded) { state.total = 1; state.done = 1; state.complete = true; emit(); return; }
      // 空闲后再开始下载，避免和首屏启动抢带宽。
      var go = function () { plan().catch(function () {}); };
      if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 6000 }); else setTimeout(go, 2000);
    }
  };
  window.addEventListener('online', function () { if (!embedded && !state.complete) Runtime.retry(); });
  window.addEventListener('metro-ready', function () { Runtime.start(); }, { once: true });
})(window.CM);
