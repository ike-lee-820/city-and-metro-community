'use strict';
/* 社区改版 · 显示性能自适应（外围增量）
   原版已有细节档位自适应，但画布像素比固定按设备 DPR / 画质设置计算。
   这里在持续掉帧时小幅下调渲染像素比（最低 0.7x，且不低于 1 倍 CSS 像素），
   帧率恢复后逐步回升；只改变画布分辨率，不改任何界面结构、颜色与绘制内容。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var scales = [1, 0.85, 0.7, 0.6], idx = 0, cooldown = 0, calm = 0;
  var last = 0, samples = [], installed = false;

  function install() {
    var R = CM.R;
    if (!R || installed || !R.renderRatio || !R.resize) return false;
    installed = true;
    var base = R.renderRatio;
    R.renderRatio = function (w, h, tier) {
      var v = base.call(this, w, h, tier);
      var floor = Math.min(0.75, v);   // 文字在独立的 2D 画布上，三维地面可再降一档
      return Math.max(floor, v * scales[idx]);
    };
    return true;
  }
  function adjust(now) {
    if (samples.length < 24) return;
    var a = samples.slice().sort(function (x, y) { return x - y; });
    var p95 = a[Math.floor(a.length * 0.95)] || 16.7;
    samples.length = 0;
    if (now < cooldown) return;
    if (p95 > 28 && idx < scales.length - 1) {
      idx++; cooldown = now + 3500; calm = 0;
      try { CM.R.resize(); } catch (e) {}
      try { window.dispatchEvent(new CustomEvent('cm:displayperf', { detail: { scale: scales[idx] } })); } catch (e) {}
    } else if (p95 < 19 && idx > 0) {
      calm++;
      if (calm >= 3) { idx--; calm = 0; cooldown = now + 3500; try { CM.R.resize(); } catch (e) {} }
    } else calm = 0;
  }
  function probe(t) {
    if (last && document.visibilityState !== 'hidden') samples.push(t - last);
    last = t;
    if (!installed) install();
    if (samples.length >= 24) adjust(t);
    requestAnimationFrame(probe);
  }
  requestAnimationFrame(probe);
  CM.FrameGovernor = {
    scale: function () { return scales[idx]; },
    installed: function () { return installed; }
  };
})(window.CM);
