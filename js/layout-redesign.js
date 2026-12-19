'use strict';
/* 社区修改版 · 布局编排层
   布局本身全部由 css/layout-redesign.css 的变量与两套槽位规则完成（浏览器一次重排即可）。
   这里只做三件轻量事，且仅在设备档位变化 / 启动时执行，没有 DOM 观察器、没有逐帧回调：
     1) 输出 data-layout 便于诊断与自动化校验；
     2) 档位切换后请原版 UI 按新尺寸重新测量（工具栏高亮位置、HUD 折叠阈值等）；
     3) 复位横向 chip 条滚动位置，避免切档后停留在旧偏移。
   不新增、不删除、不重建任何控件，玩法入口与事件绑定原样保留。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var root = document.documentElement, scheduled = 0;

  function relayout() {
    var device = CM.DeviceProfile ? CM.DeviceProfile.get() : 'desktop';
    root.dataset.layout = device === 'phone' ? 'bottom-nav' : 'nav-rail';
    var dock = document.querySelector('#dock');
    if (dock && device === 'phone' && dock.scrollLeft) dock.scrollLeft = 0;
    // 原版工具栏高亮指示器用 offsetLeft/offsetWidth 计算，布局变了必须重测一次。
    if (CM.ui) {
      try { if (CM.ui.layoutHud) CM.ui.layoutHud(); } catch (e) {}
      try { if (CM.ui.renderToolbar) CM.ui.renderToolbar(); } catch (e) {}
      try { if (CM.ui.queueLayout) CM.ui.queueLayout(); } catch (e) {}
    }
  }
  function schedule() {
    clearTimeout(scheduled);
    scheduled = setTimeout(relayout, 32);
  }

  if (CM.DeviceProfile && CM.DeviceProfile.on) CM.DeviceProfile.on(schedule);
  window.addEventListener('cm:devicechange', schedule);
  window.addEventListener('resize', schedule, { passive: true });
  if (window.visualViewport && window.visualViewport.addEventListener)
    window.visualViewport.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('metro-ready', relayout, { once: true });
  if (document.readyState !== 'loading') schedule();
  else document.addEventListener('DOMContentLoaded', schedule);

  CM.LayoutRedesign = {
    layout: function () { return root.dataset.layout; },
    relayout: relayout
  };
})(window.CM);
