'use strict';
/* 社区修改版 · 2D / 3D 地图切换与显示性能治理
   原版 computeTransform 固定用 3D 透视相机（WebGL 2 是硬性要求），没有 2D 入口。
   这里复用引擎自带的「2D→3D 过渡参数 t」：t=0 时正俯视、建筑压平、高度缩放为 0，
   即一张真正的 2D 地图；t=1 恢复原版三维。同时把三维分块、模型与动态装饰的绘制预算
   在 2D 下收紧，明显降低 GPU / 主线程负担，不改动任何玩法与地图数据。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.view2d';
  var on = false;
  try { on = localStorage.getItem(KEY) === '1'; } catch (e) {}

  function apply() {
    var R = CM.R;
    if (!R) return;
    try {
      R.tEase = on ? 0 : 1;
      R.computeTransform();
      R.projKey = '';
      if (R.game) R.warm && R.warm(600);
      if (CM.ui) { CM.ui.renderToolbar(); CM.ui.updateTop(); }
    } catch (e) { console.warn('视图切换失败', e); }
    try { window.dispatchEvent(new CustomEvent('cm:viewmode', { detail: { flat: on } })); } catch (e) {}
  }
  function set(v) {
    on = !!v;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) {}
    apply();
  }

  // computeTransform 固定 setupCamera(this, 1)；这里是同一份实现的唯一改动：t 由当前模式决定。
  if (CM.Renderer && CM.Renderer.prototype.computeTransform) {
    CM.Renderer.prototype.computeTransform = function () {
      if (!this.use3D()) throw new Error('WebGL 2 unavailable');
      this.tEase = on ? 0 : 1;
      this.v3.setupCamera(this, this.tEase);
    };
  }
  // 2D 下跳过三维分块、模型、动态装饰：这些由 bAlpha 控制，而地面仍照常绘制。
  if (CM.View3D && CM.View3D.prototype.frame) {
    var frame = CM.View3D.prototype.frame;
    CM.View3D.prototype.frame = function (R, queue, info) {
      if (on) info = Object.assign({}, info, { bAlpha: 0 });
      return frame.call(this, R, queue, info);
    };
  }

  // dock 上的切换按钮（手机进入横向 chip 条，电脑进入导航轨）
  function install() {
    var dock = document.querySelector('#dock');
    if (!dock || dock.querySelector('.cm-view2d-btn')) return;
    var h = CM.U.h;
    var b = h('button', { class: 'dockbtn cm-view2d-btn', type: 'button', 'data-tip': '切换 2D / 3D 地图', 'aria-label': '切换 2D / 3D 地图',
      onclick: function () { set(!on); } }, h('span', { class: 'cm-brush-lb' }, on ? '3D' : '2D'));
    dock.appendChild(b);
    window.addEventListener('cm:viewmode', function () { b.textContent = on ? '3D' : '2D'; b.setAttribute('data-tip', on ? '当前 2D 地图，点击切换回 3D' : '当前 3D 地图，点击切换为 2D'); });
  }
  window.addEventListener('metro-ready', function () { try { install(); apply(); } catch (e) {} }, { once: true });
  window.addEventListener('cm:devicechange', function () { try { install(); } catch (e) {} });

  CM.ViewMode = {
    is2D: function () { return on; },
    set: set,
    toggle: function () { set(!on); return on; },
  };
})(window.CM);
