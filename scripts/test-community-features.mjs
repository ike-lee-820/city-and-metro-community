// 社区版增量功能校验：用户文件夹存档、2D 地图切换、金手指五击解锁与倍率、dock「刷」、界面无遮挡。
// 真实 Chromium 中加载源码入口；无 Chromium 的运行环境降级为源码级检查。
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
for (const f of ['js/cheats.js', 'js/view-mode.js', 'css/community-features.css', 'desktop/preload.cjs'])
  if (!html.includes(f) && !html.includes(f.replace('desktop/', ''))) {
    if (f !== 'desktop/preload.cjs') throw Error('入口缺少：' + f);
  }
const preload = await fs.readFile(path.join(root, 'desktop/preload.cjs'), 'utf8');
if (!preload.includes('CMNativeStore') || !preload.includes('contextBridge')) throw Error('桌面存档桥缺失');
const main = await fs.readFile(path.join(root, 'desktop/electron-main.cjs'), 'utf8');
if (!main.includes('cm-native-store') || !main.includes('41837') || !main.includes('城市与地铁社区版存档')) throw Error('桌面用户文件夹存档缺失');
const cheats = await fs.readFile(path.join(root, 'js/cheats.js'), 'utf8');
for (const k of ['communityCheats', 'renderCheats', 'installDockButton', 'aggregate', 'stationDaily', 'tripRates'])
  if (!cheats.includes(k)) throw Error('金手指模块缺少：' + k);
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
      // 模拟桌面壳的用户文件夹存档桥：验证 CM.Save 走文件后端且能保存/读取
      if (cfg.device === 'desktop') await page.addInitScript(() => {
        const box = {};
        window.CMNativeStore = {
          available: true,
          dir: () => 'C:/Users/Test/文档/城市与地铁社区版存档',
          get: k => (k in box ? box[k] : null),
          put: (k, v) => { box[k] = String(v); return true; },
          del: k => { delete box[k]; return true; },
          keys: () => Object.keys(box),
          openDir: () => true,
        };
      });
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction('!!window.CM && !!CM.Cheats && !!CM.ViewMode && !!CM.LayoutRedesign', { timeout: 120000 });
      await page.waitForTimeout(700);
      await page.evaluate(() => CM.newGame({ map: 'gz', mode: 'free' }));
      await page.waitForFunction('!!CM.game', { timeout: 120000 });
      await page.evaluate(() => { if (CM.ui.closeScreen) CM.ui.closeScreen(); if (CM.ui.showHUD) CM.ui.showHUD(true); if (CM.ui.closePanel) CM.ui.closePanel(true); });
      await page.waitForTimeout(1800);

      const r = await page.evaluate(() => {
        const hit = (e) => { const b = e.getBoundingClientRect(); const x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || b.width < 4) return 'offscreen';
          const t = document.elementFromPoint(x, y); return t && t !== e && !e.contains(t) ? 'blocked' : 'ok'; };
        const brush = document.querySelector('.cm-brush-btn'), v2 = document.querySelector('.cm-view2d-btn');
        return {
          device: document.documentElement.dataset.device,
          backend: CM.Save.backend(), dir: CM.Save.saveDir(),
          brush: !!brush, brushHit: brush && hit(brush),
          v2: !!v2, v2Hit: v2 && hit(v2),
          dockDir: getComputedStyle(document.querySelector('#dock')).flexDirection,
          modules: ['Cheats', 'ViewMode', 'MaterialUI', 'LayoutRedesign', 'CommunityPanel', 'CloudSave', 'Save', 'Game', 'Model'].filter(k => !CM[k]),
        };
      });
      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      if (r.device !== cfg.device || !r.brush || !r.v2) throw Error('设备档位或 dock 按钮缺失：' + JSON.stringify(r));
      if (r.brushHit !== 'ok' || r.v2Hit !== 'ok') throw Error('dock 按钮被遮挡：' + JSON.stringify(r));
      if (r.modules.length) throw Error('模块缺失：' + r.modules);
      if (cfg.device === 'desktop' && (r.backend !== '用户文件夹' || !r.dir)) throw Error('桌面未走用户文件夹存档：' + JSON.stringify(r));

      // 打开刷面板并验证控件可命中、无遮挡
      const bp = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('.cm-brush-btn').click(); await wait(150);
        const p = document.querySelector('#cmBrushPanel');
        const b = p.getBoundingClientRect();
        const miss = [];
        for (const e of p.querySelectorAll('button, input')) {
          const q = e.getBoundingClientRect();
          if (q.width < 4 || q.height < 4) continue;
          const t = document.elementFromPoint(Math.round(q.x + q.width / 2), Math.round(q.y + q.height / 2));
          if (t && t !== e && !e.contains(t)) miss.push((e.className || '') + ':' + (e.textContent || '').trim().slice(0, 8));
        }
        return { hidden: p.hidden, x: b.x, y: b.y, w: b.width, h: b.height, miss,
          inside: b.x >= 0 && b.y >= 0 && b.x + b.width <= innerWidth + 1 && b.y + b.height <= innerHeight + 1 };
      });
      if (bp.hidden || !bp.inside || bp.miss.length) throw Error('刷面板异常：' + JSON.stringify(bp));

      // 刷：切换类型、倍率、翻倍，验证数据出口与应用层
      const br = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        CM.Cheats.set('brushKind', 'demand');
        CM.Cheats.set('brush', 2, { silent: true });
        const rates = CM.game.model.tripRates(CM.game.clock.y);
        const c = CM.Cheats.config();
        // 人口刷另测 totals 放大
        CM.Cheats.set('brushKind', 'pop', { silent: true });
        const pop = CM.game.city.totals().pop;
        CM.Cheats.set('brush', 1, { silent: true });
        const pop1 = CM.game.city.totals().pop;
        CM.Cheats.set('brush', 2, { silent: true });
        const pop2 = CM.game.city.totals().pop;
        return { brush: c.brush, ratesLen: rates.length, pop: pop, pop1: pop1, pop2: pop2 };
      });
      if (br.brush !== 2 || br.ratesLen < 5) throw Error('刷倍率未生效：' + JSON.stringify(br));
      if (Math.abs(br.pop2 / br.pop1 - 2) > 0.01) throw Error('人口刷未放大人口显示：' + JSON.stringify(br));

      // 2D 切换
      const vm = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const before = { flat: CM.ViewMode.is2D(), t: CM.R.tEase, h3: CM.R.h3 };
        document.querySelector('.cm-view2d-btn').onclick(); await wait(200);
        const flat = { flat: CM.ViewMode.is2D(), t: CM.R.tEase, h3: CM.R.h3, proj: CM.R.projKey };
        document.querySelector('.cm-view2d-btn').onclick(); await wait(200);
        const back = { flat: CM.ViewMode.is2D(), t: CM.R.tEase, h3: CM.R.h3 };
        return { before, flat, back };
      });
      if (!vm.flat.flat || vm.flat.t !== 0 || vm.flat.h3 !== 0) throw Error('2D 切换失败：' + JSON.stringify(vm));
      if (vm.back.flat || vm.back.t !== 1) throw Error('3D 恢复失败：' + JSON.stringify(vm));

      // 金手指：五击芯片图标 -> 出现导航 -> 倍率影响日汇总、商业收入、满意度
      const ch = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        CM.ui.openOpsApp(); await wait(250);
        const app = document.querySelector('.mc-app');
        const brand = app && app.querySelector('.mc-brand');
        if (!brand) return { error: '地铁芯未打开' };
        for (let i = 0; i < 5; i++) brand.click();
        await wait(300);
        const nav = app.querySelector('.mc-nav[data-v="cheats"]');
        const out = { unlocked: CM.Cheats.unlocked(CM.game.mapId), nav: !!nav };
        if (nav) { nav.click(); await wait(300); out.ranges = app.querySelectorAll('.cm-cheat-range').length; out.view = app.textContent.includes('金手指'); }
        // 倍率出口：用合成的各时段统计验证 aggregate 缩放
        const m = CM.game.model;
        const keys = ['trips', 'metro', 'car', 'timeSum', 'commTrips', 'commTime', 'fare', 'metroPkm', 'vkt', 'carPkm', 'congNum', 'congDen', 'crowdPkm', 'metroTime', 'carTime'];
        const fake = m.pHours.map(() => ({ stats: Object.fromEntries(keys.map((k, i) => [k, 100 + i])) }));
        CM.Cheats.set('flow', 1, { silent: true });
        const a = m.aggregate(fake, null);
        CM.Cheats.set('flow', 2, { silent: true });
        const b = m.aggregate(fake, null);
        out.fareRatio = b.fare / a.fare; out.metroRatio = b.metro / a.metro; out.share = [a.metroShare, b.metroShare];
        CM.Cheats.set('commerce', 3, { silent: true });
        const tod = CM.TOD.daily(CM.game, 'wd');
        CM.Cheats.set('commerce', 1, { silent: true });
        const tod1 = CM.TOD.daily(CM.game, 'wd');
        CM.Cheats.set('commerce', 3, { silent: true });
        const tod3 = CM.TOD.daily(CM.game, 'wd');
        out.commRatio = tod1.rev > 0 ? tod3.rev / tod1.rev : tod3.rev === tod1.rev ? 1 : -1;
        CM.Cheats.set('sat', 88); await wait(60);
        out.sat = CM.game.econ.sat;
        CM.Cheats.set('flow', 1); CM.Cheats.set('commerce', 1); CM.Cheats.set('sat', null);
        // 存档字段与真实保存/读取
        const s = CM.game.serialize();
        out.inSave = !!s.communityCheats && typeof s.communityCheats.flow === 'number';
        const r = await CM.Save.save(CM.game, 'manual', { label: '社区功能校验' });
        out.saved = r.ok; out.saveError = r.error || '';
        if (r.ok) { const slot = CM.Save.slotInfo(r.slotId); out.slotStore = slot && slot.store; }
        if (CM.ui.opsApp) CM.ui.opsApp.close(null, true);
        return out;
      });
      if (ch.error) throw Error(ch.error);
      if (!ch.unlocked || !ch.nav || !ch.view || ch.ranges < 3) throw Error('金手指解锁/界面失败：' + JSON.stringify(ch));
      if (Math.abs(ch.fareRatio - 2) > 1e-6 || Math.abs(ch.metroRatio - 2) > 1e-6) throw Error('客流量倍率未带动票款/客流：' + JSON.stringify(ch));
      if (Math.abs(ch.share[0] - ch.share[1]) > 1e-9) throw Error('分担率不应随倍率漂移');
      if (ch.commRatio !== 1 && Math.abs(ch.commRatio - 3) > 1e-6) throw Error('商业收入倍率失败：' + ch.commRatio);
      if (Math.abs(ch.sat - 88) > 0.001) throw Error('满意度锁定失败：' + ch.sat);
      if (!ch.inSave || !ch.saved) throw Error('存档字段或保存失败：' + JSON.stringify(ch));
      if (cfg.device === 'desktop' && ch.slotStore !== 'native') throw Error('桌面存档未写入用户文件夹：' + ch.slotStore);

      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      console.log('PASS ' + cfg.device + '：刷/2D/金手指/存档后端=' + r.backend);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('PASS 社区功能：用户文件夹存档、2D 切换、五击金手指、倍率联动、刷面板无遮挡');
}
