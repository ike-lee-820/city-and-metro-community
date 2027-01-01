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
  var BIG = { XXL: 3, MAX: 100 };          // 相对超大站厅的进出站 / 换乘能力倍数
  // 造价与运营费取温和倍数，避免 100 倍站厅造价高到无法确认建设；能力仍严格按 BIG 放大。
  var BIG_COST = { XXL: 3, MAX: 10 };
  var CAR_BASE = 8, KMH_BASE = 160;
  // 追加的站台长度档位：保留原版 S/M/L=4/6/8 节，只往上加档，不改动任何既有档位。
  var PL_EXTRA = [
    { id: 'B', cars: 12, costK: 1.5, opsK: 1.5, half: 0.6 },
    { id: 'C', cars: 16, costK: 2.0, opsK: 2.0, half: 0.76 },
    { id: 'D', cars: 32, costK: 4.0, opsK: 4.0, half: 1.28 },
  ];
  // 新速度档位的曲线要求沿用 160 档，避免半径门槛把线路判成无法建成。
  var EXTRA_GRADES = [
    { kmh: 200, minR: 1200, warnR: 1800, ops: 1.7, track: 0.75 },
    { kmh: 250, minR: 1200, warnR: 1800, ops: 1.9, track: 0.9 },
    { kmh: 300, minR: 1200, warnR: 1800, ops: 2.1, track: 1.05 },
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
      if (o && typeof o === 'object' && o.carsBySize) SYS_BASE.push({ o: o, cars: Object.assign({}, o.carsBySize),
        maxKmh: o.maxKmh, speedGrades: Array.isArray(o.speedGrades) ? o.speedGrades.slice() : null });
    }
  }
  // 车型的原值：金手指把全部车型的编组上限与最高时速一并抬高，默认配置下原样还原。
  var MODEL_BASE = new Map((F && F.MODELS || []).map(function (m) { return [m, { max: m.max, kmh: m.kmh }]; }));
  var PLAT_HALF_BASE = M ? Object.assign({}, M.PLAT_HALF) : {};
  var PL_LIST_BASE = M ? M.PL_LIST.slice() : ['S', 'M', 'L'];
  function conf() { return CM.Cheats ? CM.Cheats.config() : null; }
  function opts() {
    var c = conf();
    return { maxCars: c ? c.maxCars : CAR_BASE, maxKmh: c ? c.maxKmh : KMH_BASE, maxSize: c ? c.maxSize : 'XL' };
  }
  function extras(c) { return PL_EXTRA.filter(function (p) { return p.cars <= c.maxCars; }); }
  function isBig(sz) { return sz === 'XXL' || sz === 'MAX'; }
  function extraPl(pl) { for (var p of PL_EXTRA) if (p.id === pl) return p; return null; }

  function apply(rebind) {
    var c = opts(), COST = CM.CFG.cost, OPS = CM.CFG.ops;
    var bc = baseStation(COST), bd = baseDaily(OPS), ex = extras(c);
    var sizes = SIZES.slice(0, SIZES.indexOf(c.maxSize) + 1);
    mc.sizeName = Object.assign({}, BASE.sizeName, { XXL: '特大型', MAX: '极大型' });
    // 站厅：能力严格按 3 / 100 倍，造价与运营费按温和倍数（能力不变，钱够花）。
    for (var key of ['stationCap', 'xferCap']) {
      mc[key] = Object.assign({}, BASE[key]);
      for (var s of sizes) if (isBig(s)) mc[key][s] = BASE[key].XL * BIG[s];
    }
    OPS.stationDaily = Object.assign({}, bd);
    var xlOps = bd.XL != null ? bd.XL : (bd.L || 4.5) * 1.7, lOps = bd.L || 4.5;
    for (var s2 of sizes) if (isBig(s2)) OPS.stationDaily[s2] = xlOps * BIG_COST[s2];
    for (var t of TYPES) {
      var cs = COST.station[t] = Object.assign({}, bc[t]);
      if (cs.XL == null) cs.XL = Math.round(cs.L * 1.6);
      for (var s3 of sizes) if (isBig(s3)) cs[s3] = cs.XL * BIG_COST[s3];
      for (var p of ex) cs[p.id] = cs.L * p.costK;   // 新站台档位的造价
    }
    for (var p2 of ex) OPS.stationDaily[p2.id] = lOps * p2.opsK;
    // 编组：保留 4/6/8 节，追加 12/16/32 节档位。
    mc.carsBySize = Object.assign({}, BASE.carsBySize);
    for (var p3 of ex) mc.carsBySize[p3.id] = p3.cars;
    if (M) {
      M.PL_LIST = PL_LIST_BASE.concat(ex.map(function (p) { return p.id; }));
      for (var k in PLAT_HALF_BASE) M.PLAT_HALF[k] = PLAT_HALF_BASE[k];
      for (var p4 of ex) M.PLAT_HALF[p4.id] = p4.half;
      for (var p5 of PL_EXTRA) if (!extraPl(p5.id) || ex.indexOf(p5) < 0) delete M.PLAT_HALF[p5.id];
    }
    mc.speedGrades = BASE.speedGrades.concat(EXTRA_GRADES.filter(function (x) { return x.kmh <= c.maxKmh; }));
    for (var e of SYS_BASE) {
      e.o.carsBySize = Object.assign({}, e.cars);
      for (var p6 of ex) e.o.carsBySize[p6.id] = Math.max(1, Math.round((e.cars.L || BASE.carsBySize.L) * p6.cars / CAR_BASE));
      if (e.maxKmh != null) e.o.maxKmh = c.maxKmh > KMH_BASE ? Math.max(e.maxKmh, c.maxKmh) : e.maxKmh;
      // v3.8 起制式可以带自己的速度表：新档位也要进这张表，否则 M.speedGrades 找不到 300 而退回 80。
      if (e.speedGrades) e.o.speedGrades = e.speedGrades.concat(EXTRA_GRADES.filter(function (x) { return x.kmh <= c.maxKmh; }));
    }
    // 所有车型强制支持大编组与高速（含金手指复制出来的自定义车型）：
    // tooSlow、buyList、autoBuy、draftExtra 全部自然放行。
    F.MODELS.forEach(function (m) {
      var b = MODEL_BASE.get(m);
      if (!b) { b = { max: m.max, kmh: m.kmh }; MODEL_BASE.set(m, b); }
      m.max = Math.max(b.max || 6, c.maxCars);
      m.kmh = Math.max(b.kmh || 80, c.maxKmh);
    });
    try { if (CM.ui && CM.ui.renderToolOpts) CM.ui._toKey = null; } catch (err) {}
    // 运行中改金手指配置：交通模型的 net.C 缓存着上一次编译的交路（含 8 节上限），
    // 不换掉它，购车 / 调入 / 智能分配界面拿到的 maxCars 仍是 8 节。
    // 优先用原版「运营不变的换网」保留已收敛结果，失败才退回保留状态的重编译。
    if (rebind && CM.game && CM.game.model && CM.game.net && CM.game.city && M && M.compile) {
      try {
        var g = CM.game;
        g.compiled = M.compile(g.net, g.city);
        g._compKey = null;
        if (!g.model.rebindNetwork(g.compiled)) g.model.setNetwork(g.compiled, true);
      } catch (err) {}
    }
  }
  CM.CheatOptions = { apply: apply, sizes: SIZES, grades: EXTRA_GRADES, opts: opts };

  // ---------------- 查询函数包装（只做放行与档位映射，不改计算） ----------------
  if (M) {
    var sizeList = M.sizeList, xlUnlocked = M.xlUnlocked, defPl = M.defPl;
    var platLen = M.platLen, platKey = M.platKey, lineKmh = M.lineKmh;
    var fullSpeedRadius = M.fullSpeedRadius;
    M.sizeList = function (y, cur) {
      var c = opts(); return c.maxSize !== 'XL' ? SIZES.slice(0, SIZES.indexOf(c.maxSize) + 1) : sizeList(y, cur);
    };
    M.xlUnlocked = function (y) { return opts().maxSize !== 'XL' ? true : xlUnlocked(y); };
    M.defPl = function (size) { return isBig(size) ? 'L' : defPl(size); };
    // 新站台档位要能被 platLen 识别，否则 addStation / stationCost 会把它们退回默认档。
    M.platLen = function (st, lid) { var pl = st && st.pl; return pl && extraPl(pl) && extras(opts()).some(function (p) { return p.id === pl; }) ? pl : platLen.apply(M, arguments); };
    // 画面站台按超大站最长站台绘制，避免新档位缺少绘制参数造成异常；第二参数 lid 必须透传（v3.8 站台设计）。
    M.platKey = function (st, lid) { return st && (isBig(st.size) || extraPl(M.platLen(st, lid))) ? 'XL' : platKey.apply(M, arguments); };
    M.lineKmh = function (L) {
      var v = L && L.speed, c = opts();
      return v > KMH_BASE && v <= c.maxKmh ? v : lineKmh(L);
    };
    // 高速档的限速半径只用于提示与警告：压到 160 档的量级，线路才不会被整条判成限速而建不起来。
    M.fullSpeedRadius = function (L) {
      var r = fullSpeedRadius(L);
      return Math.min(r, Math.round((160 / 3.6) * (160 / 3.6) / (CM.CFG.metro.latAccel || 1) * 1.2));
    };
    M.warnRadius = M.fullSpeedRadius;
  }
  if (M && M.compile) {
    // 原版 compile 把交路编组的初值写死为 8 节（let minCars = 8），大站台也只会得到 8 节。
    // 编译完成后按「沿线实际站台节数」把交路上限提上去，默认配置下不做任何改动。
    var compile0 = M.compile;
    function raiseRoute(rt, net) {
      var c = opts(), n = c.maxCars;
      for (var sid of rt.stIds) if (net.stations[sid]) n = Math.min(n, M.platCars(net, sid, rt.lineId));
      if (n > rt.cars) { var SY = M.sysOf(rt.line); rt.cars = n; rt.cap = n * ((SY && SY.carCap) || mc.carCap); }
    }
    M.compile = function (net, city) {
      var C = compile0.apply(M, arguments);
      if (opts().maxCars > CAR_BASE && C && C.routes) for (var rt of C.routes) raiseRoute(rt, net);
      return C;
    };
    if (M.patternRoute) {
      var pattern0 = M.patternRoute;
      M.patternRoute = function (C, line, B, sv, plan) { var rt = pattern0.apply(M, arguments); if (opts().maxCars > CAR_BASE && rt) raiseRoute(rt, C.net); return rt; };
    }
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
