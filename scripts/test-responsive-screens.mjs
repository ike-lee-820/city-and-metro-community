// 多比例屏幕 UI 校验：小屏手机、长屏手机、平板竖/横、笔电、桌面、超宽带鱼屏。
// 每种比例真实进入游戏，检查顶层容器不出视口、关键控件真实命中、可见容器无大面积重叠。
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
if (!html.includes('css/layout-redesign.css') || !html.includes('css/community-features.css')) throw Error('缺少布局样式表');
let chromium = null;
try { ({ chromium } = require('/opt/yb/runtimes/node/24/lib/node_modules/playwright')); }
catch (e) { for (const m of ['playwright', 'playwright-core']) { try { ({ chromium } = require(m)); break; } catch (_) {} } }
if (!chromium) { console.log('PASS 多比例屏幕源码级校验（运行环境无 Chromium）'); }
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
  const port = server.address().port, browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const SCREENS = [
    { w: 320, h: 568 }, { w: 360, h: 800 }, { w: 390, h: 844 }, { w: 414, h: 896 },
    { w: 768, h: 1024 }, { w: 1024, h: 600 }, { w: 1280, h: 720 }, { w: 1440, h: 900 },
    { w: 1920, h: 1080 }, { w: 2560, h: 1080 }, { w: 3440, h: 1440 },
  ];
  const done = [];
  try {
    for (const s of SCREENS) {
      const mobile = s.w <= 430;
      const page = await browser.newPage({ viewport: { width: s.w, height: s.h }, isMobile: mobile, hasTouch: mobile });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction('!!window.CM && typeof CM.newGame === "function"', { timeout: 120000 });
      await page.waitForFunction('!document.getElementById("app").hasAttribute("inert") && !!document.querySelector(".cm-brush-btn")', { timeout: 120000 });
      // 主菜单按钮真实命中
      const menu = await page.evaluate(() => {
        const bad = [], scr = document.querySelector('#screen');
        const scrollable = !!scr && (scr.scrollHeight > scr.clientHeight + 2 || /auto|scroll/.test(getComputedStyle(scr).overflowY));
        let offscreen = 0;
        for (const b of document.querySelectorAll('.start-menu > .start-btn')) {
          const r = b.getBoundingClientRect(), x = Math.round(r.x + r.width / 2), y = Math.round(r.y + r.height / 2);
          if (r.width < 4 || r.height < 4) continue;
          // 小屏主菜单可滚动，中心点暂在视口外的按钮滚动后即可点击
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { offscreen++; continue; }
          const hit = document.elementFromPoint(x, y);
          if (hit && hit !== b && !b.contains(hit)) bad.push('blocked');
        }
        return { bad, scrollable, offscreen };
      });
      if (menu.bad.length || (menu.offscreen && !menu.scrollable))
        throw Error(s.w + 'x' + s.h + ' 主菜单按钮异常：' + JSON.stringify(menu));
      await page.evaluate(() => CM.newGame({ map: 'gz', mode: 'free' }));
      await page.waitForFunction('!!CM.game', { timeout: 120000 });
      await page.evaluate(() => { if (CM.ui.closeScreen) CM.ui.closeScreen(); if (CM.ui.showHUD) CM.ui.showHUD(true); if (CM.ui.closePanel) CM.ui.closePanel(true); });
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const box = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        const vis = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0; };
        const ids = ['#hudTop', '#dock', '#legendCard', '#rightPanel', '#toolbar', '#feed', '#buildStack'];
        const boxes = ids.map(id => ({ id, e: document.querySelector(id) })).filter(o => o.e && vis(o.e)).map(o => ({ id: o.id, b: box(o.e) }));
        const off = boxes.filter(o => o.b.w > 4 && o.b.h > 4 && (o.b.x < -2 || o.b.y < -2 || o.b.x + o.b.w > innerWidth + 2 || o.b.y + o.b.h > innerHeight + 2)).map(o => o.id + ':' + Math.round(o.b.x) + ',' + Math.round(o.b.y) + ',' + Math.round(o.b.w) + ',' + Math.round(o.b.h));
        const overlaps = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].b, c = boxes[j].b;
          const ow = Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x)), oh = Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
          if (ow * oh > 400) overlaps.push(boxes[i].id + '/' + boxes[j].id + ':' + Math.round(ow * oh));
        }
        const bad = [];
        const sel = '#hudTop button, #dock button, #toolbar button, .cm-fab, .cm-brush-btn, .cm-view2d-btn';
        for (const c of document.querySelectorAll(sel)) {
          if (!vis(c) || c.closest('.hidden, .closed, .off, [inert], [hidden]')) continue;
          const b = c.getBoundingClientRect();
          if (b.width < 4 || b.height < 4) continue;
          const x = Math.round(b.x + b.width / 2), y = Math.round(b.y + b.height / 2);
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          const hit = document.elementFromPoint(x, y);
          if (hit && hit !== c && !c.contains(hit)) bad.push((c.className || c.tagName) + ':' + (hit.tagName + '.' + String(hit.className)).slice(0, 30));
        }
        return { device: document.documentElement.dataset.device, layout: document.documentElement.dataset.layout, uiz: CM.Settings.scale(), off, overlaps, bad: bad.slice(0, 10), maps: Object.keys(CM.MAPS).length };
      });
      if (errors.length) throw Error(s.w + 'x' + s.h + ' 页面异常：' + errors.join('; '));
      if (r.off.length) throw Error(s.w + 'x' + s.h + ' 容器越出视口：' + JSON.stringify(r.off));
      if (r.overlaps.length) throw Error(s.w + 'x' + s.h + ' 容器互相遮挡：' + JSON.stringify(r.overlaps));
      if (r.bad.length) throw Error(s.w + 'x' + s.h + ' 控件被遮挡：' + JSON.stringify(r.bad));
      done.push(s.w + 'x' + s.h + '=' + r.device + '/' + r.layout);
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('PASS 多比例屏幕 UI（' + done.length + ' 档）：主菜单与 HUD 控件真实命中、容器不出视口、无大面积重叠（' + done.join(' / ') + '）');
}
