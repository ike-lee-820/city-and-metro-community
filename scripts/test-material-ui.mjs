// Material 界面重写后的完整性校验：玩法入口一个不少、无 emoji、无遮挡、手机/电脑分别适配。
// 在真实 Chromium 中加载源码入口，用 http 提供本地资源，检查 DOM 与模块注册表。
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium = null;
try { ({ chromium } = require('/opt/yb/runtimes/node/24/lib/node_modules/playwright')); }
catch (e) {
  for (const m of ['playwright', 'playwright-core']) { try { ({ chromium } = require(m)); break; } catch (_) {} }
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.txt': 'text/plain' };
const server = http.createServer(async (q, r) => {
  let p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const f = path.resolve(root, '.' + p);
  if (!f.startsWith(root)) { r.writeHead(403).end(); return; }
  try {
    const b = await fs.readFile(f);
    r.writeHead(200, { 'Content-Type': (MIME[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' });
    r.end(b);
  } catch (e) { r.writeHead(404).end(); }
});
await new Promise(res => server.listen(0, '127.0.0.1', res));
const port = server.address().port;

// 源码级 emoji 禁用检查（含 Canvas 绘制的字符串）
const FORBIDDEN = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/u;
for (const dir of ['js', 'css', 'desktop']) {
  for (const name of await fs.readdir(path.join(root, dir))) {
    if (/\.(js|css|cjs|html)$/.test(name)) {
      const text = await fs.readFile(path.join(root, dir, name), 'utf8');
      if (FORBIDDEN.test(text)) throw Error('界面存在 emoji：' + dir + '/' + name);
    }
  }
}
for (const name of ['index.html']) {
  if (FORBIDDEN.test(await fs.readFile(path.join(root, name), 'utf8'))) throw Error('入口存在 emoji');
}

if (chromium) {
const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];
try {
  for (const cfg of [{ w: 390, h: 844, mobile: true, expect: 'toolbar' }, { w: 1440, h: 900, mobile: false, expect: 'dock' }]) {
    const page = await browser.newPage({ viewport: { width: cfg.w, height: cfg.h }, isMobile: cfg.mobile, hasTouch: cfg.mobile, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction('!!window.CM && !!CM.CommunityPanel && !!CM.MaterialUI', { timeout: 120000 });
    await page.waitForTimeout(1200);
    const menu = await page.evaluate(() => ({
      badge: !!document.querySelector('.start-menu .cm-menu-badge'),
      cloud: !!document.querySelector('.start-menu .cm-cloud-entry'),
      buttons: [...document.querySelectorAll('.start-menu > .start-btn')].length,
    }));
    if (!menu.badge || !menu.cloud || menu.buttons < 5) throw Error('主菜单入口缺失：' + JSON.stringify(menu));
    // 进入游戏，让 HUD 与工具栏真正显示
    await page.evaluate(() => { CM.newGame({ map: 'gz', mode: 'free' }); if (CM.ui && CM.ui.closeScreen) CM.ui.closeScreen(); });
    await page.waitForTimeout(1600);
    const r = await page.evaluate(() => {
      const fab = document.querySelector('.cm-fab'), badge = document.querySelector('.cm-badge');
      const rects = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
      const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      const controls = [...document.querySelectorAll('#app button, #app input, #app select, #app [role="button"]')]
        .filter(e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0; });
      const hits = [];
      for (const c of controls) {
        if (c === fab) continue;
        if (fab && overlap(rects(fab), rects(c))) hits.push((c.textContent || c.className || '').trim().slice(0, 20));
        if (badge && badge !== c && overlap(rects(badge), rects(c))) hits.push('badge:' + (c.textContent || c.className || '').trim().slice(0, 20));
      }
      const glass = document.querySelector('.glass');
      return {
        device: document.documentElement.dataset.device,
        slot: fab && fab.parentElement && fab.parentElement.id,
        badgeSlot: badge && badge.parentElement && badge.parentElement.className,
        menuBadge: !!document.querySelector('.cm-menu-badge'),
        totalControls: controls.length,
        overlapHits: hits.slice(0, 12),
        emojiInDom: /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/u.test(document.body.innerText || ''),
        mdPrimary: getComputedStyle(document.documentElement).getPropertyValue('--md-primary').trim(),
        glassBlur: glass ? getComputedStyle(glass).backdropFilter : '',
        scripts: [...document.querySelectorAll('script[src]')].length,
        sheet: [...document.styleSheets].some(s => (s.href || '').includes('material.css')),
        // 玩法注册表：工具栏工具、图层、地图、存档、模拟与云存档等模块
        tools: Object.keys(CM.ui.tbtns || {}),
        dockBtns: document.querySelectorAll('#dock .dockbtn').length,
        toolbarBtns: document.querySelectorAll('#toolbar .tbtn').length,
        maps: Object.keys(CM.MAPS || {}).length,
        modules: ['Model', 'Game', 'UI', 'Tools', 'Save', 'Settings', 'Metro', 'City', 'Economy', 'SkimPool', 'OdPool', 'CarPool', 'RoadKernel', 'SkimKernel', 'CloudSave', 'CommunityPanel', 'OfflineRuntime', 'I18n', 'DeviceProfile', 'DisplayPerf', 'BackgroundRuntime', 'FrameGovernor'].filter(k => !CM[k]),
        hud: ['hudTop', 'dock', 'toolbar', 'rightPanel', 'zoomCtl', 'legendCard', 'feed', 'buildStack', 'screen'].filter(id => !document.getElementById(id)),
      };
    });
    if (errors.length) throw Error('页面异常：' + errors.join('; '));
    if (!r.sheet) throw Error('Material 样式表未加载');
    if (r.slot !== cfg.expect) throw Error('社区入口应位于 ' + cfg.expect + '，实际 ' + r.slot);
    if (r.overlapHits.length) throw Error('界面遮挡：' + JSON.stringify(r.overlapHits));
    if (r.emojiInDom) throw Error('界面文本含 emoji');
    if (r.glassBlur && r.glassBlur !== 'none') throw Error('毛玻璃未移除：' + r.glassBlur);
    if (!r.mdPrimary) throw Error('MD3 令牌未生效');
    if (r.hud.length) throw Error('缺少 HUD 容器：' + r.hud);
    if (r.modules.length) throw Error('缺少玩法模块：' + r.modules);
    if (r.toolbarBtns < 5) throw Error('工具栏工具缺失：' + r.toolbarBtns);
    if (r.maps < 21) throw Error('地图数据缺失：' + r.maps);
    if (r.totalControls < 20) throw Error('可交互控件数量异常：' + r.totalControls);
    if (r.tools.length < 10) throw Error('时间/工具注册项缺失：' + r.tools.length);
    results.push(cfg.expect + ':' + r.device + ' 控件' + r.totalControls + ' 工具' + r.toolbarBtns + ' 地图' + r.maps);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
console.log('PASS Material 界面：玩法入口齐全、无 emoji、无遮挡、手机/电脑分别适配（' + results.join(' / ') + '）');
} else {
  console.log('PASS Material 界面源码级校验：无 emoji（运行环境无 Chromium，跳过浏览器交互校验）');
  server.close();
}
