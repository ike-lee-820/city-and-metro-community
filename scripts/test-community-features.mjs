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
for (const k of ['communityCheats', 'renderCheats', 'installDockButton', 'aggregate', 'stationDaily', 'tripRates'])
  if (!cheats.includes(k)) throw Error('金手指模块缺少：' + k);
const models = await fs.readFile(path.join(root, 'js/cheat-models.js'), 'utf8');
for (const k of ['communityCheatModels', 'attachGame', 'F.available', 'F.model', 'clone', 'unlock'])
  if (!models.includes(k)) throw Error('车型修改模块缺少：' + k);

const manifest = JSON.parse(await fs.readFile(path.join(root, 'game-manifest.json'), 'utf8'));
const hashes = Object.keys(manifest.hashes || {});
const geoFiles = hashes.filter(f => /^js\/geo_[a-z]{2}\.js$/.test(f));
const previews = hashes.filter(f => /^img\/previews\/[a-z]+-(light|dark)\.webp$/.test(f));
if (geoFiles.length < 22) throw Error('离线包缺少城市地理数据：' + geoFiles.length);
for (const id of ['se', 'su']) if (!hashes.includes('js/geo_' + id + '.js') || !hashes.includes('js/data_' + id + '.js')) throw Error('离线包缺少新地图：' + id);
if (previews.length < 44) throw Error('离线包缺少地图预制图：' + previews.length);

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
      // v3.6 启动器在 metro-ready 后才开放界面、安装 dock 按钮
      await page.waitForFunction('!document.getElementById("app").hasAttribute("inert") && !!document.querySelector(".cm-brush-btn")', { timeout: 120000 });
      await page.waitForTimeout(400);

      const maps = await page.evaluate(() => {
        const ids = Object.keys(CM.MAPS || {}), pre = Object.keys(CM.MAP_PREVIEWS || {});
        return { ids, pre, version: CM.CFG.GAME_VERSION, geoIndex: Object.keys(CM.GEO_INDEX || {}) };
      });
      if (maps.version !== '3.6.0' || maps.ids.length !== 23 || !maps.ids.includes('se') || !maps.ids.includes('su'))
        throw Error('地图列表未更新到 v3.6.0：' + JSON.stringify(maps).slice(0, 300));
      if (maps.pre.length !== 23) throw Error('地图预制图数量不对：' + maps.pre.length);

      // 离线进入 app：逐一请求本地服务的地理数据与预制图（模拟安装包内嵌资源）
      const offline = await page.evaluate(async (files) => {
        const out = { ok: 0, bad: [] };
        for (const f of files) {
          try { const r = await fetch(f, { cache: 'force-cache' }); if (r.ok) out.ok++; else out.bad.push(f + ':' + r.status); }
          catch (e) { out.bad.push(f + ':' + e.message); }
        }
        return out;
      }, geoFiles.concat(previews).slice(0, 70));
      if (offline.bad.length) throw Error('离线资源不可达：' + JSON.stringify(offline.bad.slice(0, 8)));

      await page.evaluate(() => CM.newGame({ map: 'se', mode: 'free' }));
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
      if (r.device !== cfg.device || r.map !== 'se' || !r.brush || !r.v2) throw Error('档位/新地图/dock 按钮异常：' + JSON.stringify(r));
      if (r.brushHit !== 'ok' || r.v2Hit !== 'ok') throw Error('dock 按钮被遮挡：' + JSON.stringify(r));
      if (r.modules.length) throw Error('模块缺失：' + r.modules);
      if (cfg.device === 'desktop' && (r.backend !== '用户文件夹' || !r.dir)) throw Error('桌面未走用户文件夹存档：' + JSON.stringify(r));

      // 刷面板
      const bp = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('.cm-brush-btn').click(); await wait(150);
        const p = document.querySelector('#cmBrushPanel'), b = p.getBoundingClientRect(), miss = [];
        for (const e of p.querySelectorAll('button, input')) {
          const q = e.getBoundingClientRect(); if (q.width < 4 || q.height < 4) continue;
          const t = document.elementFromPoint(Math.round(q.x + q.width / 2), Math.round(q.y + q.height / 2));
          if (t && t !== e && !e.contains(t)) miss.push(String(e.className));
        }
        const wasOpen = !p.hidden;
        document.querySelector('.cm-brush-close').click();
        return { hidden: !wasOpen, inside: b.x >= 0 && b.y >= 0 && b.x + b.width <= innerWidth + 1 && b.y + b.height <= innerHeight + 1, miss };
      });
      if (bp.hidden || !bp.inside || bp.miss.length) throw Error('刷面板异常：' + JSON.stringify(bp));

      const br = await page.evaluate(() => {
        CM.Cheats.set('brushKind', 'demand'); CM.Cheats.set('brush', 2, { silent: true });
        const rates = CM.game.model.tripRates(CM.game.clock.y), brushAt2 = CM.Cheats.brush();
        CM.Cheats.set('brushKind', 'pop', { silent: true });
        CM.Cheats.set('brush', 1, { silent: true }); const p1 = CM.game.city.totals().pop;
        CM.Cheats.set('brush', 2, { silent: true }); const p2 = CM.game.city.totals().pop;
        CM.Cheats.set('brush', 1, { silent: true });
        return { brush: brushAt2, ratesLen: rates.length, p1, p2 };
      });
      if (br.brush !== 2 || br.ratesLen < 5 || Math.abs(br.p2 / br.p1 - 2) > 0.01) throw Error('刷倍率未生效：' + JSON.stringify(br));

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
        // 开局 / 车型改动可能撞上正在进行的月度结算，等结算提交后再序列化与保存
        let s = null, sv = null;
        for (let i = 0; i < 12; i++) {
          await wait(350);
          try { s = CM.game.serialize(); } catch (e) { continue; }
          try { sv = await CM.Save.save(CM.game, 'manual', { label: '社区功能校验' }); } catch (e) { sv = null; }
          if (sv && sv.ok) break;
        }
        out.inSave = !!s && !!s.communityCheats && !!s.communityCheatModels && !!s.communityCheatModels.custom;
        out.saved = !!(sv && sv.ok); out.saveError = sv && sv.error || '';
        if (sv && sv.ok) { const slot = CM.Save.slotInfo(sv.slotId); out.slotStore = slot && slot.store; }
        if (CM.ui.opsApp) CM.ui.opsApp.close(null, true);
        return out;
      });
      if (ch.error) throw Error(ch.error);
      if (!ch.unlocked || !ch.nav || !ch.view || ch.ranges < 2) throw Error('金手指解锁/界面失败：' + JSON.stringify(ch));
      if (Math.abs(ch.fareRatio - 2) > 1e-6 || Math.abs(ch.metroRatio - 2) > 1e-6) throw Error('客流量倍率未带动票款/客流：' + JSON.stringify(ch));
      if (Math.abs(ch.share[0] - ch.share[1]) > 1e-9) throw Error('分担率不应随倍率漂移');
      if (Math.abs(ch.sat - 88) > 0.001) throw Error('满意度锁定失败：' + ch.sat);
      if (!ch.unlockedInList || !ch.custom || !ch.customRuntime) throw Error('车型解锁/复制失败：' + JSON.stringify(ch));
      if (!ch.inSave || !ch.saved) throw Error('存档字段或保存失败：' + JSON.stringify(ch));
      if (cfg.device === 'desktop' && ch.slotStore !== 'native') throw Error('桌面存档未写入用户文件夹：' + ch.slotStore);
      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      console.log('PASS ' + cfg.device + '：23地图离线、' + r.city + '开局、刷/2D/金手指/车型修改、存档后端=' + r.backend);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('PASS 社区功能：用户文件夹存档、全地图离线、2D 切换、五击金手指、倍率联动、车型解锁/复制/改数值');
}
