'use strict';
/* 社区修改版 · 金手指与刷子（外围增量，玩法规则与地图数据不变）
   配置按地图分开，写进存档（serialize 的 communityCheats 字段），也镜像到用户文件夹 / localStorage，
   所以新开局、读档、下次打开都仍然生效。
   客流量倍率作用在「日汇总」这一个数据出口：票款、站点客流、线路客流、任务客流、商业收入基数
   都由同一份日汇总派生，因此会一起变化；不触碰求解器迭代，结果可复现。
   满意度为可选锁定值；刷子作用于出行率（通勤等需求）与人口显示，改动后重建正式交通模型。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.cheats';
  var DEF = { flow: 1, commerce: 1, sat: null, brushKind: 'pop', brush: 1, unlocked: false };

  function clamp(v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
  function norm(c) {
    c = c && typeof c === 'object' ? c : {};
    return {
      flow: clamp(c.flow, 0.1, 10, 1),
      commerce: clamp(c.commerce, 0.1, 10, 1),
      sat: c.sat == null ? null : clamp(c.sat, 0, 100, null),
      brushKind: c.brushKind === 'demand' ? 'demand' : 'pop',
      brush: clamp(c.brush, 0, 100, 1),
      unlocked: c.unlocked === true,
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

  function mapId() { return (CM.game && CM.game.mapId) || CM.mapId || 'gz'; }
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
  function brush() { var c = cfg(); return c.brushKind === 'pop' || c.brushKind === 'demand' ? c.brush : 1; }

  // 包装原版方法（在模块加载时执行一次，没有逐帧开销）
  var Model = CM.Model, City = CM.City, Econ = CM.Economy, Game = CM.Game, TOD = CM.TOD;
  if (Model) {
    var agg = Model.prototype.aggregate;
    Model.prototype.aggregate = function () { var d = agg.apply(this, arguments); scaleKeys(d, VOL, flow()); return d; };
    var sd = Model.prototype.stationDaily;
    Model.prototype.stationDaily = function () { var d = sd.apply(this, arguments); scaleArrays(d, SD_ARRAYS, flow()); return d; };
    var ad = Model.prototype.attractDaily;
    Model.prototype.attractDaily = function () { var d = ad.apply(this, arguments); scaleArrays(d, AT_ARRAYS, flow()); return d; };
    var tr = Model.prototype.tripRates;
    Model.prototype.tripRates = function () { var r = tr.apply(this, arguments), f = brush(); if (f === 1) return r;
      for (var i = 0; i < r.length; i++) r[i] *= f; return r; };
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
  // 人口刷：只放大「人口显示与出行需求」，不改城市用地与人口分布数组，避免与月度增长曲线互相拉扯。
  var growSuspend = false;
  if (City) {
    var totals = City.prototype.totals;
    City.prototype.totals = function () {
      var t = totals.call(this), c = cfg();
      if (!growSuspend && c.brushKind === 'pop' && c.brush !== 1) { t.pop *= c.brush; t.jobs *= c.brush; }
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
        var v = sat(); if (v != null && g.econ) g.econ.sat = v;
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
      // 交给原版自身的重建调度：运行中立即排队，暂停时只标记，开始游戏后自动重建，
      // 不会在暂停状态塞进一个没人推进的 pending 而堵住存档序列化。
      g._settlementTrafficNeedsRebuild = true;
      if (g.speed > 0 && !g.pending && g.ensureSettlementTraffic) g.pending = g.ensureSettlementTraffic();
    } catch (e) { console.warn('需求重建失败', e); }
  }
  function saveSoon() {
    persist();
    try { if (CM.ui) { CM.ui.markUnsaved(); CM.ui.doAutosave(); } } catch (e) {}
  }
  function set(field, value, opts) {
    opts = opts || {};
    var c = cfg(), old = c.flow;
    if (field === 'flow') c.flow = clamp(value, 0.1, 10, 1);
    else if (field === 'commerce') c.commerce = clamp(value, 0.1, 10, 1);
    else if (field === 'sat') c.sat = value == null ? null : clamp(value, 0, 100, null);
    else if (field === 'brush') c.brush = clamp(value, 0, 100, 1);
    else if (field === 'brushKind') c.brushKind = value === 'demand' ? 'demand' : 'pop';
    else if (field === 'unlocked') c.unlocked = !!value;
    persist();
    if (field === 'flow') applyLiveRatio(c.flow / old);
    if (field === 'sat' && c.sat != null && CM.game && CM.game.econ) {
      CM.game.econ.sat = c.sat;
      CM.game.econ.satFactors = { base: c.sat, factors: [], target: c.sat, basis: 'community', protected: false };
      try { if (CM.ui) CM.ui.updateTop(); } catch (e) {}
    }
    if (!opts.silent && (field === 'brush' || field === 'brushKind')) rebuildTraffic();
    if (!opts.silent) saveSoon();
    try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: field, map: mapId() } })); } catch (e) {}
  }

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
      h('div', { class: 'cm-cheat-actions' },
        h('button', { class: 'btn sm', type: 'button', onclick: function () {
          set('flow', 1); set('commerce', 1); set('sat', null); set('brush', 1);
          if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh();
        } }, '恢复默认'))));
    if (CM.CheatModels) rows.push(CM.CheatModels.section(h, g));
    setContent(rows.filter(Boolean));
    if (CM.I18n) CM.I18n.localize(rows[0].parentElement || rows[0]);
  }

  // ---------------- dock 栏「刷」 ----------------
  var brushPanel = null;
  function closeBrush() { if (brushPanel) brushPanel.hidden = true; }
  function makeBrushPanel() {
    if (brushPanel) return brushPanel;
    var app = document.getElementById('app'); if (!app) return null;
    var h = CM.U.h;
    var head = h('div', { class: 'cm-brush-head' }, h('strong', null, '刷 · 人口与通勤需求'),
      h('button', { class: 'cm-brush-close', type: 'button', 'aria-label': '关闭', onclick: closeBrush }, h('span', { 'aria-hidden': 'true' }, '×')));
    var kind = h('div', { class: 'cm-brush-seg' });
    var kinds = [['pop', '人口刷'], ['demand', '需求刷']];
    kinds.forEach(function (it) {
      var b = h('button', { type: 'button' }, it[1]);
      b.addEventListener('click', function () { set('brushKind', it[0]); sync(); });
      kind.appendChild(b);
    });
    var val = h('b', { class: 'cm-brush-val' });
    var range = h('input', { type: 'range', class: 'cm-cheat-range', min: '0', max: '100', step: '0.1', 'aria-label': '刷倍率' });
    range.addEventListener('input', function () { val.textContent = num(+range.value) + 'x'; set('brush', +range.value, { silent: true }); });
    range.addEventListener('change', function () { saveSoon(); rebuildTraffic(); });
    var note = h('p', { class: 'cm-cheat-note' });
    var dbl = h('button', { class: 'btn sm primary', type: 'button' }, '翻倍');
    dbl.addEventListener('click', function () { var v = Math.min(100, Math.max(1, cfg().brush * 2)); set('brush', v); sync(); });
    var reset = h('button', { class: 'btn sm', type: 'button' }, '还原 1x');
    reset.addEventListener('click', function () { set('brush', 1); sync(); });
    function num(v) { return (Math.round(v * 10) / 10).toString(); }
    function sync() {
      var c = cfg();
      kind.querySelectorAll('button').forEach(function (b, i) { b.classList.toggle('on', kinds[i][0] === c.brushKind); });
      range.value = String(c.brush); val.textContent = num(c.brush) + 'x';
      note.textContent = '当前：' + (c.brushKind === 'pop' ? '人口刷' : '需求刷') + ' · 0–100x · 地图 ' + mapId() + ' 独立保存，写入存档与用户文件夹配置。人口刷同时放大人口显示与出行需求；需求刷只放大通勤等出行需求。';
    }
    brushPanel = h('div', { id: 'cmBrushPanel', class: 'cm-brush-card' });
    brushPanel.hidden = true;
    brushPanel.append(head, kind, h('div', { class: 'cm-brush-row' }, h('span', null, '倍率'), range, val),
      h('div', { class: 'cm-cheat-actions' }, dbl, reset), note);
    app.appendChild(brushPanel);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeBrush(); });
    window.addEventListener('cm:cheats', function () { if (!brushPanel.hidden) sync(); });
    return brushPanel;
  }
  function installDockButton() {
    var dock = document.querySelector('#dock'); if (!dock || dock.querySelector('.cm-brush-btn')) return;
    var h = CM.U.h;
    var b = h('button', { class: 'dockbtn cm-brush-btn', type: 'button', 'data-tip': '刷：人口 / 通勤需求倍率', 'aria-label': '刷', onclick: function () {
      var p = makeBrushPanel(); if (!p) return;
      p.hidden = !p.hidden;
      if (!p.hidden) { var c = cfg(); var r = p.querySelector('input[type=range]'); if (r) r.value = String(c.brush); window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: 'refresh' } })); }
    } }, h('span', { class: 'cm-brush-lb' }, '刷'));
    dock.appendChild(b);
    makeBrushPanel();
  }

  window.addEventListener('metro-ready', function () { try { installDockButton(); } catch (e) {} }, { once: true });
  window.addEventListener('cm:devicechange', function () { try { installDockButton(); } catch (e) {} });

  CM.Cheats = {
    config: active,
    all: function () { return all; },
    mapId: mapId,
    flow: flow, commerce: commerce, sat: sat, brush: brush,
    set: set,
    unlocked: function (id) { return !!cfg(id).unlocked; },
    unlock: function (id) { set('unlocked', true, { silent: true }); try { window.dispatchEvent(new CustomEvent('cm:cheatunlock', { detail: { map: id || mapId() } })); } catch (e) {} },
    render: renderCheats,
    exportForSave: function () { return norm(cfg()); },
    importFromSave: function (id, data) { if (data) { all[id] = norm(data); persist(); } },
    applyLiveRatio: applyLiveRatio,
    rebuildTraffic: rebuildTraffic,
    brushPanel: function () { return brushPanel; },
  };
})(window.CM);
