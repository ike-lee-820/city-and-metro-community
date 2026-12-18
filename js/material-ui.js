'use strict';
/* 社区修改版 · Material 界面集成层（只动显示层，不删改任何玩法控件）
   之前「云存档 · 设置」是一个固定悬浮按钮，压住右侧详情面板、缩放控件与顶栏。
   现在把同一个按钮变成 MD3 导航项，插入游戏自己的导航容器：
     电脑 / 平板 → #dock（navigation rail）；手机 → #toolbar（bottom navigation bar）
   身份角标收进面板标题栏与主菜单，不再悬浮覆盖。
   容器由原版 UI 构造一次、之后只切换类名，因此只需在启动时挂一次，无需 DOM 观察器。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var CLOUD_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 18h11a3.5 3.5 0 0 0 .4-7 5.5 5.5 0 0 0-10.6-1.2A3.8 3.8 0 0 0 6.5 18z"/><path d="M12 11v5m0 0-2-2m2 2 2-2"/></svg>';
  var CLOSE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var fab = null, badge = null, placed = '';

  function host() {
    var device = CM.DeviceProfile ? CM.DeviceProfile.get() : 'desktop';
    return device === 'phone' ? document.querySelector('#toolbar') : document.querySelector('#dock');
  }
  function place() {
    if (!fab) return;
    var h = host();
    if (!h) return;
    if (fab.parentNode !== h) h.appendChild(fab);
    placed = h.id;
    fab.setAttribute('data-cm-slot', h.id);
  }
  function setup() {
    fab = document.querySelector('.cm-fab');
    badge = document.querySelector('.cm-badge');
    if (fab) {
      fab.innerHTML = CLOUD_SVG;
      fab.setAttribute('aria-label', '云存档与社区版设置');
      fab.setAttribute('data-tip', '云存档与社区版设置');
      place();
    }
    var close = document.querySelector('.cm-head .cm-close');
    if (close) close.innerHTML = CLOSE_SVG;
    if (badge) {
      var head = document.querySelector('.cm-head');
      if (head) head.insertBefore(badge, head.firstChild);
    }
    if (CM.DeviceProfile && CM.DeviceProfile.on) CM.DeviceProfile.on(place);
    window.addEventListener('cm:devicechange', place);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
  window.addEventListener('metro-ready', place, { once: true });
  CM.MaterialUI = {
    slot: function () { return placed; },
    replan: place
  };
})(window.CM);
