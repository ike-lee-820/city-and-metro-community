'use strict';
/* 社区改版 · 云存档客户端（Cloudflare Worker + D1）
   - 同步码由本地随机生成，Worker 只保存其 SHA-256，不需要账号、邮箱或第三方登录；
   - 上传的是原版存档信封原文，下载后走原版 CM.Save.importText 校验并另存为本地手动存档；
   - 任何网络失败都只影响云同步，本地存档与游戏照常可用。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.cloud', MAP_KEY = 'cm1.community.cloudmap';
  // 服务域名强制绑定，不能更换；客户端只保存同步码与自动同步开关。
  var ENDPOINT = 'https://metro.iobit.de5.net';
  var cfg = { code: '', auto: true };
  var runtime = { lastSync: 0, lastError: '', busy: false, pending: 0 };
  try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) for (var k in cfg) if (s[k] !== undefined) cfg[k] = s[k]; } catch (e) {}
  try { var m = JSON.parse(localStorage.getItem(MAP_KEY) || 'null'); } catch (e) { m = null; }
  var mapping = m && typeof m === 'object' ? m : {};
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
  function persistMap() { try { localStorage.setItem(MAP_KEY, JSON.stringify(mapping)); } catch (e) {} }

  function base64url(bytes) {
    var s = ''; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function newCode() {
    var b = new Uint8Array(32);
    (window.crypto || window.msCrypto).getRandomValues(b);
    return base64url(b);
  }
  function configured() { return !!cfg.code; }
  async function request(path, opts) {
    if (!configured()) throw new Error('请先生成或填写同步码');
    opts = opts || {};
    var headers = { Authorization: 'Bearer ' + cfg.code };
    if (opts.body) headers['Content-Type'] = 'application/json';
    if (opts.version) headers['If-Match'] = String(opts.version);
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, 20000) : 0;
    try {
      var res = await fetch(ENDPOINT + path, {
        method: opts.method || 'GET', headers: headers, body: opts.body,
        signal: ctl ? ctl.signal : undefined, cache: 'no-store'
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      return data;
    } catch (e) {
      var raw = String(e && e.message || e), msg = raw;
      if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
        // 浏览器在「无 CORS 头的错误响应 / DNS / TLS / 防火墙拦截」时统一抛 TypeError，
        // 看不出 HTTP 状态；给玩家一条可直接照做的排查提示。
        msg = '云存档服务不可达或被跨域策略拦截：请确认 Worker 已部署、自定义域已生效、无 Cloudflare Access/防火墙拦截，并在浏览器打开 ' + ENDPOINT + '/api/health 验证（应返回 {"ok":true}）';
      } else if (/abort|timeout/i.test(raw)) {
        msg = '云存档服务连接超时（20 秒），请检查网络或稍后重试';
      }
      runtime.lastError = msg;
      throw new Error(msg);
    } finally { if (timer) clearTimeout(timer); }
  }
  function slotMeta(info, text) {
    return {
      name: String(info && info.name || ''), gameId: String(info && info.gameId || ''),
      map: String(info && info.map || 'gz'), mode: String(info && info.mode || ''),
      savedAt: Number(info && info.savedAt) || Date.now(), size: text.length
    };
  }
  function localSlots() {
    var out = [];
    try { for (var g of CM.Save.list()) for (var s of g.slots) out.push(s); } catch (e) {}
    return out;
  }
  function emit() {
    try { window.dispatchEvent(new CustomEvent('cm:cloudstatus', { detail: status() })); } catch (e) {}
    if (CM.CommunityPanel && CM.CommunityPanel.refreshCloud) CM.CommunityPanel.refreshCloud();
  }
  function status() {
    return {
      configured: configured(), endpoint: ENDPOINT, code: cfg.code, auto: cfg.auto,
      lastSync: runtime.lastSync, lastError: runtime.lastError, busy: runtime.busy,
      mapped: Object.keys(mapping).length
    };
  }
  var Cloud = CM.CloudSave = {
    endpoint: ENDPOINT,
    status: status,
    config: function () { return { endpoint: ENDPOINT, code: cfg.code, auto: cfg.auto }; },
    setConfig: function (next) {
      if (!next || typeof next !== 'object') return status();
      // endpoint 为强制绑定项，不接受任何覆盖。
      if (next.code !== undefined) cfg.code = String(next.code || '').trim();
      if (next.auto !== undefined) cfg.auto = !!next.auto;
      runtime.lastError = ''; persist(); emit(); return status();
    },
    generateCode: function () { cfg.code = newCode(); persist(); emit(); return cfg.code; },
    clearCode: function () { cfg.code = ''; mapping = {}; persist(); persistMap(); emit(); },
    health: function () {
      return request('/api/health').then(function (r) {
        // 域名若绑到 Cloudflare 默认模板 Worker，会返回 "Hello World" 文本；
        // 此时 res.ok=true 但云存档服务其实没部署，不能报「连接正常」。
        if (!r || r.ok !== true || r.service !== 'city-and-metro-cloud-save') {
          throw new Error('该域名当前响应的不是云存档 Worker（可能是默认 Hello World 模板或错误页）。请把仓库 cloudflare/worker 的代码部署到绑定 metro.iobit.de5.net 的 Worker，确认 D1 binding 为 DB 后再测试。');
        }
        return r;
      });
    },
    list: function () { return request('/api/saves').then(function (r) { return r.saves || []; }); },
    upload: async function (slotId) {
      var info = CM.Save.slotInfo(slotId);
      if (!info) throw new Error('本地找不到该存档');
      var text = await CM.Save.readText(slotId);
      var r = await request('/api/saves/' + encodeURIComponent(slotId), {
        method: 'PUT', body: JSON.stringify({ meta: slotMeta(info, text), text: text })
      });
      mapping[slotId] = { local: slotId, version: r.version, savedAt: info.savedAt };
      persistMap(); runtime.lastSync = Date.now(); runtime.lastError = ''; emit();
      return r;
    },
    download: async function (slotId) {
      var r = await request('/api/saves/' + encodeURIComponent(slotId));
      var imported = await CM.Save.importText(r.text);
      mapping[slotId] = { local: imported && imported.slotId, version: r.version, savedAt: r.updatedAt };
      persistMap(); runtime.lastSync = Date.now(); runtime.lastError = ''; emit();
      return imported;
    },
    remove: function (slotId) {
      return request('/api/saves/' + encodeURIComponent(slotId), { method: 'DELETE' }).then(function (r) {
        delete mapping[slotId]; persistMap(); emit(); return r;
      });
    },
    sync: async function () {
      if (!configured()) throw new Error('请先生成或填写同步码');
      if (runtime.busy) return { skipped: true };
      runtime.busy = true; runtime.lastError = ''; emit();
      var result = { uploaded: 0, downloaded: 0, conflicts: 0, errors: [] };
      try {
        var remote = await Cloud.list();
        var byId = {}; for (var r of remote) byId[r.slotId] = r;
        // 云端较新或本地缺失：下载为新的本地手动存档（不覆盖、不删本地进度）
        for (var r2 of remote) {
          var known = mapping[r2.slotId];
          var local = known && known.local ? CM.Save.slotInfo(known.local) : null;
          if (!local) {
            try { await Cloud.download(r2.slotId); result.downloaded++; }
            catch (e) { result.errors.push(String(e && e.message || e)); }
          } else if (Number(r2.savedAt) > Number(local.savedAt || 0) + 1500) {
            result.conflicts++;
          }
        }
        // 本地较新或云端缺失：上传
        for (var s of localSlots()) {
          var hit = byId[s.slotId];
          if (!hit || Number(hit.savedAt) < Number(s.savedAt || 0) - 1500) {
            try { await Cloud.upload(s.slotId); result.uploaded++; }
            catch (e) { result.errors.push(String(e && e.message || e)); }
          }
        }
        runtime.lastSync = Date.now();
        if (result.errors.length) runtime.lastError = result.errors[0];
      } catch (e) {
        runtime.lastError = String(e && e.message || e);
        throw e;
      } finally { runtime.busy = false; emit(); }
      return result;
    }
  };

  // 自动同步：本地保存成功后节流上传最新槽位；失败静默降级，不影响离线游玩。
  var autoTimer = 0;
  function scheduleAuto() {
    if (!cfg.auto || !configured()) return;
    clearTimeout(autoTimer);
    autoTimer = setTimeout(function () {
      var latest = null;
      try { latest = CM.Save.latest(); } catch (e) {}
      if (latest) Cloud.upload(latest.slotId).catch(function () {});
    }, 12000);
  }
  var baseSave = CM.Save.save;
  CM.Save.save = function () {
    var p = baseSave.apply(this, arguments);
    if (p && typeof p.then === 'function') p.then(function (r) { if (r && r.ok) scheduleAuto(); }, function () {});
    return p;
  };
  window.addEventListener('online', function () { if (cfg.auto && configured()) scheduleAuto(); });
})(window.CM);
