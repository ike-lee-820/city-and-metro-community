'use strict';
/* 社区修改版 · 金手指与刷子（外围增量，玩法规则与地图数据不变）
   配置按地图分开，写进存档（serialize 的 communityCheats 字段），也镜像到用户文件夹 / localStorage，
   所以新开局、读档、下次打开都仍然生效。
   客流量倍率作用在「日汇总」这一个数据出口：票款、站点客流、线路客流、任务客流、商业收入基数
   都由同一份日汇总派生，因此会一起变化；不触碰求解器迭代，结果可复现。
   满意度为可选锁定值；「刷」改为全图百分比：人口刷按 50–1000% 缩放全图人口与岗位（通勤需求
   随之派生），需求刷只按同一区间缩放出行率、不改人口显示。城市数组与地图数据只在汇总前临时缩放，
   用完立即还原，月度增长曲线与存档内容都不受影响。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var KEY = 'cm1.community.cheats';
  var PCT_MIN = 50, PCT_MAX = 1000;
  var CAR_CHOICES = [8, 12, 16, 32], KMH_CHOICES = [160, 200, 250, 300], SIZE_CHOICES = ['XL', 'XXL', 'MAX'];

  function clamp(v, a, b, d) { v = Number(v); return isFinite(v) ? Math.min(b, Math.max(a, v)) : d; }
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
      brushKind: c.brushKind === 'demand' ? 'demand' : 'pop',
      brushPct: Math.round(clamp(c.brushPct, PCT_MIN, PCT_MAX, 100)),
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
  function applyOptions(rebind) { try { if (CM.CheatOptions) CM.CheatOptions.apply(rebind); } catch (e) {} }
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
  // 人口刷缩放全图人口 / 岗位，需求刷只缩放出行率；两者互斥，默认 100% 即完全不改。
  function popFactor() { var c = cfg(); return c.brushKind === 'pop' ? c.brushPct / 100 : 1; }
  function demandFactor() { var c = cfg(); return c.brushKind === 'demand' ? c.brushPct / 100 : 1; }

  // 包装原版方法（在模块加载时执行一次，没有逐帧开销）
  var Model = CM.Model, City = CM.City, Econ = CM.Economy, Game = CM.Game, TOD = CM.TOD;
  if (Model) {
    var agg = Model.prototype.aggregate;
    Model.prototype.aggregate = function () { var d = agg.apply(this, arguments); scaleKeys(d, VOL, flow()); return d; };
    var sd = Model.prototype.stationDaily;
    Model.prototype.stationDaily = function () { var d = sd.apply(this, arguments); scaleArrays(d, SD_ARRAYS, flow()); return d; };
    var ad = Model.prototype.attractDaily;
    Model.prototype.attractDaily = function () { var d = ad.apply(this, arguments); scaleArrays(d, AT_ARRAYS, flow()); return d; };
    // 需求刷：出行率是全城出行总量的唯一入口，缩放它等于等比缩放通勤等全部出行需求。
    var tr = Model.prototype.tripRates;
    Model.prototype.tripRates = function () {
      var r = tr.apply(this, arguments), f = demandFactor();
      if (f === 1) return r;
      for (var i = 0; i < r.length; i++) r[i] *= f;
      return r;
    };
    // 人口刷：小区汇总前临时把全图格子的人口 / 岗位按百分比缩放，汇总后立刻还原数组。
    // 出行总量由小区人口与出行率决定，因此通勤等需求会一并变化，且所有派生量天然一致；
    // 每次调用都从头重算，重复刷新不会叠乘，也不改城市数组、月度增长曲线与存档内容。
    // 包装 buildZonesGen 才能覆盖恢复流程里直接驱动生成器的那条路径。
    var bzg = Model.prototype.buildZonesGen;
    Model.prototype.buildZonesGen = function* (C) {
      var city = this.city, f = popFactor();
      if (!city || f === 1) return yield* bzg.call(this, C);
      var pop = city.pop, jobs = city.jobs, N = city.N;
      var savedPop = null, savedJobs = null;
      try {
        savedPop = Float32Array.from(pop.subarray(0, N));
        savedJobs = Float32Array.from(jobs.subarray(0, N));
        for (var i = 0; i < N; i++) { pop[i] *= f; jobs[i] *= f; }
        return yield* bzg.call(this, C);
      } finally {
        if (savedPop) pop.set(savedPop);
        if (savedJobs) jobs.set(savedJobs);
      }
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
      // 3.8 起 sat 是只读访问器，必须通过受控写入口改月结满意度（否则只会把余额标记为 blocked）。
      if (v != null && this.setCommunitySat) this.setCommunitySat(v);
      return r;
    };
  }
  // 人口显示只按人口刷倍率补增量，不改城市用地与人口分布数组，避免与月度增长曲线互相拉扯。
  var growSuspend = false;
  if (City) {
    var totals = City.prototype.totals;
    City.prototype.totals = function () {
      var t = totals.call(this);
      var f = growSuspend ? 1 : popFactor();
      if (f === 1) return t;
      t.pop *= f; t.jobs *= f;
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
      // 必须在原版恢复流程之前把本存档的金手指配置应用上：restoreGen 内部会编译线网、
      // 校验站台长度与速度档位，配置晚一步会让 32 节站台 / 300 km/h 线路被当成非法档位，
      // 交路被压回 8 节、160 km/h，载入报错或购车界面看不到大编组。
      try {
        var mid = s && s.meta && s.meta.map || (s && s.mapId) || mapId();
        if (s && s.communityCheats) { all[mid] = norm(s.communityCheats); persist(); }
        applyOptions();
      } catch (e) {}
      var g = yield* restore(s, sync);
      try {
        if (s && s.communityCheats) { all[g.mapId || mid] = norm(s.communityCheats); persist(); }
        applyOptions();
        var v = sat(); if (v != null && g.econ && g.econ.setCommunitySat) g.econ.setCommunitySat(v);
        // 读档后按全图刷倍率重建正式交通模型（正常帧循环会接手，暂停时也不会堵住序列化）。
        if (cfg().brushPct !== 100) g._settlementTrafficNeedsRebuild = true;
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
    else if (field === 'brushPct') c.brushPct = Math.round(clamp(value, PCT_MIN, PCT_MAX, 100));
    else if (field === 'brushKind') c.brushKind = value === 'demand' ? 'demand' : 'pop';
    persist();
    if (field === 'brushPct' || field === 'brushKind') {
      rebuildTraffic(); refreshUI(); syncBrush();
      if (!opts.silent) saveSoon();
      try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: field, map: mapId() } })); } catch (e) {}
      return;
    }
    if (field === 'maxCars' || field === 'maxKmh' || field === 'maxSize') applyOptions(true);
    if (field === 'flow') applyLiveRatio(c.flow / old);
    if (field === 'sat' && c.sat != null && CM.game && CM.game.econ && CM.game.econ.setCommunitySat) {
      CM.game.econ.setCommunitySat(c.sat);
      try { if (CM.ui) CM.ui.updateTop(); } catch (e) {}
    }
    if (!opts.silent) saveSoon();
    try { window.dispatchEvent(new CustomEvent('cm:cheats', { detail: { field: field, map: mapId() } })); } catch (e) {}
  }

  // ---------------- 刷：全图人口 / 需求百分比（50–1000%） ----------------
  var brushMode = false;   // 面板显隐，不再拦截地图点击
  function applyBrush(pct, kind) {
    if (kind != null) set('brushKind', kind, { silent: true });
    if (pct != null) set('brushPct', pct, { silent: true });
    saveSoon();
  }
  function clearBrush() { applyBrush(100, null); }   // 回到 100% 即无修改
  function enterBrush() { brushMode = true; syncBrush(); }
  function exitBrush() { brushMode = false; syncBrush(); }
  function toggleBrush() { brushMode ? exitBrush() : enterBrush(); return brushMode; }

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

    function slider(label, min, max, step, val, onInput, onDone, hint, unit0) {
      var unit = unit0 != null ? unit0 : (label === '满意度' ? '' : 'x');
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
      title('刷 · 全图百分比'),
      seg('刷模式', [['pop', '人口刷'], ['demand', '需求刷']], function () { return c.brushKind; }, function (v) {
        set('brushKind', v); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh();
      }),
      slider('全图百分比', PCT_MIN, PCT_MAX, 10, c.brushPct, function () {}, function (v) { set('brushPct', v); },
        '人口刷等比缩放全图人口与岗位，通勤等需求随之派生；需求刷只缩放出行需求，人口显示不变。范围 ' + PCT_MIN + '–' + PCT_MAX + '%，100% 为原样，按地图独立写入存档。', '%'),
      h('div', { class: 'cm-cheat-actions' },
        h('button', { class: 'btn sm', type: 'button', onclick: function () {
          set('flow', 1); set('commerce', 1); set('sat', null);
          set('maxCars', 8); set('maxKmh', 160); set('maxSize', 'XL');
          if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh();
        } }, '恢复默认'),
        h('button', { class: 'btn sm', type: 'button', onclick: function () { clearBrush(); toast('全图刷已恢复 100%'); if (CM.ui && CM.ui.opsApp) CM.ui.opsApp.refresh(); } }, '刷恢复 100%'))));
    if (CM.CheatModels) rows.push(CM.CheatModels.section(h, g));
    setContent(rows.filter(Boolean));
    if (CM.I18n) CM.I18n.localize(rows[0].parentElement || rows[0]);
  }

  // ---------------- dock 栏「刷」：全图百分比面板 ----------------
  var brushPanel = null;
  function syncBrush() {
    var b = document.querySelector('.cm-brush-btn'), p = brushPanel;
    var c = cfg();
    if (b) {
      b.classList.toggle('on', brushMode);
      b.setAttribute('data-tip', '刷：全图' + (c.brushKind === 'pop' ? '人口' : '需求') + ' ' + c.brushPct + '%（' + PCT_MIN + '–' + PCT_MAX + '%）');
      b.setAttribute('aria-label', brushMode ? '关闭全图刷面板' : '打开全图刷面板');
    }
    if (!p) return;
    p.hidden = !brushMode;
    var st = p.querySelector('.cm-brush-stat');
    if (st) st.textContent = '当前：' + (c.brushKind === 'pop' ? '人口刷' : '需求刷') + ' · ' + c.brushPct + '%';
    var val = p.querySelector('.cm-brush-val');
    if (val) val.textContent = c.brushPct + '%';
    var range = p.querySelector('.cm-cheat-range');
    if (range && +range.value !== c.brushPct) range.value = String(c.brushPct);
    p.querySelectorAll('.cm-brush-seg button').forEach(function (x) { x.classList.toggle('on', x.dataset.kind === c.brushKind); });
  }
  function makeBrushPanel() {
    if (brushPanel) return brushPanel;
    var app = document.getElementById('app'); if (!app) return null;
    var h = CM.U.h, c = cfg();
    var head = h('div', { class: 'cm-brush-head' }, h('strong', null, '全图刷'),
      h('button', { class: 'cm-brush-close', type: 'button', 'aria-label': '关闭', onclick: function () { exitBrush(); } }, h('span', { 'aria-hidden': 'true' }, '×')));
    var stat = h('div', { class: 'cm-brush-stat cm-cheat-note' });
    var seg = h('div', { class: 'cm-brush-seg' });
    [['pop', '人口刷'], ['demand', '需求刷']].forEach(function (it) {
      var b = h('button', { type: 'button', 'data-kind': it[0] }, it[1]);
      b.addEventListener('click', function () { applyBrush(null, it[0]); toast('已切换为' + it[1]); });
      seg.appendChild(b);
    });
    var val = h('span', { class: 'cm-brush-val' }, c.brushPct + '%');
    var range = h('input', { type: 'range', class: 'cm-cheat-range', min: String(PCT_MIN), max: String(PCT_MAX), step: '10', value: String(c.brushPct), 'aria-label': '全图百分比' });
    range.addEventListener('input', function () { val.textContent = range.value + '%'; });
    range.addEventListener('change', function () { applyBrush(+range.value, null); });
    var row = h('div', { class: 'cm-brush-row' }, h('span', null, '百分比'), range, val);
    var presets = h('div', { class: 'cm-cheat-actions' });
    [50, 100, 200, 500, 1000].forEach(function (v) {
      var b = h('button', { class: 'btn sm', type: 'button' }, v + '%');
      b.addEventListener('click', function () { applyBrush(v, null); });
      presets.appendChild(b);
    });
    var note = h('p', { class: 'cm-cheat-note' }, '人口刷按百分比缩放全图人口与岗位，通勤等出行需求随之派生；需求刷只缩放出行需求，不改变人口显示。范围 ' + PCT_MIN + '–' + PCT_MAX + '%，100% 为原样；按地图独立写入存档，下次打开依然生效。');
    brushPanel = h('div', { id: 'cmBrushPanel', class: 'cm-brush-card' });
    brushPanel.hidden = true;
    brushPanel.append(head, stat, seg, row, presets, note);
    app.appendChild(brushPanel);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && brushMode) exitBrush(); });
    window.addEventListener('cm:cheats', function () { if (!brushPanel.hidden || brushMode) syncBrush(); });
    return brushPanel;
  }
  function installDockButton() {
    var dock = document.querySelector('#dock'); if (!dock || dock.querySelector('.cm-brush-btn')) return;
    var h = CM.U.h;
    var b = h('button', { class: 'dockbtn cm-brush-btn', type: 'button', 'data-tip': '刷：全图人口 / 需求百分比', 'aria-label': '打开全图刷面板', onclick: function () { makeBrushPanel(); toggleBrush(); } },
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
    // 全图刷接口
    brushMode: function () { return brushMode; },
    enterBrush: enterBrush, exitBrush: exitBrush, toggleBrush: toggleBrush,
    clearBrush: clearBrush, applyBrush: applyBrush,
    brushPct: function () { return cfg().brushPct; },
    brushKind: function () { return cfg().brushKind; },
    pctRange: [PCT_MIN, PCT_MAX],
    carChoices: CAR_CHOICES, kmhChoices: KMH_CHOICES, sizeChoices: SIZE_CHOICES,
    applyOptions: applyOptions,
  };
})(window.CM);
