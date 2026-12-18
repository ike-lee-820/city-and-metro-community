'use strict';
/* 社区改版 · 显示层性能增量（界面结构与视觉完全不变）
   1) Canvas 文本测量缓存：渲染每帧要测量大量地名 / 标签，font + 文本 + 语言相同的结果复用；
      语言切换、字体加载完成、窗口尺寸变化时清空，保证与原版逐像素一致。
   2) 全屏画布加 contain 提示，缩小浏览器重排 / 重绘范围，不改变任何绘制内容。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  // 地名 / 标签数量大，用 FIFO 淘汰代替整体清空，避免缓存反复抖动导致测量回退到原生慢路径。
  var LIMIT = 16384;
  var fields = ['width', 'actualBoundingBoxLeft', 'actualBoundingBoxRight', 'actualBoundingBoxAscent',
    'actualBoundingBoxDescent', 'fontBoundingBoxAscent', 'fontBoundingBoxDescent',
    'emHeightAscent', 'emHeightDescent', 'hangingBaseline', 'alphabeticBaseline', 'ideographicBaseline'];
  var caches = [];
  var clear = function () { for (var i = 0; i < caches.length; i++) caches[i].clear(); };
  function wrap(proto) {
    if (!proto || !proto.measureText || proto.measureText.__cmCached) return;
    var base = proto.measureText, cache = new Map();
    caches.push(cache);
    var fn = function (value) {
      var lang = CM.I18n ? CM.I18n.get() : '';
      var key = this.font + '\0' + String(value) + '\0' + lang;
      var hit = cache.get(key);
      if (hit !== undefined) return hit;
      var m = base.call(this, value), snap = {};
      for (var i = 0; i < fields.length; i++) snap[fields[i]] = m[fields[i]];
      if (cache.size >= LIMIT) cache.delete(cache.keys().next().value);   // FIFO 淘汰最早项
      cache.set(key, snap);
      return snap;
    };
    fn.__cmCached = true;
    proto.measureText = fn;
  }
  try {
    if (window.CanvasRenderingContext2D) wrap(window.CanvasRenderingContext2D.prototype);
    if (window.OffscreenCanvasRenderingContext2D) wrap(window.OffscreenCanvasRenderingContext2D.prototype);
  } catch (e) { /* 上下文原型不可写时跳过，不影响绘制 */ }
  try { if (CM.I18n && CM.I18n.on) CM.I18n.on(clear); } catch (e) {}
  try { if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', clear); } catch (e) {}
  window.addEventListener('resize', clear, { passive: true });
  var style = document.createElement('style');
  style.textContent = '#map,#map3d,#map-gpu,#maplight{contain:layout paint}';
  document.head.appendChild(style);
  CM.DisplayPerf = { caches: caches.length, clear: clear };
})(window.CM);
