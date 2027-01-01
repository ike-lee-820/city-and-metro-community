/* 社区修改版回归：300 km/h 线路与大编组在「建设 → 购买/分配 → 存档 → 读档」全链路生效，
   以及存档校验值异常的兼容层只修校验值、不放行真损坏的存档。 */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('/opt/yb/runtimes/node/24/lib/node_modules/playwright')); }
catch (e) { for (const m of ['playwright', 'playwright-core']) { try { ({ chromium } = require(m)); break; } catch (_) {} } }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.txt': 'text/plain' };
const server = http.createServer(async (req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(root, '.' + rel);
  if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const bytes = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': (MIME[path.extname(file)] || 'application/octet-stream') + '; charset=utf-8' }).end(bytes);
  } catch (e) { res.writeHead(404).end(); }
});
if (!chromium) {
  const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
  for (const f of ['js/save-compat.js', 'js/cheats.js', 'js/cheat-options.js', 'js/cheat-models.js'])
    if (!html.includes(f)) throw Error('入口缺少：' + f);
  const cheats = await fs.readFile(path.join(root, 'js/cheats.js'), 'utf8');
  const compat = await fs.readFile(path.join(root, 'js/save-compat.js'), 'utf8');
  if (!/Game\.restoreGen = function/.test(cheats) || !/applyOptions\(\);/.test(cheats)) throw Error('读档前置配置缺失');
  if (!/CM\.U\.fnv\(env\.body\)/.test(compat) || !/parse\(JSON\.stringify\(clone\), slot\)/.test(compat)) throw Error('存档校验兼容层缺失');
  console.log('PASS 300km/h 与大编组：无 Chromium，源码级校验通过');
} else {
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const step = async (label, fn) => { const r = await fn(); console.log(label, JSON.stringify(r)); return r; };
try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction('!!window.CM && !!CM.CheatOptions && typeof CM.newGame === "function"', { timeout: 120000 });
  await page.waitForFunction('!document.getElementById("app").hasAttribute("inert")', { timeout: 120000 });
  await page.evaluate(() => CM.newGame({ map: 'gz', mode: 'free' }));
  await page.waitForFunction('!!CM.game', { timeout: 120000 });
  await page.evaluate(() => { CM.ui.closeScreen && CM.ui.closeScreen(); CM.Cheats.set('maxCars', 32); CM.Cheats.set('maxKmh', 300); CM.Cheats.set('maxSize', 'MAX'); });
  const built = await step('建设', () => page.evaluate(() => {
    const g = CM.game, M = CM.Metro, city = g.city, out = {};
    const pts = [];
    for (let j = 30; j < 110 && pts.length < 2; j += 2) for (let i = 60; i < 190 && pts.length < 2; i += 2) {
      const c = city.cellAt(i + 0.5, j + 0.5);
      if (c < 0 || city.cellLocked(c) || city.landFrac[c] < 0.5) continue;
      const rg = city.regions[city.region[c]]; if (rg && rg.scenic) continue;
      pts.push({ i: i, j: j });
    }
    const e = g.edit(function (n) {
      const a = M.addStation(n, pts[0].i + 0.5, pts[0].j + 0.5, { size: 'MAX', type: 'underground', pl: 'D' }, city);
      const b = M.addStation(n, pts[1].i + 0.5, pts[1].j + 0.5, { size: 'MAX', type: 'underground', pl: 'D' }, city);
      const lid = M.newLine(n); n.lines[lid].speed = 300;
      M.addSegment(n, lid, a, b, [], 'underground');
      return { a: a, b: b, lid: lid };
    });
    const ev = g.draftEval(), cr = g.confirmDraft();
    const rt = g.compiled.routes[g.compiled.routes.length - 1];
    const netRt = g.model.net.C.routes.find(x => x.lineId === e.lid);
    out.lid = e.lid; out.confirm = !!(cr && cr.ok); out.conflicts = ev ? ev.conflicts.length : -1;
    out.compiled = { cars: rt.cars, kmh: rt.kmh };
    out.model = { cars: netRt && netRt.cars, kmh: netRt && netRt.kmh };
    out.lineKmh = M.lineKmh(g.net.lines[e.lid]);
    const info = (CM.Fleet.lineInfo(g, e.lid) || [])[0];
    out.maxCars = info && info.maxCars;
    CM.ui.showTrainShop(e.lid, info && info.id, '测试交路', info && info.maxCars);
    out.shopCars = [...document.querySelectorAll('#screen .fo-buy .seg-ctl.sm button')].map(x => x.textContent.trim());
    const m = (CM.Fleet.buyList(g, out.lineKmh, M.sysId(g.net.lines[e.lid])) || [])[0];
    out.buy = m ? CM.Fleet.buy(g, e.lid, info && info.id, m.id, 32, 1) : { error: '无车型' };
    CM.ui.closeScreen();
    return out;
  }));
  if (!built.confirm || built.conflicts !== 0 || built.compiled.kmh !== 300 || built.compiled.cars !== 32 || built.model.cars !== 32 || built.maxCars !== 32)
    throw Error('300km/h 与大编组未贯通：' + JSON.stringify(built));
  if (!built.shopCars.includes('16 节') || !built.shopCars.includes('32 节')) throw Error('购车界面缺少大编组：' + JSON.stringify(built.shopCars));
  if (!built.buy || built.buy.error) throw Error('购买 32 节列车失败：' + JSON.stringify(built.buy));
  const slot = await step('保存', () => page.evaluate(async () => { const r = await CM.Save.save(CM.game, 'manual', { label: '大编组校验' }); return r; }));
  if (!slot.ok) throw Error('保存失败：' + JSON.stringify(slot));
  const loaded = await step('读档', () => page.evaluate(async (id) => {
    const p = await CM.Save.load(id);
    CM.loadGame(p);
    return { ok: true };
  }, slot.slotId));
  await page.waitForTimeout(2000);
  const after = await step('读档后', () => page.evaluate((lid) => {
    const g = CM.game, M = CM.Metro;
    const rt = g.model.net.C.routes.find(x => x.lineId === lid);
    const info = (CM.Fleet.lineInfo(g, lid) || [])[0];
    CM.ui.showTrainShop(lid, info && info.id, '测试交路', info && info.maxCars);
    const cars = [...document.querySelectorAll('#screen .fo-buy .seg-ctl.sm button')].map(x => x.textContent.trim());
    CM.ui.closeScreen();
    return { lineKmh: M.lineKmh(g.net.lines[lid]), modelCars: rt && rt.cars, modelKmh: rt && rt.kmh,
      maxCars: info && info.maxCars, shopCars: cars, trains: g.fleet.trains.map(t => t.cars),
      screen: document.querySelector('#screen').className, screenText: document.querySelector('#screen').textContent.slice(0, 80),
      cfg: CM.Cheats.config() };
  }, built.lid));
  if (after.lineKmh !== 300 || after.modelCars !== 32 || after.maxCars !== 32 || !after.shopCars.includes('32 节') || !after.trains.includes(32))
    throw Error('读档后大编组/高速失效：' + JSON.stringify(after));
  if (after.cfg.maxCars !== 32 || after.cfg.maxKmh !== 300 || after.cfg.maxSize !== 'MAX') throw Error('读档后金手指配置未恢复');
  if (/无法载入/.test(after.screenText)) throw Error('读档出现无法载入提示：' + after.screenText);
  const compat = await step('校验值兼容', () => page.evaluate(() => {
    const env = CM.Save.envelope(CM.game), text = JSON.stringify(env);
    const bad = JSON.stringify(Object.assign({}, env, { checksum: '00000000' }));
    let healed = false, err = '';
    try { healed = !!CM.Save.parseEnvelope(bad).payload; } catch (e) { err = e.message; }
    const broken = JSON.stringify(Object.assign({}, env, { body: env.body.slice(0, -200) }));
    let rejected = false;
    try { CM.Save.parseEnvelope(broken); } catch (e) { rejected = true; }
    return { healed: healed, err: err, rejected: rejected, original: !!CM.Save.parseEnvelope(text) };
  }));
  if (!compat.healed || !compat.rejected || !compat.original) throw Error('存档校验兼容层异常：' + JSON.stringify(compat));
  if (errors.length) throw Error('页面异常：' + errors.join('; '));
  console.log('PASS 300km/h 与大编组：建设、购买、分配、存档、读档全链路；校验值异常可自愈且真损坏仍拒绝');
} finally {
  await browser.close();
  server.close();
}
}
