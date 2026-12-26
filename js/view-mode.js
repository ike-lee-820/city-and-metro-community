'use strict';
/* 社区修改版 · dock 上的 2D / 3D 一键切换
   原版 v3.6 起自带 setMapView / Settings.mapView（设置 → 画面 → 地图视角）与 2D 俯视渲染，
   社区层不再自己包装投影矩阵，只把同一入口提到 dock 里，避免与内置过渡动画冲突。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  function is2D() {
    try { return CM.Settings && CM.Settings.get('mapView') === '2d'; }
    catch (e) { return !!(CM.R && CM.R.cam && CM.R.cam.view === 0); }
  }
  function set(v) {
    var mode = v ? '2d' : '3d';
    try { if (CM.Settings) CM.Settings.set('mapView', mode); } catch (e) {}
    // 主菜单 / 未开局时没有订阅者，直接让渲染器同步一次。
    try {
      var R = CM.R;
      if (R && R.setMapView && (!CM.ui || !CM.ui.g || !CM.ui.g())) R.setMapView(mode);
    } catch (e) {}
    sync();
    try { window.dispatchEvent(new CustomEvent('cm:viewmode', { detail: { flat: !!v } })); } catch (e) {}
  }
  function sync() {
    var b = document.querySelector('.cm-view2d-btn');
    if (!b) return;
    var flat = is2D();
    b.textContent = flat ? '3D' : '2D';
    b.setAttribute('data-tip', flat ? '当前 2D 俯视，点击切换回 3D' : '当前 3D 视角，点击切换为 2D');
  }
  function install() {
    var dock = document.querySelector('#dock');
    if (!dock || dock.querySelector('.cm-view2d-btn')) return;
    var h = CM.U.h;
    var b = h('button', { class: 'dockbtn cm-view2d-btn', type: 'button', 'data-tip': '切换 2D / 3D 地图', 'aria-label': '切换 2D / 3D 地图',
      onclick: function () {
        try { if (CM.ui && CM.ui.toggleView) CM.ui.toggleView(); else set(!is2D()); }
        catch (e) { set(!is2D()); }
        sync();
      } }, h('span', { class: 'cm-brush-lb' }, is2D() ? '3D' : '2D'));
    dock.appendChild(b);
    sync();
  }
  window.addEventListener('metro-ready', function () { try { install(); sync(); } catch (e) {} }, { once: true });
  window.addEventListener('cm:devicechange', function () { try { install(); sync(); } catch (e) {} });
  window.addEventListener('cm:viewmode', sync);

  CM.ViewMode = {
    is2D: is2D,
    set: set,
    toggle: function () { set(!is2D()); return is2D(); },
    sync: sync,
  };
})(window.CM);
