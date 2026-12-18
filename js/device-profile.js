'use strict';
/* 社区改版 · 三端设备画像
   仅在显示层输出 data-device / data-input / data-device-mode，不参与模拟、寻路、地图与存档数据。
   原版的 mobile / desktop 两级适配保留，这里补出独立的 tablet 档，并允许玩家手动锁定档位。 */
(function (CM) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  var KEY = 'cm1.community.device';
  var MODES = ['auto', 'phone', 'tablet', 'desktop'];
  var root = document.documentElement;
  var subs = [];
  var mode = 'auto';
  try { var saved = localStorage.getItem(KEY); if (MODES.indexOf(saved) >= 0) mode = saved; } catch (e) { /* 存储不可用 */ }

  function mm(q) { return window.matchMedia ? window.matchMedia(q) : { matches: false }; }
  function nativePlatform() {
    try { if (window.Capacitor && window.Capacitor.getPlatform) return window.Capacitor.getPlatform(); } catch (e) {}
    return '';
  }
  function touchCapable() {
    var coarse = mm('(pointer: coarse)').matches;
    return coarse || (navigator.maxTouchPoints || 0) > 0 || 'ontouchstart' in window;
  }
  function detect() {
    if (mode !== 'auto') return mode;
    var ua = navigator.userAgent || '';
    var platform = nativePlatform();
    var touch = touchCapable();
    var shortSide = Math.min(window.innerWidth || 0, window.innerHeight || 0) || 0;
    // 桌面壳（Electron 本地服务）与无触屏的浏览器窗口始终是电脑档。
    if (/Electron|CityAndMetroDesktop/i.test(ua) && !touch) return 'desktop';
    if (!touch) return 'desktop';
    // 触控设备按短边区分手机与平板；iPadOS 常伪装成桌面 UA，用触控点数兜底。
    if (/iPad|Tablet/i.test(ua) || shortSide >= 600 || platform === 'ipad') return 'tablet';
    return 'phone';
  }

  var current = null, timer = 0;
  function apply(force) {
    var device = detect();
    var input = touchCapable() ? 'touch' : 'pointer';
    if (!force && device === current) return current;
    current = device;
    root.dataset.device = device;
    root.dataset.input = input;
    root.dataset.deviceMode = mode;
    try {
      window.dispatchEvent(new CustomEvent('cm:devicechange', { detail: { device: device, input: input, mode: mode } }));
    } catch (e) { /* 老 WebView 无 CustomEvent */ }
    for (var i = 0; i < subs.length; i++) { try { subs[i](device, input); } catch (e) {} }
    // 档位变化后让原有 HUD 与工具栏按新尺寸重新排布（延后到本帧结束，避开初始化顺序）。
    if (CM.ui) setTimeout(function () {
      try { if (CM.ui.layoutHud) CM.ui.layoutHud(); if (CM.ui.renderToolbar) CM.ui.renderToolbar(); } catch (e) {}
    }, 0);
    return device;
  }

  var Device = CM.DeviceProfile = {
    MODES: MODES,
    detect: detect,
    get: function () { return current || apply(true); },
    mode: function () { return mode; },
    input: function () { return touchCapable() ? 'touch' : 'pointer'; },
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
    set: function (next) {
      if (MODES.indexOf(next) < 0) return Device.get();
      mode = next;
      try { localStorage.setItem(KEY, next); } catch (e) {}
      return apply(true);
    },
    refresh: function () { return apply(false); }
  };
  apply(true);
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(function () { apply(false); }, 120);
  }
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  if (window.visualViewport && window.visualViewport.addEventListener) window.visualViewport.addEventListener('resize', schedule, { passive: true });
})(window.CM);
