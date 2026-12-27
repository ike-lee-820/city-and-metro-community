'use strict';
/* 社区修改版 · 金手指与刷子（外围增量，玩法规则与地图数据不变）
   配置按地图分开，写进存档（serialize 的 communityCheats 字段），也镜像到用户文件夹 / localStorage，
   所以新开局、读档、下次打开都仍然生效。
   客流量倍率作用在「日汇总」这一个数据出口：票款、站点客流、线路客流、任务客流、商业收入基数
   都由同一份日汇总派生，因此会一起变化；不触碰求解器迭代，结果可复现。
   满意度为可选锁定值；刷子改为「进入刷模式后点击地图任意位置，把当地的人口、岗位及由它们派生的
   通勤等出行需求翻倍」，每处最多 4x（两次封顶）、每张地图最多 60 次，避免数值失控。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.cheats';
  var BRUSH_CAP = 4;        // 单格累计倍率上限：1 → 2 → 4
  var BRUSH_HITS = 60;      // 每张地图最多点击次数
  var BRUSH_CELLS = 512;    // 存档里最多保留的刷点格数
  var CAR_CHOICES = [8, 12, 16, 32], KMH_CHOICES = [160, 200, 250, 300], SIZE_CHOICES = ['XL', 'XXL', 'MAX'];

  function clamp(v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  function normCells(o) {
    var out = {}, n = 0;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return out;
    for (var k in o) {
      var c = Number(k), m = Number(o[k]);
      if (!Number.isInteger(c) || c < 0 || c > 1e6 || !(m === 2 || m === 4)) continue;
      out[c] = m; if (++n >= BRUSH_CELLS) break;
    }
    return out;
  }
  function norm(c) {
    c = c && typeof c === 'object' ? c : {};
    return {
      flow: clamp(c.flow, 0.1, 10, 1),
      commerce: clamp(c.commerce, 0.1, 10, 1),
      sat: c.sat == null ? null : clamp(c.sat, 0, 100, null),
      unlocked: c.unlocked === true,
      maxCars: CAR_CHOICES.indexOf(+c.maxCars) >= 0 ? +c.maxCars : 8,
      maxKmh: KMH_CHOICES.indexOf(+c.maxKmh) >= 0 ? +c.maxKmh : 160,
      maxSize: SIZE_CHOICES.indexOf(c.maxSize) >= 0 ? c.maxSize : 'XL',
      brushCells: normCells(c.brushCells),
      brushHits: Math.round(clamp(c.brushHits, 0, BRUSH_HITS, 0)),
      // 兼容旧版全局倍率存档字段，读入后不再生效。
      brushKind: c.brushKind === 'demand' ? 'demand' : 'pop',
      brush: clamp(c.brush, 0, 100, 1),
    };
  }
  var all = {};
  function load() {
    var str = null;
    try { str = window.CMNativeStore && window.CMNativeStore.get ? window.CMNativeStore.get(KEY) : null; } catch (e) {}
    if (str == null) { try { str = localStorage.getItem(KEY); } catch (e) {} }
    try { var o = JSON.parse(str || 'null'); if (o && typeof o === 'object') for (var k in o) if (o[k] && typeof o[k] === 'object') all[k] = norm(o[k]); }
    catch (e) { /* 配置损坏时用默认值 */ }
  }
  function persist() {
    var str = JSON.stringify(all);
    try { if (window.CMNativeStore && window.CMNativeStore.put) window.CMNativeStore.put(KEY, str); } catch (e) {}
    try { localStorage.setItem(KEY, str); } catch (e) {}
  }
  load();

  function mapId() { return CM.mapId || (CM.game && CM.game.mapId) || 'gz'; }
  function applyOptions() { try { if (CM.CheatOptions) CM.CheatOptions.apply(); } catch (e) {} }
  function cfg(id) { id = id || mapId(); return all[id] || (all[id] = norm(null)); }
  function active() { return cfg(); }

  // ---------------- 数据出口：统一缩放日汇总 ----------------
  var VOL = ['trips', 'metro', 'car', 'timeSum', 'commTrips', 'commTime', 'fare', 'metroPkm', 'vkt', 'carPkm', 'congNum', 'congDen', 'crowdPkm', 'metroTime', 'carTime'];
  var SD_ARRAYS = ['inn', 'out', 'xfer', 'peak', 'routeBoard', 'gate', 'xp', 'plat', 'ratio', 'link', 'linkR'];
  var AT_ARRAYS = ['inn', 'innM', 'out', 'outM', 'purp', 'purpM', 'dest', 'destM', 'trips', 'metro'];
  function scaleKeys(o, keys, f) { if (!o || f === 1) return; for (var i = 0; i < keys.length; i++) if (typeof o[keys[i]] === 'number') o[keys[i]] *= f; }
  function scaleArrays(o, keys, f) {
    if (!o || f === 1) return;
    for (var i = 0; i < keys.length; i++) { var a = o[keys[i]]; if (!a || typeof a.length !== 'number') continue; for (var j = 0; j < a.length; j++) a[j] *= f; }
  }
  function flow() { return cfg().flow; }
  function commerce() { return cfg().commerce; }
  function sat() { return cfg().sat; }
  function cells() { return cfg().brushCells; }

  // 包装原版方法（在模块加载时执行一次，没有逐帧开销）
  var Model = CM.Model, City = CM.City, Econ = CM.Economy, Game = CM.Game, TOD = CM.TOD;
  if (Model) {
    var agg = Model.prototype.aggregate;
    Model.prototype.aggregate = function () { var d = agg.apply(this, arguments); scaleKeys(d, VOL, flow()); return d; };
    var sd = Model.prototype.stationDaily;
    Model.prototype.stationDaily = function () { var d = sd.apply(this, arguments); scaleArrays(d, SD_ARRAYS, flow()); return d; };
    var ad = Model.prototype.attractDaily;
    Model.prototype.attractDaily = function () { var d = ad.apply(this, arguments); scaleArrays(d, AT_ARRAYS, flow()); return d; };
    // 刷点：小区汇总前临时把当地格子的人口 / 岗位按累计倍率放大，汇总后立刻还原数组。
    // 出行总量由小区人口与出行率决定，因此通勤等需求会一并翻倍，且所有派生量天然一致；
    // 每次调用都从头重算，重复刷新不会叠乘，也不改城市数组、月度增长曲线与存档内容。
    var bz = Model.prototype.buildZones;
    Model.prototype.buildZones = function () {
      var city = this.city, cs = cells(), saved = [];
      if (!city) return bz.apply(this, arguments);
      for (var k in cs) {
        var c = +k, m = cs[k];
        if (c < 0 || c >= city.N || !(m > 1)) continue;
        saved.push([c, city.pop[c], city.jobs[c]]);
        city.pop[c] *= m; city.jobs[c] *= m;
      }
      try { return bz.apply(this, arguments); }
      finally { for (var i = 0; i < saved.length; i++) { city.pop[saved[i][0]] = saved[i][1]; city.jobs[saved[i][0]] = saved[i][2]; } }
    };
  }
  if (TOD && TOD.daily) {
    var tod = TOD.daily;
    TOD.daily = function () {
      var v = tod.apply(this, arguments), f = commerce();
      if (f === 1) return v;
      v.rev *= f;
      if (v.revBy) for (var k in v.revBy) v.revBy[k] *= f;
      return v;
    };
  }
  if (Econ && Econ.prototype.updateSatisfaction) {
    var us = Econ.prototype.updateSatisfaction;
    Econ.prototype.updateSatisfaction = function () {
      var r = us.apply(this, arguments), v = sat();
      if (v != null) { this.sat = v; this.satFactors = { base: v, factors: [], target: v, basis: 'community', protected: false }; }
      return r;
    };
  }
  // 人口显示与出行需求只按刷点补增量，不改城市用地与人口分布数组，避免与月度增长曲线互相拉扯。
  var growSuspend = false;
  if (City) {
    var totals = City.prototype.totals;
    City.prototype.totals = function () {
      var t = totals.call(this);
      if (growSuspend) return t;
      var cs = cells(), N = this.N, dp = 0, dj = 0;
      for (var k in cs) { var c = +k, m = cs[k] - 1; if (c < 0 || c >= N || m <= 0) continue; dp += this.pop[c] * m; dj += this.jobs[c] * m; }
      if (dp || dj) { t.pop += dp; t.jobs += dj; }
      return t;
    };
    if (City.prototype.growMonth) {
      var gm = City.prototype.growMonth;
      City.prototype.growMonth = function () {
        growSuspend = true;
        try { return gm.apply(this, arguments); } finally { growSuspend = false; }
      };
    }
  }
  if (Game) {
    var ser = Game.prototype.serialize;
    Game.prototype.serialize = function () {
      var s = ser.apply(this, arguments);
      try { s.communityCheats = norm(cfg(this.mapId || 'gz')); } catch (e) {}
      return s;
    };
    var restore = Game.restoreGen;
    Game.restoreGen = function* (s, sync) {
      var g = yield* restore(s, sync);
      try {
        if (s && s.communityCheats) { all[g.mapId || 'gz'] = norm(s.communityCheats); persist(); }
        applyOptions();
        var v = sat(); if (v != null && g.econ) g.econ.sat = v;
        // 读档后按刷点重建正式交通模型（正常帧循环会接手，暂停时也不会堵住序列化）。
        if (Object.keys(cells()).length) g._settlementTrafficNeedsRebuild = true;
      } catch (e) {}
      return g;
    };
  }

  // ---------------- 立即生效（不重算求解器，只按差值缩放现有汇总） ----------------
  function applyLiveRatio(f) {
    if (f === 1) return;
    var g = CM.game; if (!g || !g.model) return;
    var m = g.model;
    for (var k of ['daily', 'dailyWk', 'dailyWe']) scaleKeys(m[k], VOL, f);
    for (var j of ['stDaily', 'stDailyWk', 'stDailyWe']) scaleArrays(m[j], SD_ARRAYS, f);
    if (m.attract) scaleArrays(m.attract, AT_ARRAYS, f);
    try { if (CM.ui) { CM.ui.updateTop(); CM.ui.renderDock(); CM.ui.rerenderPage(); if (CM.Stats && CM.Stats.isOpen()) CM.Stats.redraw(); } } catch (e) {}
  }
  function rebuildTraffic() {
    var g = CM.game;
    if (!g || g.jumping || g.draft || g.settlementError) return;
    try {
      // 交给原版自身的重建调度：运行中立即排队；暂停时只标记，恢复速度后帧循环自动重建，
      // 不在暂停状态塞进可能等待工作线程唤醒的 pending 而死锁或堵住存档序列化。
      g._settlementTrafficNeedsRebuild = true;
      if (g.speed > 0 && !g.pending && g.ensureSettlementTraffic) g.pending = g.ensureSettlementTraffic();
    } catch (e) { console.warn('需求重建失败', e); }
  }
  var saveTimer = 0;
  function refreshUI() {
    try { if (CM.ui) { CM.ui.updateTop(); CM.ui.rerenderPage(); if (CM.Stats && CM.Stats.isOpen()) CM.Stats.redraw(); } } catch (e) {}
  }
  function saveSoon() {
    persist();
    try { if (CM.ui && CM.ui.markUnsaved) CM.ui.markUnsaved(); } catch (e) {}
    try {
      var g = CM.game;
      if (g && g.pending) {
        if (!saveTimer) saveTimer = setTimeout(function () { saveTimer = 0; saveSoon(); }, 500);
        return;
      }
      if (CM.ui && CM.ui.doAutosave) CM.ui.doAutosave();
    } catch (e) {}
  }
  function toast(text, kind) { try { if (CM.ui && CM.ui.toast) CM.ui.toast(text, kind || 'info'); } catch (e) {} }
  function set(field, value, opts) {
    opts = opts || {};
    var c = cfg(), old = c.flow;
    if (field === 'flow') c.flow = clamp(value, 0.1, 10, 1);
    else if (field === 'commerce') c.commerce = clamp(value, 0.1, 10, 1);
    else if (field === 'sat') c.sat = value == null ? null : clamp(value, 0, 100, null);
    else if (field === 'unlocked') c.unlocked = !!value;
    else if (field === 'maxCars') c.maxCars = CAR_CHOICES.indexOf(+value) >= 0 ? +value : 8;
    else if (field === 'maxKmh') c.maxKmh = KMH_CHOICES.indexOf(+value) >= 0 ? +value : 160;
    else if (field === 'maxSize') c.maxSize = SIZE_CHOICES.indexOf(value) >= 0 ? value : 'XL';
    persist();
    if (field === 'maxCars' || field === 'maxKmh' || field === 'maxSize') applyOptions();
    if (field === 'flow') applyLiveRatio(c.flow / old);
    if (field === 'sat' && c.sat != null && CM.game && CM.game.econ) {
      CM.game.econ.sat = c.sat;
      CM.game.econ.satFactors = { base: c.sat, factors: [], target: c.sat, basis: 'community', protected: false };
      try { if (CM.ui) CM.ui.updateTop(); } catch (e) {}
    }
    if (!opts.silent) saveSoon();
    try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: field, map: mapId() } })); } catch (e) {}
  }

  // ---------------- 刷模式：点击地图任意位置，把当地目标翻倍 ----------------
  var brushMode = false;
  function brushAt(sx, sy) {
    var g = CM.game, R = CM.R;
    if (!g || !g.city || !R || !R.unproject) return { ok: false };
    var w;
    try { w = R.unproject(sx, sy, 0); } catch (e) { return { ok: false }; }
    if (!w || !isFinite(w.x) || !isFinite(w.y)) return { ok: false };
    var city = g.city, c0 = city.cellAt(w.x, w.y);
    if (c0 < 0) return { ok: false, reason: 'outside' };
    var c = cfg();
    if (c.brushHits >= BRUSH_HITS) return { ok: false, reason: 'limit' };
    var cs = c.brushCells, nCells = Object.keys(cs).length;
    var x0 = c0 % city.W, y0 = (c0 / city.W) | 0, changed = 0;
    for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
      var x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= city.W || y >= city.H) continue;
      var k = y * city.W + x;
      if (!(city.pop[k] > 0 || city.jobs[k] > 0)) continue;   // 水域、空地不产生目标
      var old = cs[k] || 1;
      if (old >= BRUSH_CAP || (!(k in cs) && nCells >= BRUSH_CELLS)) continue;
      if (!(k in cs)) nCells++;
      cs[k] = Math.min(BRUSH_CAP, old * 2);
      changed++;
      try { city.dirty.add(k); } catch (e) {}
    }
    if (!changed) return { ok: false, reason: 'empty' };
    c.brushHits++;
    persist();
    rebuildTraffic();
    refreshUI();
    saveSoon();
    syncBrush();
    try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: 'brushCells', map: mapId() } })); } catch (e) {}
    return { ok: true, cell: c0, changed: changed, cap: BRUSH_CAP, hits: c.brushHits };
  }
  function clearBrush() {
    var c = cfg();
    c.brushCells = {}; c.brushHits = 0;
    persist(); rebuildTraffic(); refreshUI(); saveSoon(); syncBrush();
    try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: 'brushCells', map: mapId() } })); } catch (e) {}
  }
  function enterBrush() { brushMode = true; syncBrush(); }
  function exitBrush() { brushMode = false; syncBrush(); }
  function toggleBrush() { brushMode ? exitBrush() : enterBrush(); return brushMode; }

  // 刷模式下在捕获阶段拦截地图点击：不触发原版工具、选中与平移。
  document.addEventListener('pointerdown', function (e) {
    if (!brushMode || !CM.R || !CM.R.cv || e.target !== CM.R.cv) return;
    if (e.button != null && e.button !== 0) return;
    try { e.preventDefault(); e.stopPropagation(); } catch (err) {}
    var r = brushAt(e.clientX, e.clientY);
    if (!r.ok) {
      if (r.reason === 'limit') toast('本图刷点已达上限（' + BRUSH_HITS + ' 次）', 'warn');
      else if (r.reason === 'empty') toast('此处没有可刷的人口或岗位', 'info');
      else if (r.reason === 'outside') toast('请点击地图范围内', 'info');
      return;
    }
    toast('当地目标翻倍（单处最高 ' + BRUSH_CAP + 'x）· 已刷 ' + r.hits + '/' + BRUSH_HITS, 'good');
  }, true);

  // ---------------- 地铁芯里的金手指界面 ----------------
  // setContent 由 openOpsApp 提供；本函数只生成 MD3 风格的控件，不改动地铁芯其它页面。
  function renderCheats(setContent, h, ui, g) {
    var c = cfg(), map = g.mapId || 'gz';
    var title = function (s) { return h('h4', { class: 'cm-cheat-h' }, s); };
    var note = function (s) { return h('p', { class: 'cm-cheat-note' }, s); };
    var num = function (v, d) { return (Math.round(v * (d || 100)) / (d || 100)).toString(); };
    var rows = [h('section', { class: 'mc-card mc-pad cm-cheat' },
      h('h3', null, '金手指'),
      note('地图：' + map + ' · 每张地图独立保存，随存档与用户文件夹配置一同保留。'))];

    function slider(label, min, max, step, val, onInput, onDone, hint) {
      var unit = label === '满意度' ? '' : 'x';
      var out = h('span', { class: 'cm-cheat-val' }, num(val) + unit);
      var s = h('input', { type: 'range', class: 'cm-cheat-range', min: String(min), max: String(max), step: String(step), value: String(val), 'aria-label': label });
      s.addEventListener('input', function () { out.textContent = num(+s.value) + unit; onInput(+s.value); });
      s.addEventListener('change', function () { onDone(+s.value); });
      return h('div', { class: 'cm-cheat-row' }, h('span', { class: 'cm-cheat-k' }, label), s, out, hint ? note(hint) : null);
    }
    function seg(label, items, get, setFn) {
      var box = h('div', { class: 'cm-cheat-seg' });
      items.forEach(function (it) {
        var b = h('button', { class: get() === it[0] ? 'on' : '', type: 'button' }, it[1]);
        b.addEventListener('click', function () { setFn(it[0]); box.querySelectorAll('button').forEach(function (x, i) { x.classList.toggle('on', items[i][0] === it[0]); }); });
        box.appendChild(b);
      });
      return h('div', { class: 'cm-cheat-row' }, h('span', { class: 'cm-cheat-k' }, label), box);
    }

    rows.push(h('section', { class: 'mc-card mc-pad cm-cheat' },
      title('客流量'),
      slider('客流量倍率', 0.1, 10, 0.1, c.flow, function (v) { set('flow', v, { silent: true }); }, function () { saveSoon(); },
        '月票款、站点人流量、线路客流与任务客流等由同一份日汇总派生，会跟随变化。'),
      title('商业收入'),
      slider('商业收入倍率', 0.1, 10, 0.1, c.commerce, function (v) { set('commerce', v, { silent: true }); }, function () { saveSoon(); }),
      title('满意度'),
      seg('满意度锁定', [['off', '不锁定'], ['on', '锁定']], function () { return c.sat == null ? 'off' : 'on'; }, function (v) {
        set('sat', v === 'on' ? Math.round(c.sat == null ? 55 : c.sat) : null);
        if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh();
      }),
      c.sat == null ? null : slider('满意度', 0, 100, 1, c.sat, function (v) { set('sat', v, { silent: true }); }, function () { saveSoon(); }),
      note('满意度范围 0–100；锁定后每月结算保持设定值。'),
      title('扩展选项'),
      seg('最大编组', CAR_CHOICES.map(function (v) { return [v, v + ' 节']; }), function () { return c.maxCars; }, function (v) { set('maxCars', v); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh(); }),
      seg('最快时速', KMH_CHOICES.map(function (v) { return [v, v + ' km/h']; }), function () { return c.maxKmh; }, function (v) { set('maxKmh', v); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh(); }),
      seg('站点大小', [['XL', '超大'], ['XXL', '特大'], ['MAX', '极大']], function () { return c.maxSize; }, function (v) { set('maxSize', v); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh(); }),
      note('特大站厅进出站与换乘能力为超大的 3 倍、极大为 100 倍；新增编组、时速与站厅档位在建设工具、车站/线路管理与购车界面同时显示，只对本存档生效。'),
      title('刷'),
      note('在 dock 栏点「刷」进入刷模式，再点地图任意位置，把当地人口、岗位与通勤需求翻倍；单处最高 ' + BRUSH_CAP + 'x，本图最多 ' + BRUSH_HITS + ' 次，效果随存档保留。'),
      h('div', { class: 'cm-cheat-actions' },
        h('button', { class: 'btn sm', type: 'button', onclick: function () {
          set('flow', 1); set('commerce', 1); set('sat', null);
          set('maxCars', 8); set('maxKmh', 160); set('maxSize', 'XL');
          if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh();
        } }, '恢复默认'),
        h('button', { class: 'btn sm', type: 'button', onclick: function () { clearBrush(); toast('已清除本图刷点'); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh(); } }, '清除本图刷点'))));
    if (CM.CheatModels) rows.push(CM.CheatModels.section(h, g));
    setContent(rows.filter(Boolean));
    if (CM.I18n) CM.I18n.localize(rows[0].parentElement || rows[0]);
  }

  // ---------------- dock 栏「刷」：模式开关 + 轻量提示卡 ----------------
  var brushPanel = null;
  function syncBrush() {
    var b = document.querySelector('.cm-brush-btn'), p = brushPanel;
    if (b) {
      b.classList.toggle('on', brushMode);
      b.setAttribute('data-tip', brushMode ? '刷模式已开启：点击地图任意位置使当地目标翻倍' : '刷：点击地图任意位置使当地目标翻倍');
      b.setAttribute('aria-label', brushMode ? '退出刷模式' : '进入刷模式');
    }
    if (!p) return;
    p.hidden = !brushMode;
    var c = cfg(), st = p.querySelector('.cm-brush-stat');
    if (st) st.textContent = '已刷 ' + c.brushHits + '/' + BRUSH_HITS + ' 次 · 覆盖 ' + Object.keys(c.brushCells).length + ' 格 · 单处最高 ' + BRUSH_CAP + 'x';
    try { if (CM.R && CM.R.cv) CM.R.cv.style.cursor = brushMode ? 'crosshair' : ''; } catch (e) {}
  }
  function makeBrushPanel() {
    if (brushPanel) return brushPanel;
    var app = document.getElementById('app'); if (!app) return null;
    var h = CM.U.h;
    var head = h('div', { class: 'cm-brush-head' }, h('strong', null, '刷模式'),
      h('button', { class: 'cm-brush-close', type: 'button', 'aria-label': '退出刷模式', onclick: function () { exitBrush(); } }, h('span', { 'aria-hidden': 'true' }, '×')));
    var stat = h('div', { class: 'cm-brush-stat cm-cheat-note' });
    var note = h('p', { class: 'cm-cheat-note' }, '点击地图任意位置：当地人口、岗位与由它们派生的通勤等出行需求翻倍。每处最多点两次（' + BRUSH_CAP + 'x 封顶），每张地图最多 ' + BRUSH_HITS + ' 次，避免数值过高；效果按地图独立写入存档。');
    var clear = h('button', { class: 'btn sm', type: 'button' }, '清除本图刷点');
    clear.addEventListener('click', function () { clearBrush(); toast('已清除本图刷点'); });
    var exit = h('button', { class: 'btn sm primary', type: 'button' }, '退出刷模式');
    exit.addEventListener('click', function () { exitBrush(); });
    brushPanel = h('div', { id: 'cmBrushPanel', class: 'cm-brush-card' });
    brushPanel.hidden = true;
    brushPanel.append(head, stat, h('div', { class: 'cm-cheat-actions' }, clear, exit), note);
    app.appendChild(brushPanel);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && brushMode) exitBrush(); });
    window.addEventListener('cm:cheats', function () { if (!brushPanel.hidden || brushMode) syncBrush(); });
    return brushPanel;
  }
  function installDockButton() {
    var dock = document.querySelector('#dock'); if (!dock || dock.querySelector('.cm-brush-btn')) return;
    var h = CM.U.h;
    var b = h('button', { class: 'dockbtn cm-brush-btn', type: 'button', 'data-tip': '刷：点击地图任意位置使当地目标翻倍', 'aria-label': '进入刷模式', onclick: function () { makeBrushPanel(); toggleBrush(); } },
      h('span', { class: 'cm-brush-lb' }, '刷'));
    dock.appendChild(b);
    makeBrushPanel();
    syncBrush();
  }

  window.addEventListener('metro-ready', function () { try { installDockButton(); } catch (e) {} }, { once: true });
  window.addEventListener('cm:devicechange', function () { try { installDockButton(); } catch (e) {} });

  CM.Cheats = {
    config: active,
    all: function () { return all; },
    mapId: mapId,
    flow: flow, commerce: commerce, sat: sat,
    set: set,
    unlocked: function (id) { return !!cfg(id).unlocked; },
    unlock: function (id) { set('unlocked', true, { silent: true }); try { window.dispatchEvent(new CustomEvent('cm:cheatunlock', { detail: { map: id || mapId() } })); } catch (e) {} },
    render: renderCheats,
    exportForSave: function () { return norm(cfg()); },
    importFromSave: function (id, data) { if (data) { all[id] = norm(data); persist(); } },
    applyLiveRatio: applyLiveRatio,
    rebuildTraffic: rebuildTraffic,
    brushPanel: function () { return brushPanel; },
    // 刷模式接口
    brushMode: function () { return brushMode; },
    enterBrush: enterBrush, exitBrush: exitBrush, toggleBrush: toggleBrush,
    brushAt: brushAt, clearBrush: clearBrush,
    brushCells: function () { return cells(); },
    brushHits: function () { return cfg().brushHits; },
    cap: BRUSH_CAP, hitsCap: BRUSH_HITS,
    carChoices: CAR_CHOICES, kmhChoices: KMH_CHOICES, sizeChoices: SIZE_CHOICES,
    applyOptions: applyOptions,
  };
})(window.CM);
