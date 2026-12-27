'use strict';
/* 社区修改版 · 金手指「扩展选项」（外围增量，只在本存档生效）
   在金手指里选择：允许的最大编组（8/12/16/32）、允许建设的最快时速（160/200/250/300）、
   最大站厅规模（超大 XL / 特大 XXL = 超大 3 倍 / 极大 MAX = 超大 100 倍）。
   实现方式是按当前存档配置重设 CFG 的数据表并包装少量查询函数：原版建设工具、车站管理卡片、
   线路运行速度、购车界面都是读这些表来生成选项，因此新档位会同时出现在建设与管理界面，
   不需要改动任何核心文件、玩法规则或地图数据。配置写在 communityCheats 里，换存档自动还原。 */
(function (CM) {
  if (typeof window === 'undefined' || !CM.CFG || !CM.CFG.metro) return;
  var mc = CM.CFG.metro;
  var M = CM.Metro, F = CM.Fleet, UI = CM.UI, Game = CM.Game;
  var SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'MAX'];
  var BIG = { XXL: 3, MAX: 100 };          // 相对超大站厅的能力 / 造价倍数
  var CAR_BASE = 8, KMH_BASE = 160;
  var EXTRA_GRADES = [
    { kmh: 200, minR: 1500, warnR: 2300, ops: 1.7, track: 0.75 },
    { kmh: 250, minR: 1900, warnR: 2900, ops: 1.9, track: 0.9 },
    { kmh: 300, minR: 2300, warnR: 3500, ops: 2.1, track: 1.05 },
  ];
  var TYPES = ['underground', 'surface', 'elevated'];
  var BASE = {
    sizeName: Object.assign({}, mc.sizeName),
    stationCap: Object.assign({}, mc.stationCap),
    xferCap: Object.assign({}, mc.xferCap),
    carsBySize: Object.assign({}, mc.carsBySize),
    speedGrades: mc.speedGrades.slice(),
  };
  // 每次切换地图 CM.CFG.cost / .ops 会换成该地图的对象（setMapData），按对象缓存各自的原值。
  var BASE_COST = new WeakMap(), BASE_OPS = new WeakMap();
  function baseStation(cost) {
    var b = BASE_COST.get(cost);
    if (!b) { b = {}; for (var t of TYPES) b[t] = Object.assign({}, cost.station[t]); BASE_COST.set(cost, b); }
    return b;
  }
  function baseDaily(ops) { var b = BASE_OPS.get(ops); if (!b) { b = Object.assign({}, ops.stationDaily); BASE_OPS.set(ops, b); } return b; }
  // 地图各自制式配置的原始编组 / 速度上限（默认配置下完全不改）
  var SYS_BASE = [];
  for (var mid in CM.MAPS) {
    var sy = CM.MAPS[mid].cfg && CM.MAPS[mid].cfg.systems;
    if (!sy) continue;
    for (var k in sy) {
      var o = sy[k];
      if (o && typeof o === 'object' && o.carsBySize) SYS_BASE.push({ o: o, cars: Object.assign({}, o.carsBySize), maxKmh: o.maxKmh });
    }
  }
  function conf() { return CM.Cheats ? CM.Cheats.config() : null; }
  function opts() {
    var c = conf();
    return { maxCars: c ? c.maxCars : CAR_BASE, maxKmh: c ? c.maxKmh : KMH_BASE, maxSize: c ? c.maxSize : 'XL' };
  }
  function scaleCars(base, f) { var o = {}; for (var k in base) o[k] = Math.max(1, Math.round(base[k] * f)); return o; }
  function isBig(sz) { return sz === 'XXL' || sz === 'MAX'; }

  function apply() {
    var c = opts(), COST = CM.CFG.cost, OPS = CM.CFG.ops;
    var bc = baseStation(COST), bd = baseDaily(OPS);
    var sizes = SIZES.slice(0, SIZES.indexOf(c.maxSize) + 1);
    mc.sizeName = Object.assign({}, BASE.sizeName, { XXL: '特大型', MAX: '极大型' });
    for (var key of ['stationCap', 'xferCap']) {
      mc[key] = Object.assign({}, BASE[key]);
      for (var s of sizes) if (isBig(s)) mc[key][s] = BASE[key].XL * BIG[s];
    }
    OPS.stationDaily = Object.assign({}, bd);
    for (var s2 of sizes) if (isBig(s2)) OPS.stationDaily[s2] = (bd.XL != null ? bd.XL : bd.L * 1.7) * BIG[s2];
    for (var t of TYPES) {
      var cs = COST.station[t] = Object.assign({}, bc[t]);
      if (cs.XL == null) cs.XL = Math.round(cs.L * 1.6);
      for (var s3 of sizes) if (isBig(s3)) cs[s3] = cs.XL * BIG[s3];
    }
    mc.carsBySize = scaleCars(BASE.carsBySize, c.maxCars / CAR_BASE);
    mc.speedGrades = BASE.speedGrades.concat(EXTRA_GRADES.filter(function (x) { return x.kmh <= c.maxKmh; }));
    for (var e of SYS_BASE) {
      e.o.carsBySize = scaleCars(e.cars, c.maxCars / CAR_BASE);
      if (e.maxKmh != null) e.o.maxKmh = c.maxKmh > KMH_BASE ? Math.max(e.maxKmh, c.maxKmh) : e.maxKmh;
    }
    try { if (CM.ui && CM.ui.renderToolOpts) CM.ui._toKey = null; } catch (err) {}
  }
  CM.CheatOptions = { apply: apply, sizes: SIZES, grades: EXTRA_GRADES, opts: opts };

  // ---------------- 查询函数包装（只做放行与档位映射，不改计算） ----------------
  if (M) {
    var sizeList = M.sizeList, xlUnlocked = M.xlUnlocked, defPl = M.defPl, platKey = M.platKey, lineKmh = M.lineKmh;
    M.sizeList = function (y, cur) {
      var c = opts(); return c.maxSize !== 'XL' ? SIZES.slice(0, SIZES.indexOf(c.maxSize) + 1) : sizeList(y, cur);
    };
    M.xlUnlocked = function (y) { return opts().maxSize !== 'XL' ? true : xlUnlocked(y); };
    M.defPl = function (size) { return isBig(size) ? 'L' : defPl(size); };
    M.platKey = function (st) { return st && isBig(st.size) ? 'XL' : platKey(st); };
    M.lineKmh = function (L) {
      var v = L && L.speed, c = opts();
      return v > KMH_BASE && v <= c.maxKmh ? v : lineKmh(L);
    };
  }
  if (F) {
    var speedOpen = F.speedOpen, buy = F.buy;
    F.speedOpen = function (mapId, y, kmh, sys) {
      var c = opts();
      // 提高上限时把上限以下的全部档位一并放开，建设工具与线路管理里都会出现完整速度表。
      return c.maxKmh > KMH_BASE && kmh <= c.maxKmh ? { ok: true } : speedOpen.apply(F, arguments);
    };
    F.buy = function (g, lid, svc, modelId, cars, n, quiet, batch) {
      var m = F.model(modelId), c = opts();
      if (cars > m.max && cars <= c.maxCars) {
        var old = m.max; m.max = cars;
        try { return buy.apply(F, arguments); } finally { m.max = old; }
      }
      return buy.apply(F, arguments);
    };
  }
  if (Game && Game.createGen) {
    var createGen = Game.createGen;
    Game.createGen = function* (o, sync) { apply(); return yield* createGen(o, sync); };
  }

  // ---------------- 购车界面：编组档位随最大编组一起出现 ----------------
  // 与原版 UI.prototype.showTrainShop 相同，只把 [4,6,8] 换成随金手指开放的字面量表，
  // 并把车型的「最长编组」上限按本存档配置放宽；默认配置下行为与原版完全一致。
  if (UI && UI.prototype.showTrainShop) {
    UI.prototype.showTrainShop = function (lid, svc, svcName, maxCars) {
      const U = CM.U, h = U.h, ic = CM.icon, MM = CM.Metro, F = CM.Fleet;
      const sfx = function (n) { if (CM.Sound) CM.Sound.play(n); };
      const qtyInput = function (val, max, onChange) {
        const inp = h('input', { class: 'fo-qty', type: 'number', min: 1, max: max, step: 1, 'aria-label': '数量' });
        inp.value = val;
        const set = function (v, typing) { const k = U.clamp(Math.round(+v) || 1, 1, max); if (!typing) inp.value = k; onChange(k); return k; };
        inp.addEventListener('input', function () { if (inp.value !== '') set(inp.value, true); });
        inp.addEventListener('blur', function () { set(inp.value || 1); });
        const el = h('span', { class: 'fo-step' },
          h('button', { class: 'iconbtn', 'aria-label': '减少', onclick: function () { set((+inp.value || 1) - 1); } }, ic('minus', 14)), inp,
          h('button', { class: 'iconbtn', 'aria-label': '增加', onclick: function () { set((+inp.value || 0) + 1); } }, ic('plus', 14)));
        return { el: el, set: set, inp: inp };
      };
      const lineKmh = lid ? MM.lineKmh(this.g().net.lines[lid]) : 80;
      const fast = function (m) { return lineKmh <= 80 || m.kmh >= lineKmh; };
      const g = this.g(), self = this, y = g.clock.y, sys = lid ? MM.sysId(g.net.lines[lid]) : null;
      const list = lid ? F.buyList(g, lineKmh, sys) : F.available(g.mapId, y);
      const soon = F.upcoming(g.mapId, y, sys).filter(fast);
      const L0 = lid ? g.net.lines[lid] : null;
      const col = L0 && CM.Accessibility ? CM.Accessibility.line(L0) : '#2f6fa8';
      const maxOf = function (m) { return Math.max(m.max || 6, opts().maxCars); };
      let sel = list[0], cars = Math.min(maxCars, sel ? maxOf(sel) : 6), n = 1;
      const gap = function () { if (!lid) return F.allocPlan(g).unmet; const s = (F.lineInfo(g, lid) || []).find(function (x) { return x.id === svc; }); return s ? s.short : 0; };
      const box = h('div');
      const card = function (m, lock) {
        const kids = [h('span', { class: 'fo-pic', html: F.sideSVG(m, col, 168) }), h('b', null, F.nameOf(m)),
          lock ? h('span', { class: 'fo-lock' }, ic('lock', 12), h('span', null, m.from + ' 年开放'), h('span', null, '还有 ' + (m.from - y) + ' 年'))
            : h('span', { class: 'tiny muted' }, (m.maps ? '本市车型' : '通用车型') + ' · ' + m.from + (m.to < 9999 ? '–' + m.to : ' 年起')),
          h('span', { class: 'tiny' }, '每节 ' + m.cap + ' 人 · ' + m.kmh + ' km/h · 运营成本 ×' + m.ops.toFixed(2)),
          h('span', { class: 'tiny muted' }, F.descOf(m))];
        if (lock) return h('div', { class: 'fo-model locked' }, kids);
        return h('button', { class: 'fo-model' + (m === sel ? ' on' : ''), onclick: function () { sel = m; cars = Math.min(maxCars, maxOf(m), Math.max(cars, 4)); draw(); } }, kids);
      };
      const draw = function () {
        box.replaceChildren();
        const grid = h('div', { class: 'fo-shop' });
        for (const m of list) grid.appendChild(card(m, false));
        if (soon.length) {
          grid.appendChild(h('div', { class: 'fo-shop-h' }, ic('lock', 13), '即将开放的车型（' + soon.length + '）'));
          for (const m of soon) grid.appendChild(card(m, true));
        }
        box.appendChild(grid);
        if (!sel) { box.appendChild(h('div', { class: 'note' }, '这一年没有可以购买的车型。')); return; }
        const optsCars = [4, 6, 8, 12, 16, 32].filter(function (x) { return x <= Math.min(maxCars, maxOf(sel)); });
        if (optsCars.indexOf(cars) < 0) cars = optsCars[optsCars.length - 1] || 4;
        const each = F.price(g, sel, cars, y), totEl = h('b', null, U.fmtMoney(each * n));
        let afford = 999;
        if (!g.econ.isFree()) { afford = 0; while (afford < 999 && g.econ.canAffordBuild(each * (afford + 1))) afford++; }
        const q = qtyInput(n, 999, function (k) { n = k; totEl.textContent = U.fmtMoney(each * n); totEl.classList.toggle('bad', n > afford); if (CM.I18n) CM.I18n.localize(totEl); });
        totEl.classList.toggle('bad', n > afford);
        const need = gap();
        box.appendChild(h('div', { class: 'fo-buy' },
          h('div', null, h('small', null, '编组'), h('div', { class: 'seg-ctl sm' }, optsCars.map(function (x) { return h('button', { class: x === cars ? 'on' : '', 'data-silent': '1', onclick: function () { cars = x; draw(); } }, x + ' 节'); }))),
          h('div', null, h('small', null, '数量（列）'), q.el, h('div', { class: 'fo-presets' },
            h('button', { class: 'btn xs ghost', onclick: function () { q.set(n + 5); } }, '+5'),
            h('button', { class: 'btn xs ghost', onclick: function () { q.set(n + 10); } }, '+10'),
            need > 0 ? h('button', { class: 'btn xs ghost', 'data-tip': lid ? '这个交路高峰还差的列车数' : '全网分配完闲置列车后还差的列车数', onclick: function () { q.set(need); } }, '补足缺口 ' + need) : null,
            afford < 999 && afford > 0 ? h('button', { class: 'btn xs ghost', onclick: function () { q.set(afford); } }, '最多 ' + afford) : null)),
          h('div', null, h('small', null, '每列'), h('b', null, U.fmtMoney(each)), h('small', { class: 'muted' }, '定员 ' + U.fmtInt(sel.cap * cars) + ' 人')),
          h('div', null, h('small', null, '合计'), totEl)));
        if (!optsCars.length) box.appendChild(h('div', { class: 'callout warn' }, '本线站台最长 ' + maxCars + ' 节，' + F.shortOf(sel) + ' 没有合适的编组。'));
        box.appendChild(h('div', { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: function () { self.closeScreen(); } }, '取消'),
          h('button', { class: 'btn primary', disabled: !optsCars.length ? true : null, onclick: function () {
            const r = F.buy(g, lid, svc, sel.id, cars, n);
            if (r.error) { self.toast(r.error, 'bad'); return; }
            sfx('trainBuy');
            self.toast('已购买 ' + F.shortOf(sel) + ' ' + cars + ' 节 × ' + n + ' 列，' + (lid ? '配属' + svcName : '停入车辆段'), 'good');
            self.closeScreen(); self.markUnsaved(); self.scheduleAutosave(); self.rerenderPage();
            if (!lid && F.allocPlan(g).moved) self.showFleetAlloc();
          } }, ic('check', 14), '购买')));
        if (CM.I18n) CM.I18n.localize(box);
      };
      draw();
      this.openScreen(h('div', { class: 'card wide' }, this.cardHead('train', 'b-blue', lid ? '购买列车 · ' + svcName : '购买列车 · 车辆段'),
        h('div', { class: 'note' }, lid ? '本线站台最长 ' + maxCars + ' 节（受沿线最小车站限制）。买到的整列列车直接配属这个交路；车型按城市与年代开放。'
          : '买入后停在车辆段，可以按客流智能分配到缺车的线路。编组超过站台长度的列车不能上线，先看线路允许的编组；车型按城市与年代开放。'), box),
        function () { self.closeScreen(); });
    };
  }
  apply();
  window.addEventListener('metro-ready', function () { apply(); }, { once: true });
})(window.CM);
