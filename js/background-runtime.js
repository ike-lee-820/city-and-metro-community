'use strict';
/* 社区改版 · 后台运行续跑（外围增量，不动主循环与模拟规则）
   Android 前台服务 / Electron 托盘让进程留在后台；但浏览器在页面隐藏时会暂停 rAF，
   游戏时间与模拟随之中断。这里在隐藏时以与原版 frame 相同的 dt 上限（0.1s/100ms）
   驱动 CM.game.update，并在恢复可见时立刻交还给原版 rAF 主循环。
   若 rAF 仍在运行（前台服务下 WebView 未节流），探针会让本模块完全让位，绝不重复推进。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var STEP_MS = 100, DT = 0.1;
  var lastRaf = performance.now(), timer = 0, lastStep = 0;

  function probe() { lastRaf = performance.now(); requestAnimationFrame(probe); }
  requestAnimationFrame(probe);

  function step() {
    var now = performance.now();
    // 原版主循环仍在跑时不插手；暂停、载入中、结算中也不额外推进。
    if (now - lastRaf < 220) return;
    var g = CM.game;
    if (!g || g.settlementError || CM.isLoading && CM.isLoading()) return;
    var dt = Math.min(DT, Math.max(0, (now - lastStep) / 1000));
    lastStep = now;
    if (dt <= 0) return;
    try { g.update(dt); } catch (e) { /* 与原版 frame 一致：异常不外抛 */ }
    // 后台期间定期走原版自动保存通道，云同步也由此触发。
    try {
      var ui = CM.ui;
      if (ui && !ui.isSaved() && CM.Settings && CM.Settings.get('autosave') &&
          now - (ui.lastAuto || 0) > 5 * 60 * 1000) ui.doAutosave();
    } catch (e) {}
  }

  function sync() {
    var hidden = document.hidden || document.visibilityState === 'hidden';
    if (hidden && !timer) {
      lastStep = performance.now();
      timer = setInterval(step, STEP_MS);
    } else if (!hidden && timer) {
      clearInterval(timer); timer = 0;
    }
  }
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('pagehide', function () {
    try { if (CM.ui && !CM.ui.isSaved()) CM.ui.doAutosave(); } catch (e) {}
  });
  sync();
  CM.BackgroundRuntime = { running: function () { return !!timer; } };
})(window.CM);
