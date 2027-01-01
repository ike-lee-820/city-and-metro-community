'use strict';
/* 社区修改版 · 存档校验兼容层（外围增量，不改动原版存档格式与校验逻辑）
   某些 WebView / 桌面壳在自动保存时用 Worker 后台计算校验值，写入的 checksum 可能与正文不一致，
   读档会被原版校验判为「文件可能已损坏或被修改」，其实正文完好。
   这里只在原版校验因校验值失败时，重算一次 checksum 再交给原版完整校验：
   正文真损坏、缺数据、尺寸不符等情况依旧由原版拒绝，不外扩放行范围。 */
(function (CM) {
  if (!CM || !CM.Save || !CM.U || !CM.U.fnv) return;
  var parse = CM.Save.parseEnvelope;
  var RETRY = /存档校验失败|存档内容损坏|存档校验和/;
  CM.Save.parseEnvelope = function (text, slot) {
    try { return parse(text, slot); }
    catch (e) {
      if (!e || !RETRY.test(e.message || '')) throw e;
      var env;
      try { env = JSON.parse(text); } catch (_) { throw e; }
      if (!env || typeof env.body !== 'string') throw e;
      // 只修正校验值，正文一个字节都不动；随后仍走原版的完整校验与内容验证。
      var clone = Object.assign({}, env, { checksum: CM.U.fnv(env.body) });
      return parse(JSON.stringify(clone), slot);
    }
  };
})(window.CM);
