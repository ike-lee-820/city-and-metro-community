'use strict';
/* 社区改版 · 语言切换加速
   1) 游戏启动空闲后预构建 21 张地图的地名表、词典 trie、英文模板与繁体转换器；
   2) 切语言不再清空译文缓存（见 i18n.js 的按语言分区缓存），并跳过同语言的重复整页重译；
   3) 记录切换耗时，供社区版面板查看。核心模拟、地图数据与存档原文均不变。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var I = CM.I18n;
  if (!I) return;
  var stats = { prewarm: null, applyMs: 0, applyCount: 0, lastLanguage: null };
  var base = I.apply;
  I.apply = function (next) {
    var before = I.get();
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    var result = base(next);
    if (I.get() !== before) {
      stats.applyCount++;
      stats.applyMs = Math.round(((window.performance && performance.now) ? performance.now() : Date.now()) - t0);
      stats.lastLanguage = I.get();
    }
    return result;
  };
  function idle(fn) {
    // 片与片之间留出一帧以上，且只在空闲回调里执行，避免连续预热挤占渲染帧。
    return setTimeout(function () {
      if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 3000 });
      else fn({ timeRemaining: function () { return 6; }, didTimeout: false });
    }, 120);
  }
  function warm() {
    if (!CM.MAPS) { idle(warm); return; }
    try {
      // 分片构建地名表：单次不超过 6ms，不再出现整段同步长任务。
      stats.prewarm = I.prewarmIdle ? I.prewarmIdle(idle) : (I.prewarm ? I.prewarm() : null);
    }
    catch (e) { stats.prewarm = { error: String(e && e.message || e) }; }
  }
  window.addEventListener('metro-ready', function () { idle(warm); }, { once: true });
  CM.I18nFast = {
    stats: function () { return { prewarm: stats.prewarm, applyMs: stats.applyMs, applyCount: stats.applyCount, lastLanguage: stats.lastLanguage, live: I.stats ? I.stats() : null }; },
    prewarm: warm
  };
})(window.CM);
