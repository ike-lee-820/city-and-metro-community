'use strict';
/* 社区修改版 · 金手指「车型修改」（只在本存档生效）
   - 解锁未开放车型：把任何城市 / 任何年代 / 任何制式的车型加入当前地图的购车列表；
   - 复制新车型：以已有车型为模板复制一份，可改名称、载客量、价格、运营费、寿命、
     最大编组、最高速度、启用与退出年份、外观配色与说明；
   - 配置写在存档的 communityCheatModels 字段，随读档恢复；换存档或新开局时自动清空，
     不写进全局设置、不影响其它存档。运行时只改内存里的车型表与查询函数，不改原版车型数据文件。 */
(function (CM) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  var FIELD = 'communityCheatModels';
  var PREFIX = 'cmcheat-';
  var F = CM.Fleet, Game = CM.Game, UI = CM.UI;
  if (!F || !Game || !UI) return;

  var customMap = new Map();          // id -> 自定义车型对象（当前存档）
  var originals = new Map();          // id -> 被解锁改动过的原车型字段快照
  var current = null;                 // 当前存档的配置 {unlocked:{}, custom:{}}
  var seq = 0;

  function empty() { return { unlocked: {}, custom: {} }; }
  function mapId() { return (CM.game && CM.game.mapId) || CM.mapId || 'gz'; }
  function state() { return current || (current = empty()); }
  function unlocked(id) { var a = state().unlocked[id || mapId()]; return Array.isArray(a) ? a : []; }
  function customs(id) { var a = state().custom[id || mapId()]; return Array.isArray(a) ? a : []; }
  function hasRuntime(id) { var m = F.model(id); return m && m.id === id; }

  // ---------------- 运行时注入 ----------------
  function restoreOriginals() {
    for (var i = F.MODELS.length - 1; i >= 0; i--) if (String(F.MODELS[i].id).indexOf(PREFIX) === 0) F.MODELS.splice(i, 1);
    originals.forEach(function (snap, id) {
      var m = F.MODELS.find(function (x) { return x.id === id; });
      if (!m) return;
      for (var k in snap) m[k] = snap[k];
    });
    originals.clear(); customMap.clear();
  }
  function makeModel(d) {
    var base = F.MODELS.find(function (m) { return m.id === d.base; }) || F.MODELS[0];
    var look = Object.assign({}, base.look || {}, d.look || {});
    var m = {
      id: d.id, maps: [d.map], sys: d.sys == null ? base.sys : d.sys,
      name: d.name, short: d.short, desc: d.desc || '',
      from: d.from, to: d.to, cap: d.cap, price: d.price, ops: d.ops,
      life: d.life, max: d.max, kmh: d.kmh,
      look: look, fm: Object.assign({}, base.fm || F.formOf(base)),
      fastStock: !!d.fastStock, community: true,
    };
    return m;
  }
  function apply(midOverride) {
    restoreOriginals();
    var s = state(), mid = midOverride || mapId();
    // 解锁：记录原值后放宽地图 / 年代，再在查询出口兜底放行
    for (var id of unlocked(mid)) {
      var m = F.MODELS.find(function (x) { return x.id === id; });
      if (!m || originals.has(id)) continue;
      originals.set(id, { maps: m.maps, from: m.from, to: m.to });
      var maps = Array.isArray(m.maps) ? m.maps.slice() : [];
      if (maps.indexOf(mid) < 0) maps.push(mid);
      m.maps = maps; m.from = 0; m.to = 9999;
    }
    for (var d of customs(mid)) {
      if (!d || !d.id || String(d.id).indexOf(PREFIX) !== 0) continue;
      var cm = makeModel(d);
      F.MODELS.push(cm); customMap.set(cm.id, cm);
    }
  }
  // 查询出口：解锁与自定义都一定出现在购车 / 推荐列表里
  var baseAvailable = F.available, baseUpcoming = F.upcoming, baseModel = F.model;
  function extra(mid) {
    var out = [];
    for (var id of unlocked(mid)) { var m = baseModel(id); if (m && m.id === id) out.push(m); }
    for (var c of customMap.values()) if (c.maps && c.maps.indexOf(mid) >= 0) out.push(c);
    return out;
  }
  F.available = function (mid, y, sys) {
    var a = baseAvailable(mid, y, sys);
    for (var m of extra(mid)) if (a.indexOf(m) < 0) a.push(m);
    return a;
  };
  F.upcoming = function (mid, y, sys) {
    var a = baseUpcoming(mid, y, sys);
    for (var m of extra(mid)) if (m.from > y) a.push(m);
    return a;
  };
  F.model = function (id) { return customMap.get(id) || baseModel(id); };

  // ---------------- 存档挂钩 ----------------
  var ser = Game.prototype.serialize;
  Game.prototype.serialize = function () {
    var s = ser.apply(this, arguments);
    try { s[FIELD] = JSON.parse(JSON.stringify(state())); } catch (e) {}
    return s;
  };
  var restore = Game.restoreGen;
  Game.restoreGen = function* (s, sync) {
    // 恢复过程会解析车队里的车型 id；自定义车型必须在原版 restoreGen 之前就装回车型表，
    // 否则「本存档专属车型」会被当成未知车型，载入直接失败。地图此时已由 CM.useMap 切换，
    // 但旧的 CM.game 可能还在，所以显式用存档里的地图 id 取本存档配置。
    try { current = s && s[FIELD] ? JSON.parse(JSON.stringify(s[FIELD])) : empty(); apply(s && s.meta && s.meta.map); } catch (e) {}
    var g = yield* restore(s, sync);
    try { g._communityCheatModels = s && s[FIELD] ? s[FIELD] : null; } catch (e) {}
    return g;
  };
  // 每次把一局进度接到界面上（新开局 / 读档）时，按这份存档重建车型表
  var attach = UI.prototype.attachGame;
  UI.prototype.attachGame = function (g) {
    current = g && g._communityCheatModels ? JSON.parse(JSON.stringify(g._communityCheatModels)) : empty();
    if (!current.unlocked) current.unlocked = {};
    if (!current.custom) current.custom = {};
    apply();
    return attach.call(this, g);
  };

  // ---------------- 操作 ----------------
  function touch() {
    apply();
    if (CM.game) CM.game._communityCheatModels = JSON.parse(JSON.stringify(state()));
    try { if (CM.ui && CM.ui.markUnsaved) CM.ui.markUnsaved(); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('cm:cheatmodels')); } catch (e) {}
  }
  function saveNow() {
    touch();
    try { if (CM.ui && CM.ui.doAutosave) CM.ui.doAutosave(); } catch (e) {}
    try { if (CM.ui && CM.ui.toast) CM.ui.toast('车型修改已写入本存档', 'good'); } catch (e) {}
  }
  function defFrom(base, mid) {
    return {
      id: PREFIX + mid + '-' + (++seq) + '-' + Math.random().toString(36).slice(2, 6),
      map: mid, base: base.id,
      name: (base.name || base.short || '车型') + '（改）', short: (base.short || '改') + '·改', desc: base.desc || '',
      sys: base.sys == null ? undefined : base.sys,
      cap: base.cap, price: base.price, ops: base.ops, life: base.life, max: base.max, kmh: base.kmh,
      from: 0, to: 9999, fastStock: !!base.fastStock,
      look: Object.assign({}, base.look || {}),
    };
  }
  function clone() {
    var mid = mapId(), sel = document.getElementById('cmModelBase');
    var base = (sel && baseModel(sel.value)) || F.available(mid, CM.game ? CM.game.clock.y : 2000)[0] || F.MODELS[0];
    if (!base) return;
    var d = defFrom(base, mid);
    var a = customs(mid); a.push(d); state().custom[mid] = a;
    saveNow();
    return d;
  }
  function unlockOne(id) {
    var mid = mapId(), a = unlocked(mid);
    if (a.indexOf(id) < 0) { a.push(id); state().unlocked[mid] = a; saveNow(); }
  }
  function revoke(id) {
    var mid = mapId();
    state().unlocked[mid] = unlocked(mid).filter(function (x) { return x !== id; });
    saveNow();
  }
  function removeCustom(id) {
    var mid = mapId();
    state().custom[mid] = customs(mid).filter(function (d) { return d.id !== id; });
    saveNow();
  }
  var NUM = [
    ['cap', '每节载客', 50, 1200, 10], ['price', '每节价格', 10, 5000, 10],
    ['ops', '运营费系数', 0.1, 3, 0.01], ['life', '寿命(年)', 5, 100, 1],
    ['max', '最大编组', 1, 12, 1], ['kmh', '最高速度', 40, 200, 5],
    ['from', '启用年份', 1800, 2300, 1], ['to', '退出年份', 1800, 9999, 1],
  ];
  function setField(d, k, v) {
    if (k === 'name' || k === 'short' || k === 'desc') d[k] = String(v).slice(0, 80);
    else { var f = NUM.find(function (x) { return x[0] === k; }); if (f) d[k] = Math.min(f[3], Math.max(f[2], Number(v) || f[2])); }
    touch();
  }

  // ---------------- 金手指界面里的车型分区 ----------------
  function section(h, g) {
    var mid = g.mapId || mapId(), y = g.clock ? g.clock.y : 2000;
    var all = F.MODELS.filter(function (m) { return String(m.id).indexOf(PREFIX) !== 0; });
    var avail = baseAvailable(mid, y);
    var locked = all.filter(function (m) { return avail.indexOf(m) < 0 && !unlocked(mid).includes(m.id); });
    var wrap = h('section', { class: 'mc-card mc-pad cm-cheat cm-models' });
    var head = h('h3', null, '车型修改');
    var note = h('p', { class: 'cm-cheat-note' }, '解锁未开放车型，或复制车型并修改各项数据。改动只写入当前存档，换存档或新开局不会带过去。');
    var baseSel = h('select', { class: 'cm-cheat-sel', id: 'cmModelBase', 'aria-label': '复制模板' });
    (avail.length ? avail : all).slice(0, 120).forEach(function (m) { baseSel.appendChild(h('option', { value: m.id }, m.short || m.name)); });
    var lockSel = h('select', { class: 'cm-cheat-sel', id: 'cmModelLocked', 'aria-label': '未解锁车型' });
    locked.slice(0, 200).forEach(function (m) { lockSel.appendChild(h('option', { value: m.id }, (m.short || m.name) + ' · ' + (m.from || '') + '年')); });
    var row1 = h('div', { class: 'cm-cheat-actions' },
      baseSel, h('button', { class: 'btn sm primary', type: 'button', onclick: function () { clone(); redraw(); } }, '复制为新车型'),
      h('button', { class: 'btn sm', type: 'button', onclick: saveNow }, '保存到本存档'));
    var row2 = h('div', { class: 'cm-cheat-actions' },
      lockSel, h('button', { class: 'btn sm', type: 'button', disabled: locked.length ? null : true,
        onclick: function () { if (lockSel.value) { unlockOne(lockSel.value); redraw(); } } }, '解锁到本存档'));
    var chips = h('div', { class: 'cm-model-chips' });
    unlocked(mid).forEach(function (id) {
      var m = baseModel(id);
      chips.appendChild(h('button', { class: 'cm-model-chip', type: 'button', title: '点击取消解锁',
        onclick: function () { revoke(id); redraw(); } }, (m && (m.short || m.name)) || id, ' ×'));
    });
    var list = h('div', { class: 'cm-model-list' });
    customs(mid).forEach(function (d) {
      var card = h('div', { class: 'cm-model-card' });
      var title = h('div', { class: 'cm-model-head' },
        h('input', { class: 'cm-input', 'aria-label': '车型名称', value: d.name, onchange: function () { setField(d, 'name', this.value); } }),
        h('button', { class: 'btn sm danger', type: 'button', onclick: function () { removeCustom(d.id); redraw(); } }, '删除'));
      card.appendChild(title);
      var grid = h('div', { class: 'cm-model-grid' });
      NUM.forEach(function (f) {
        var inp = h('input', { class: 'cm-cheat-num', type: 'number', min: String(f[2]), max: String(f[3]), step: String(f[4]), value: String(d[f[0]]), 'aria-label': f[1] });
        inp.addEventListener('change', function () { setField(d, f[0], this.value); });
        grid.appendChild(h('label', { class: 'cm-model-f' }, h('span', null, f[1]), inp));
      });
      card.appendChild(grid);
      var short = h('input', { class: 'cm-input', 'aria-label': '车型简称', value: d.short });
      short.addEventListener('change', function () { setField(d, 'short', this.value); });
      card.appendChild(h('label', { class: 'cm-model-f' }, h('span', null, '简称'), short));
      var colors = h('div', { class: 'cm-cheat-actions' });
      [['body', '车身'], ['band', '色带']].forEach(function (p) {
        var inp = h('input', { class: 'cm-input', 'aria-label': p[1] + '颜色', value: (d.look && d.look[p[0]]) || '' });
        inp.addEventListener('change', function () { d.look = Object.assign({}, d.look, { [p[0]]: this.value }); touch(); });
        colors.appendChild(h('label', { class: 'cm-model-f' }, h('span', null, p[1]), inp));
      });
      card.appendChild(colors);
      list.appendChild(card);
    });
    var body = h('div', { class: 'cm-model-body' });
    wrap.append(head, note, row1, row2, chips, list, body);
    function redraw() {
      if (!wrap.isConnected) return;
      var fresh = section(h, g);
      wrap.replaceWith(fresh);
    }
    return wrap;
  }

  CM.CheatModels = {
    state: state, apply: apply, touch: touch, saveNow: saveNow,
    clone: clone, unlock: unlockOne, revoke: revoke, remove: removeCustom,
    section: section, field: FIELD,
    unlocked: unlocked, customs: customs,
    runtimeModels: function () { return Array.from(customMap.values()); },
  };
})(window.CM);
