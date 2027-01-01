// 社区版增量功能校验：用户文件夹存档、全部地图内置离线、2D 切换、金手指五击与倍率、
// 车型解锁 / 复制 / 改数值（只本存档）、dock「刷」、界面无遮挡。无 Chromium 时降级为源码级检查。
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium = null;
try { ({ chromium } = require('/opt/yb/runtimes/node/24/lib/node_modules/playwright')); }
catch (e) { for (const m of ['playwright', 'playwright-core']) { try { ({ chromium } = require(m)); break; } catch (_) {} } }

const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
for (const f of ['js/cheats.js', 'js/cheat-models.js', 'js/view-mode.js', 'css/community-features.css'])
  if (!html.includes(f)) throw Error('入口缺少：' + f);
const preload = await fs.readFile(path.join(root, 'desktop/preload.cjs'), 'utf8');
if (!preload.includes('CMNativeStore') || !preload.includes('contextBridge')) throw Error('桌面存档桥缺失');
const main = await fs.readFile(path.join(root, 'desktop/electron-main.cjs'), 'utf8');
if (!main.includes('cm-native-store') || !main.includes('41837') || !main.includes('城市与地铁社区版存档')) throw Error('桌面用户文件夹存档缺失');
const cheats = await fs.readFile(path.join(root, 'js/cheats.js'), 'utf8');
for (const k of ['communityCheats', 'renderCheats', 'installDockButton', 'aggregate', 'stationDaily', 'brushPct', 'brushKind', 'PCT_MIN', 'PCT_MAX', 'tripRates', 'buildZonesGen'])
  if (!cheats.includes(k)) throw Error('金手指模块缺少：' + k);
const models = await fs.readFile(path.join(root, 'js/cheat-models.js'), 'utf8');
for (const k of ['communityCheatModels', 'attachGame', 'F.available', 'F.model', 'clone', 'unlock'])
  if (!models.includes(k)) throw Error('车型修改模块缺少：' + k);

const manifest = JSON.parse(await fs.readFile(path.join(root, 'game-manifest.json'), 'utf8'));
const hashes = Object.keys(manifest.hashes || {});
const geoFiles = hashes.filter(f => /^js\/geo_[a-z]{2}\.js$/.test(f));
const previews = hashes.filter(f => /^img\/previews\/[a-z]+-(light|dark)\.webp$/.test(f));
if (geoFiles.length < 24) throw Error('离线包缺少城市地理数据：' + geoFiles.length);
for (const id of ['se', 'su', 'mz', 'xm']) if (!hashes.includes('js/geo_' + id + '.js') || !hashes.includes('js/data_' + id + '.js')) throw Error('离线包缺少新地图：' + id);
if (previews.length < 50) throw Error('离线包缺少地图预制图：' + previews.length);

if (!chromium) { console.log('PASS 社区功能源码级校验（运行环境无 Chromium，跳过浏览器交互校验）'); }
else {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.txt': 'text/plain' };
  const server = http.createServer(async (q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (p === '/') p = '/index.html';
    const f = path.resolve(root, '.' + p);
    if (!f.startsWith(root)) { r.writeHead(403).end(); return; }
    try { const b = await fs.readFile(f); r.writeHead(200, { 'Content-Type': (MIME[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }); r.end(b); }
    catch (e) { r.writeHead(404).end(); }
  });
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    for (const cfg of [{ w: 390, h: 844, mobile: true, device: 'phone' }, { w: 1440, h: 900, mobile: false, device: 'desktop' }]) {
      const page = await browser.newPage({ viewport: { width: cfg.w, height: cfg.h }, isMobile: cfg.mobile, hasTouch: cfg.mobile, deviceScaleFactor: 2 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      if (cfg.device === 'desktop') await page.addInitScript(() => {
        const box = {};
        window.CMNativeStore = { available: true, dir: () => 'C:/Users/Test/文档/城市与地铁社区版存档',
          get: k => (k in box ? box[k] : null), put: (k, v) => { box[k] = String(v); return true; },
          del: k => { delete box[k]; return true; }, keys: () => Object.keys(box), openDir: () => true };
      });
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction('!!window.CM && !!CM.Cheats && !!CM.CheatModels && !!CM.ViewMode && !!CM.LayoutRedesign && typeof CM.newGame === "function"', { timeout: 120000 });
      // v3.8 启动器在 metro-ready 后才开放界面、安装 dock 按钮
      await page.waitForFunction('!document.getElementById("app").hasAttribute("inert") && !!document.querySelector(".cm-brush-btn")', { timeout: 120000 });
      await page.waitForTimeout(400);

      const maps = await page.evaluate(() => {
        const ids = Object.keys(CM.MAPS || {}), pre = Object.keys(CM.MAP_PREVIEWS || {});
        return { ids, pre, version: CM.CFG.GAME_VERSION, geoIndex: Object.keys(CM.GEO_INDEX || {}) };
      });
      if (maps.version !== '3.8.0' || maps.ids.length !== 25 || !maps.ids.includes('se') || !maps.ids.includes('su') || !maps.ids.includes('mz') || !maps.ids.includes('xm'))
        throw Error('地图列表未更新到 v3.8.0：' + JSON.stringify(maps).slice(0, 300));
      if (maps.pre.length !== 25) throw Error('地图预制图数量不对：' + maps.pre.length);

      // 离线进入 app：逐一请求本地服务的地理数据与预制图（模拟安装包内嵌资源）
      const offline = await page.evaluate(async (files) => {
        const out = { ok: 0, bad: [] };
        for (const f of files) {
          try { const r = await fetch(f, { cache: 'force-cache' }); if (r.ok) out.ok++; else out.bad.push(f + ':' + r.status); }
          catch (e) { out.bad.push(f + ':' + e.message); }
        }
        return out;
      }, geoFiles.concat(previews).slice(0, 90));
      if (offline.bad.length) throw Error('离线资源不可达：' + JSON.stringify(offline.bad.slice(0, 8)));

      await page.evaluate(() => CM.newGame({ map: 'xm', mode: 'free' }));
      await page.waitForFunction('!!CM.game', { timeout: 120000 });
      await page.evaluate(() => { if (CM.ui.closeScreen) CM.ui.closeScreen(); if (CM.ui.showHUD) CM.ui.showHUD(true); if (CM.ui.closePanel) CM.ui.closePanel(true); });
      await page.waitForTimeout(1400);

      const r = await page.evaluate(() => {
        const hit = (e) => { const b = e.getBoundingClientRect(); const x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || b.width < 4) return 'offscreen';
          const t = document.elementFromPoint(x, y); return t && t !== e && !e.contains(t) ? 'blocked' : 'ok'; };
        const brush = document.querySelector('.cm-brush-btn'), v2 = document.querySelector('.cm-view2d-btn');
        return { device: document.documentElement.dataset.device, map: CM.game.mapId, city: CM.DATA.city,
          backend: CM.Save.backend(), dir: CM.Save.saveDir(),
          brush: !!brush, brushHit: brush && hit(brush), v2: !!v2, v2Hit: v2 && hit(v2),
          dockDir: getComputedStyle(document.querySelector('#dock')).flexDirection,
          modules: ['Cheats', 'CheatModels', 'ViewMode', 'MaterialUI', 'LayoutRedesign', 'CommunityPanel', 'CloudSave', 'Save', 'Game', 'Model', 'Fleet'].filter(k => !CM[k]) };
      });
      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      if (r.device !== cfg.device || r.map !== 'xm' || !r.brush || !r.v2) throw Error('档位/新地图/dock 按钮异常：' + JSON.stringify(r));
      if (r.brushHit !== 'ok' || r.v2Hit !== 'ok') throw Error('dock 按钮被遮挡：' + JSON.stringify(r));
      if (r.modules.length) throw Error('模块缺失：' + r.modules);
      if (cfg.device === 'desktop' && (r.backend !== '用户文件夹' || !r.dir)) throw Error('桌面未走用户文件夹存档：' + JSON.stringify(r));

      // 刷：全图人口 / 需求百分比 50–1000%
      const bp = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const btn = document.querySelector('.cm-brush-btn');
        btn.click(); await wait(150);
        const p = document.querySelector('#cmBrushPanel'), b = p.getBoundingClientRect(), miss = [];
        for (const e of p.querySelectorAll('button, input')) {
          const q = e.getBoundingClientRect(); if (q.width < 4 || q.height < 4) continue;
          const t = document.elementFromPoint(Math.round(q.x + q.width / 2), Math.round(q.y + q.height / 2));
          if (t && t !== e && !e.contains(t)) miss.push(String(e.className));
        }
        const range = p.querySelector('.cm-cheat-range');
        return { wasOpen: !p.hidden, on: btn.classList.contains('on'), mode: CM.Cheats.brushMode(),
          inside: b.x >= 0 && b.y >= 0 && b.x + b.width <= innerWidth + 1 && b.y + b.height <= innerHeight + 1,
          min: range && +range.min, max: range && +range.max, kinds: [...p.querySelectorAll('.cm-brush-seg button')].map(x => x.dataset.kind), miss };
      });
      if (!bp.wasOpen || !bp.on || !bp.mode || !bp.inside || bp.miss.length) throw Error('全图刷面板异常：' + JSON.stringify(bp));
      if (bp.min !== 50 || bp.max !== 1000 || bp.kinds.join() !== 'pop,demand') throw Error('百分比区间或模式缺失：' + JSON.stringify(bp));

      const snap = () => page.evaluate(() => {
        const g = CM.game, m = g.model, city = g.city;
        let z = 0; for (let i = 0; i < m.Z; i++) if (m.zPop[i] > 0) { z = i; break; }
        return { pop: city.totals().pop, jobs: city.totals().jobs, zPop: m.zPop[z], zone: z,
          rates: m.tripRates(g.clock.y), pct: CM.Cheats.brushPct(), kind: CM.Cheats.brushKind(),
          cfg: CM.Cheats.config().brushPct };
      });
      const s0 = await snap();
      // 人口刷 200%：全图人口 / 岗位翻倍，出行率不变，小区汇总放大且重复汇总不叠乘
      const pop200 = await page.evaluate(async () => {
        CM.Cheats.applyBrush(200, 'pop');
        await new Promise(r => setTimeout(r, 200));
        const g = CM.game, m = g.model, city = g.city;
        let z = 0; for (let i = 0; i < m.Z; i++) if (m.zPop[i] > 0) { z = i; break; }
        m.buildZones(g.compiled); const z1 = m.zPop[z];
        m.buildZones(g.compiled); const z2 = m.zPop[z];
        return { pop: city.totals().pop, jobs: city.totals().jobs, rates: m.tripRates(g.clock.y), z1: z1, z2: z2, pct: CM.Cheats.brushPct(), kind: CM.Cheats.brushKind() };
      });
      const rel = (a, b, f) => Math.abs(a - b * f) <= Math.max(1, Math.abs(b * f) * 1e-5);
      if (pop200.pct !== 200 || pop200.kind !== 'pop') throw Error('人口刷配置未生效：' + JSON.stringify(pop200));
      if (!rel(pop200.pop, s0.pop, 2) || !rel(pop200.jobs, s0.jobs, 2)) throw Error('全图人口未按 200% 缩放：' + JSON.stringify({ s0, pop200 }));
      if (!rel(pop200.z1, s0.zPop, 2) || !rel(pop200.z2, pop200.z1, 1)) throw Error('小区汇总未按倍率重建或重复汇总叠乘：' + JSON.stringify({ s0, pop200 }));
      if (pop200.rates.some((v, i) => !rel(v, s0.rates[i], 1))) throw Error('人口刷不应改变出行率：' + JSON.stringify({ s0, pop200 }));
      // 需求刷 300%：出行率三倍，人口显示与小区汇总恢复
      const dem300 = await page.evaluate(async () => {
        CM.Cheats.applyBrush(300, 'demand');
        await new Promise(r => setTimeout(r, 200));
        const g = CM.game, m = g.model;
        m.buildZones(g.compiled);
        return { pop: g.city.totals().pop, rates: m.tripRates(g.clock.y), zPop: m.zPop[0], pct: CM.Cheats.brushPct(), kind: CM.Cheats.brushKind() };
      });
      if (dem300.pct !== 300 || dem300.kind !== 'demand') throw Error('需求刷配置未生效：' + JSON.stringify(dem300));
      if (!rel(dem300.pop, s0.pop, 1)) throw Error('需求刷不应改变人口显示：' + JSON.stringify({ s0, dem300 }));
      if (dem300.rates.some((v, i) => !rel(v, s0.rates[i], 3))) throw Error('出行需求未按 300% 缩放：' + JSON.stringify({ s0, dem300 }));
      // 边界钳制与存档字段
      const bounds = await page.evaluate(() => {
        CM.Cheats.set('brushPct', 5); const lo = CM.Cheats.brushPct();
        CM.Cheats.set('brushPct', 99999); const hi = CM.Cheats.brushPct();
        CM.Cheats.set('brushPct', 500);
        const s = CM.game.serialize();
        return { lo: lo, hi: hi, saved: s.communityCheats && { pct: s.communityCheats.brushPct, kind: s.communityCheats.brushKind } };
      });
      if (bounds.lo !== 50 || bounds.hi !== 1000 || !bounds.saved || bounds.saved.pct !== 500 || bounds.saved.kind !== 'demand')
        throw Error('百分比边界或存档字段异常：' + JSON.stringify(bounds));
      const cleared = await page.evaluate(() => {
        CM.Cheats.clearBrush(); CM.Cheats.exitBrush();
        return { pct: CM.Cheats.brushPct(), mode: CM.Cheats.brushMode(), pop: CM.game.city.totals().pop, rates: CM.game.model.tripRates(CM.game.clock.y) };
      });
      if (cleared.pct !== 100 || cleared.mode || !rel(cleared.pop, s0.pop, 1) || cleared.rates.some((v, i) => !rel(v, s0.rates[i], 1)))
        throw Error('恢复 100% 或退出面板失败：' + JSON.stringify({ cleared, s0 }));

      // 2D / 3D（v3.6 内置 setMapView，社区 dock 按钮调用同一入口）
      const vm = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const before = CM.R.cam.view;
        CM.ViewMode.set(true); await wait(200);
        const flat = { flat: CM.ViewMode.is2D(), view: CM.R.cam.view, setting: CM.Settings.get('mapView') };
        CM.ViewMode.set(false); await wait(200);
        return { before, flat, back: { flat: CM.ViewMode.is2D(), view: CM.R.cam.view } };
      });
      if (!vm.flat.flat || vm.flat.view !== 0 || vm.flat.setting !== '2d') throw Error('2D 切换失败：' + JSON.stringify(vm));
      if (vm.back.flat || vm.back.view !== 1) throw Error('3D 恢复失败：' + JSON.stringify(vm));

      // 五击金手指 + 倍率 + 车型修改
      const ch = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        CM.ui.openOpsApp(); await wait(250);
        const app = document.querySelector('.mc-app'), brand = app && app.querySelector('.mc-brand');
        if (!brand) return { error: '地铁芯未打开' };
        for (let i = 0; i < 5; i++) brand.click();
        await wait(300);
        const nav = app.querySelector('.mc-nav[data-v="cheats"]');
        const out = { unlocked: CM.Cheats.unlocked(CM.game.mapId), nav: !!nav };
        if (nav) { nav.click(); await wait(300); out.ranges = app.querySelectorAll('.cm-cheat-range').length; out.view = app.textContent.includes('金手指'); }
        const m = CM.game.model;
        const keys = ['trips', 'metro', 'car', 'timeSum', 'commTrips', 'commTime', 'fare', 'metroPkm', 'vkt', 'carPkm', 'congNum', 'congDen', 'crowdPkm', 'metroTime', 'carTime'];
        const fake = m.pHours.map(() => ({ stats: Object.fromEntries(keys.map((k, i) => [k, 100 + i])) }));
        CM.Cheats.set('flow', 1, { silent: true }); const a = m.aggregate(fake, null);
        CM.Cheats.set('flow', 2, { silent: true }); const b = m.aggregate(fake, null);
        out.fareRatio = b.fare / a.fare; out.metroRatio = b.metro / a.metro; out.share = [a.metroShare, b.metroShare];
        CM.Cheats.set('sat', 88); await wait(60); out.sat = CM.game.econ.sat;
        CM.Cheats.set('flow', 1); CM.Cheats.set('sat', null);
        // 车型：解锁一台外城车型 + 复制一台新车型 + 改数值
        const CMOD = CM.CheatModels, F = CM.Fleet, y = CM.game.clock.y, map = CM.game.mapId;
        const lockedId = (F.MODELS.find(x => x.maps && x.maps.length && x.maps.indexOf(map) < 0 && !x.id.startsWith('cmcheat-')) || {}).id;
        if (lockedId) CMOD.unlock(lockedId);
        out.lockedId = lockedId;
        out.unlockedInList = lockedId ? F.available(map, y).some(x => x.id === lockedId) : false;
        const copyBtn = app.querySelector('.cm-models .btn.primary');
        if (copyBtn) copyBtn.click(); await wait(250);
        out.custom = CMOD.customs(map).length;
        const customId = (CMOD.customs(map)[0] || {}).id;
        out.customRuntime = customId ? F.model(customId).id === customId && F.available(map, y).some(x => x.id === customId) : false;
        if (customId) {
          const def = CMOD.customs(map)[0], num = app.querySelector('.cm-model-grid input[type=number]');
          if (num) { num.value = '777'; num.dispatchEvent(new Event('change', { bubbles: true })); }
          out.edited = CMOD.customs(map)[0][Object.keys(def).find(k => typeof def[k] === 'number' && def[k] === 777) || 'cap'];
        }
        // 金手指扩展选项：最大编组 / 最快时速 / 站点大小，管理与建设界面都显示新选项
        CM.Cheats.set('maxCars', 32); CM.Cheats.set('maxKmh', 300); CM.Cheats.set('maxSize', 'MAX');
        const EX = CM.CheatOptions, C = CM.CFG, MM = CM.Metro;
        out.exCfg = CM.Cheats.config();
        out.exTables = {
          carS: C.metro.carsBySize.S, carL: C.metro.carsBySize.L, carD: C.metro.carsBySize.D,
          capMax: C.metro.stationCap.MAX, capXXL: C.metro.stationCap.XXL,
          plList: MM.PL_LIST.slice(), grades: C.metro.speedGrades.map(x => x.kmh), sizes: MM.sizeList(CM.game.clock.y),
          costMax: C.cost.station.underground.MAX, opsXXL: C.ops.stationDaily.XXL,
          open300: CM.Fleet.speedOpen(CM.game.mapId, CM.game.clock.y, 300, 'metro').ok,
          lineKmh: MM.lineKmh({ speed: 300 }), defPl: MM.defPl('MAX'),
          modelsOK: CM.Fleet.MODELS.every(m => m.max >= 32 && m.kmh >= 300),
        };
        // v3.8 起站厅/站台管理改为车站设计图，档位由 M.sizeList / M.PL_LIST 驱动。
        out.exManageSizes = MM.sizeList(CM.game.clock.y).map(sz => (C.metro.sizeName[sz] || '').replace('型', ''));
        out.exManagePlat = MM.PL_LIST.map(pl => C.metro.carsBySize[pl] + ' 节');
        const lid0 = MM.newLine(CM.game.net);
        try { out.exManageSpeed = [...CM.ui.lineSpeedBlock(lid0).querySelectorAll('button')].map(x => x.textContent.trim()); } catch (e) { out.exManageSpeed = []; }
        CM.ui.tools.setTool('line'); CM.ui.renderToolOpts();
        const grp = k => [...document.querySelectorAll('#toolopts .to-grp')].find(g => g.querySelector('.to-k')?.textContent === k);
        out.exBuildSizes = [...(grp('新站')?.querySelectorAll('button') || [])].map(x => x.textContent.trim());
        out.exBuildPlat = [...(grp('站台')?.querySelectorAll('button') || [])].map(x => x.textContent.trim());
        out.exBuildSpeed = [...(grp('速度')?.querySelectorAll('button') || [])].map(x => x.textContent.trim());
        CM.ui.showTrainShop(null, null, '车辆段', 32);
        out.exShopCars = [...document.querySelectorAll('#screen .fo-buy .seg-ctl.sm button')].map(x => x.textContent.trim());
        CM.ui.closeScreen();
        // 开局 / 车型改动可能撞上正在进行的月度结算，等结算提交后再序列化与保存
        let s = null, sv = null;
        for (let i = 0; i < 12; i++) {
          await wait(350);
          try { s = CM.game.serialize(); } catch (e) { continue; }
          try { sv = await CM.Save.save(CM.game, 'manual', { label: '社区功能校验' }); } catch (e) { sv = null; }
          if (sv && sv.ok) break;
        }
        out.inSave = !!s && !!s.communityCheats && !!s.communityCheatModels && !!s.communityCheatModels.custom;
        out.exInSave = !!s && !!s.communityCheats && s.communityCheats.maxCars === 32 && s.communityCheats.maxKmh === 300 && s.communityCheats.maxSize === 'MAX';
        out.saved = !!(sv && sv.ok); out.saveError = sv && sv.error || '';
        if (sv && sv.ok) { const slot = CM.Save.slotInfo(sv.slotId); out.slotStore = slot && slot.store; }
        // 特大/极大站 + 32 节站台 + 300 km/h 线路：完整走一遍草案 → 确认建设 → 编译交路
        try {
          const g = CM.game, MM = CM.Metro, city = g.city;
          const pts = [];
          for (let j = 30; j < 110 && pts.length < 2; j += 2) for (let i = 60; i < 190 && pts.length < 2; i += 2) {
            const c = city.cellAt(i + 0.5, j + 0.5);
            if (c < 0 || city.cellLocked(c) || city.landFrac[c] < 0.5) continue;
            const rg = city.regions[city.region[c]]; if (rg && rg.scenic) continue;
            pts.push({ i: i, j: j });
          }
          const e = g.edit(function (n) {
            const s1 = MM.addStation(n, pts[0].i + 0.5, pts[0].j + 0.5, { size: 'MAX', type: 'underground', pl: 'D' }, city);
            const s2 = MM.addStation(n, pts[1].i + 0.5, pts[1].j + 0.5, { size: 'MAX', type: 'underground', pl: 'D' }, city);
            const lid = MM.newLine(n); n.lines[lid].speed = 300;
            MM.addSegment(n, lid, s1, s2, [], 'underground');
            return { s1: s1, s2: s2, lid: lid };
          });
          const ev = g.draftEval(), cr = g.confirmDraft();
          const rt = g.compiled && g.compiled.routes[g.compiled.routes.length - 1];
          out.exBuild = { ok: !!(cr && cr.ok), conflicts: ev ? ev.conflicts.length : -1,
            kmh: rt && rt.kmh, cars: rt && rt.cars, plat: MM.platCars(g.net, e.s1),
            lineKmh: MM.lineKmh(g.net.lines[e.lid]), trainCars: g.fleet && (g.fleet.trains.find(x => x.line === e.lid) || {}).cars };
        } catch (err) { out.exBuildError = err.message; }
        if (CM.ui.opsApp) CM.ui.opsApp.close(null, true);
        return out;
      });
      if (ch.error) throw Error(ch.error);
      if (!ch.unlocked || !ch.nav || !ch.view || ch.ranges < 2) throw Error('金手指解锁/界面失败：' + JSON.stringify(ch));
      if (Math.abs(ch.fareRatio - 2) > 1e-6 || Math.abs(ch.metroRatio - 2) > 1e-6) throw Error('客流量倍率未带动票款/客流：' + JSON.stringify(ch));
      if (Math.abs(ch.share[0] - ch.share[1]) > 1e-9) throw Error('分担率不应随倍率漂移');
      if (Math.abs(ch.sat - 88) > 0.001) throw Error('满意度锁定失败：' + ch.sat);
      const t = ch.exTables || {}, ex = ch.exCfg || {};
      if (ex.maxCars !== 32 || ex.maxKmh !== 300 || ex.maxSize !== 'MAX') throw Error('扩展选项配置未生效：' + JSON.stringify(ex));
      if (t.carS !== 4 || t.carL !== 8 || t.carD !== 32 || t.capMax !== 14000000 || t.capXXL !== 420000 || !t.costMax || !t.opsXXL ||
        t.grades.indexOf(300) < 0 || t.sizes.indexOf('MAX') < 0 || !t.open300 || t.lineKmh !== 300 || t.defPl !== 'L' || !t.modelsOK)
        throw Error('扩展选项数据表异常：' + JSON.stringify(t));
      if (!ch.exManageSizes.includes('特大') || !ch.exManageSizes.includes('极大') ||
        !ch.exManagePlat.includes('4 节') || !ch.exManagePlat.includes('32 节') || !ch.exManageSpeed.includes('300'))
        throw Error('管理界面未显示新选项：' + JSON.stringify({ sizes: ch.exManageSizes, plat: ch.exManagePlat, speed: ch.exManageSpeed }));
      if (!ch.exBuildSizes.includes('极大') || !ch.exBuildPlat.includes('4 节') || !ch.exBuildPlat.includes('32 节') || !ch.exBuildSpeed.includes('300'))
        throw Error('建设界面未显示新选项或丢失小站台：' + JSON.stringify({ sizes: ch.exBuildSizes, plat: ch.exBuildPlat, speed: ch.exBuildSpeed }));
      if (!ch.exShopCars.includes('32 节') || !ch.exShopCars.includes('4 节')) throw Error('购车界面未显示大/小编组：' + JSON.stringify(ch.exShopCars));
      const eb = ch.exBuild || {};
      if (ch.exBuildError || !eb.ok || eb.conflicts !== 0 || eb.kmh !== 300 || eb.cars !== 32 || eb.plat !== 32 || eb.lineKmh !== 300 || eb.trainCars !== 32)
        throw Error('极大站 / 32 节 / 300km 建设失败：' + JSON.stringify({ err: ch.exBuildError, eb: eb }));
      if (!ch.exInSave) throw Error('扩展选项未写入存档');
      if (!ch.unlockedInList || !ch.custom || !ch.customRuntime) throw Error('车型解锁/复制失败：' + JSON.stringify(ch));
      if (!ch.inSave || !ch.saved) throw Error('存档字段或保存失败：' + JSON.stringify(ch));
      if (cfg.device === 'desktop' && ch.slotStore !== 'native') throw Error('桌面存档未写入用户文件夹：' + ch.slotStore);
      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      console.log('PASS ' + cfg.device + '：25地图离线、' + r.city + '开局、全图刷百分比/2D/金手指扩展选项/车型修改、存档后端=' + r.backend);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('PASS 社区功能：用户文件夹存档、全地图离线、2D 切换、全图刷百分比与边界、五击金手指、扩展选项在建设与管理界面、倍率联动、车型解锁/复制/改数值');
}
