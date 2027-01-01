// 手机 + 电脑两套独立布局的完整校验：真实游戏界面下检查玩法入口、拓扑差异与遮挡。
// 遮挡判定使用 elementFromPoint 做真实命中测试，而不是只比较矩形。
// 运行环境无 Chromium 时降级为源码级校验，不阻断 CI 构建。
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

// 源码级：布局表必须存在并定义两套拓扑，入口必须引入
const css = await fs.readFile(path.join(root, 'css/layout-redesign.css'), 'utf8');
const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
if (!html.includes('css/layout-redesign.css') || !html.includes('js/layout-redesign.js')) throw Error('入口未引入重排布局');
for (const key of ['data-device="desktop"', 'data-device="phone"', 'data-device="tablet"', '--lay-rail-w', '--lay-nav-h', '--lay-drawer-w', '--lay-side-w', '--lay-sheet-radius', 'flex-direction: row !important', 'flex-direction: column'])
  if (!css.includes(key)) throw Error('布局表缺少关键规则：' + key);

if (!chromium) {
  console.log('PASS 两套布局源码级校验（运行环境无 Chromium，跳过浏览器交互校验）');
  server.close();
} else {
  await new Promise(res => server.listen(0, '127.0.0.1', res));
  const port = server.address().port;
  const browser = await chromium.launch({ executablePath: '/usr/local/bin/chromium', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const summary = [];
  try {
    for (const cfg of [
      { w: 390, h: 844, mobile: true, expectDevice: 'phone', expectLayout: 'bottom-nav', expectSlot: 'toolbar', expectDock: 'row' },
      { w: 1440, h: 900, mobile: false, expectDevice: 'desktop', expectLayout: 'nav-rail', expectSlot: 'dock', expectDock: 'column' },
    ]) {
      const page = await browser.newPage({ viewport: { width: cfg.w, height: cfg.h }, isMobile: cfg.mobile, hasTouch: cfg.mobile, deviceScaleFactor: 2 });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction('!!window.CM && !!CM.LayoutRedesign && !!CM.MaterialUI && !!CM.CommunityPanel', { timeout: 120000 });
      await page.waitForTimeout(800);

      // 主菜单：身份标识与云存档入口必须在菜单内部
      const menu = await page.evaluate(() => ({
        badge: !!document.querySelector('.start-menu .cm-menu-badge'),
        cloud: !!document.querySelector('.start-menu .cm-cloud-entry'),
        buttons: document.querySelectorAll('.start-menu > .start-btn').length,
      }));
      if (!menu.badge || !menu.cloud || menu.buttons < 5) throw Error('主菜单入口缺失 ' + JSON.stringify(menu));

      // 真正进入游戏并关闭开局简报，让 HUD 与两套布局完全生效
      await page.evaluate(() => CM.newGame({ map: 'gz', mode: 'free' }));
      await page.waitForFunction('!!CM.game && !!document.querySelector("#dock") && !document.querySelector("#dock").classList.contains("hidden")', { timeout: 90000 });
      await page.evaluate(() => {
        if (CM.ui.closeScreen) CM.ui.closeScreen();
        if (CM.ui.showHUD) CM.ui.showHUD(true);
        if (CM.ui.closePanel) CM.ui.closePanel(true);
      });
      await page.waitForTimeout(5200); // 等开局提示 toast 淡出

      const r = await page.evaluate(() => {
        const box = e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
        const vis = e => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0; };
        // 祖先链不可交互的控件不计入（隐藏 / 收起 / inert / pointer-events none）
        const interactive = e => {
          // 容器常用 pointer-events:none + 子元素 auto 恢复命中，故只排除隐藏/收起/inert 的祖先链；
          // 控件自身必须可接收指针事件。真实遮挡以下方 elementFromPoint 为准。
          if (!vis(e) || getComputedStyle(e).pointerEvents === 'none') return false;
          return !e.closest('.hidden, .closed, .off, [inert], [hidden]');
        };
        const all = [...document.querySelectorAll('#app button, #app input, #app select, #app [role="button"]')];
        const controls = all.filter(interactive);
        // elementFromPoint 真实遮挡检测
        const blocked = [];
        for (const c of controls) {
          const b = c.getBoundingClientRect();
          if (b.width < 4 || b.height < 4) continue;
          const cx = Math.round(b.x + b.width / 2), cy = Math.round(b.y + b.height / 2);
          if (cx < 0 || cy < 0 || cx >= innerWidth || cy >= innerHeight) continue;
          const hit = document.elementFromPoint(cx, cy);
          if (hit && hit !== c && !c.contains(hit))
            blocked.push({ el: (c.className || c.tagName).toString().slice(0, 30), txt: (c.textContent || '').trim().slice(0, 14), hit: (hit.tagName + '.' + (hit.className || '')).slice(0, 40) });
        }
        // 可见顶层容器两两重叠面积
        // #feed 是 pointer-events:none 的瞬时消息流（z-index 随地铁芯变化），允许浮在静态槽位之上；
        // 交互遮挡由上面的 elementFromPoint 真实命中检测负责，容器面积检测只看常驻布局槽位。
        const ids = ['#hudTop', '#dock', '#legendCard', '#rightPanel', '#toolbar', '#buildStack'];
        const boxes = ids.map(id => ({ id, e: document.querySelector(id) })).filter(o => o.e && vis(o.e)).map(o => ({ id: o.id, b: box(o.e) }));
        const overlaps = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].b, c = boxes[j].b;
          const ow = Math.max(0, Math.min(a.x + a.w, c.x + c.w) - Math.max(a.x, c.x));
          const oh = Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
          const area = ow * oh;
          if (area > 400) overlaps.push({ a: boxes[i].id, b: boxes[j].id, area: Math.round(area) });
        }
        const offscreen = boxes.filter(o => o.b.w > 4 && o.b.h > 4 && (o.b.x + o.b.w < 0 || o.b.y + o.b.h < 0 || o.b.x > innerWidth || o.b.y > innerHeight)).map(o => o.id);
        const dock = document.querySelector('#dock'), toolbar = document.querySelector('#toolbar');
        const panel = document.querySelector('.cm-panel'), right = document.querySelector('#rightPanel');
        return {
          device: document.documentElement.dataset.device,
          layout: document.documentElement.dataset.layout,
          uiz: CM.Settings && CM.Settings.scale ? CM.Settings.scale() : 1,
          dockDir: getComputedStyle(dock).flexDirection,
          dockBox: box(dock), toolbarBox: box(toolbar), panelBox: box(panel), rightBox: box(right),
          fabSlot: document.querySelector('.cm-fab').parentElement.id,
          controls: controls.length, blocked: blocked.slice(0, 20), overlaps, offscreen,
          emoji: /[\u{1F000}-\u{1FAFF}\u2600-\u26FF\uFE0F]/u.test(document.body.innerText || ''),
          blur: [...document.querySelectorAll('.glass, .cm-panel, #screen, #rightPanel')].some(e => { const v = getComputedStyle(e).backdropFilter; return v && v !== 'none'; }),
          mdPrimary: getComputedStyle(document.documentElement).getPropertyValue('--md-primary').trim(),
          sheets: [...document.styleSheets].map(s => s.href || '').filter(Boolean).map(h => h.split('/').pop().split('?')[0]),
          modules: ['Model', 'Game', 'UI', 'Tools', 'Save', 'Settings', 'Metro', 'City', 'Economy', 'SkimPool', 'OdPool', 'CarPool', 'RoadKernel', 'SkimKernel', 'CloudSave', 'CommunityPanel', 'OfflineRuntime', 'I18n', 'DeviceProfile', 'DisplayPerf', 'BackgroundRuntime', 'FrameGovernor', 'MaterialUI', 'LayoutRedesign'].filter(k => !CM[k]),
          maps: Object.keys(CM.MAPS || {}).length,
          tbtns: Object.keys(CM.ui.tbtns || {}).length,
          toolActs: [...document.querySelectorAll('#toolbar .tbtn')].map(b => b.dataset.act),
          dockBtns: document.querySelectorAll('#dock .dockbtn').length,
          zoomBtns: document.querySelectorAll('#zoomCtl button').length,
          topPills: document.querySelectorAll('#hudTop .pill').length,
          hud: ['hudTop', 'dock', 'toolbar', 'rightPanel', 'zoomCtl', 'legendCard', 'feed', 'buildStack', 'screen'].filter(id => !document.getElementById(id)),
          uiFns: ['openPage', 'showSaveManager', 'showMapSelect', 'showStart', 'showSettings', 'toggleLayerPanel', 'renderToolOpts', 'toggleMetricsMore', 'openNetMap', 'openStats'].filter(k => typeof CM.ui[k] !== 'function'),
        };
      });

      if (errors.length) throw Error('页面异常：' + errors.join('; '));
      if (r.device !== cfg.expectDevice || r.layout !== cfg.expectLayout) throw Error('档位/布局不匹配 ' + r.device + '/' + r.layout);
      if (r.dockDir !== cfg.expectDock) throw Error('导航轨方向不对：' + r.dockDir);
      if (r.fabSlot !== cfg.expectSlot) throw Error('社区入口槽位不对：' + r.fabSlot);
      if (!r.sheets.includes('layout-redesign.css') || !r.sheets.includes('material.css')) throw Error('样式表未加载：' + r.sheets);
      if (r.blocked.length) throw Error('控件被遮挡：' + JSON.stringify(r.blocked));
      if (r.overlaps.length) throw Error('顶层容器互相遮挡：' + JSON.stringify(r.overlaps));
      if (r.offscreen.length) throw Error('容器被移出视口：' + r.offscreen);
      if (r.emoji) throw Error('界面含 emoji');
      if (r.blur) throw Error('仍存在昂贵毛玻璃');
      if (!r.mdPrimary) throw Error('MD3 令牌未生效');
      if (r.hud.length) throw Error('HUD 容器缺失：' + r.hud);
      if (r.modules.length) throw Error('玩法模块缺失：' + r.modules);
      if (r.uiFns.length) throw Error('UI 入口函数缺失：' + r.uiFns);
      if (r.maps < 25) throw Error('地图数据缺失：' + r.maps);
      if (r.tbtns < 10 || r.toolActs.length < 5 || r.dockBtns < 3 || r.zoomBtns < 2 || r.topPills < 3) throw Error('玩法控件缺失：' + JSON.stringify({ tbtns: r.tbtns, tools: r.toolActs, dock: r.dockBtns, zoom: r.zoomBtns, pills: r.topPills }));
      if (r.controls < 20) throw Error('可交互控件过少：' + r.controls);

      // 拓扑差异断言：手机底部导航接近全宽，电脑浮动工具栏较窄且居中（按 --uiz 折算 CSS 像素）
      const k = r.uiz || 1;
      if (cfg.expectDevice === 'phone') {
        if (r.toolbarBox.w < cfg.w * 0.85 * k) throw Error('手机底部导航未铺满：' + r.toolbarBox.w);
        if (r.dockBox.h > 70 * k) throw Error('手机图层条不是横向 chip 条：' + r.dockBox.h);
      } else {
        if (r.toolbarBox.w > cfg.w * 0.45 * k) throw Error('电脑浮动工具栏过宽');
        if (r.dockBox.w > 100 || r.dockBox.h < 300) throw Error('电脑导航轨形态不对');
      }

      // 社区面板形态：打开后实测（手机底部抽屉 / 电脑右侧抽屉），并验证面板内控件可命中
      const sheet = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        document.querySelector('.cm-fab').click(); await wait(200);
        const p = document.querySelector('.cm-panel'), b = p.getBoundingClientRect();
        const btns = [...p.querySelectorAll('button, input')];
        const body = p.querySelector('.cm-body').getBoundingClientRect();
        const miss = [];
        for (const c of btns) {
          const q = c.getBoundingClientRect();
          if (q.width < 4 || q.height < 4) continue;
          const cx = Math.round(q.x + q.width / 2), cy = Math.round(q.y + q.height / 2);
          // 滚动容器内被裁掉的控件不算遮挡（滚动即可触达）
          if (cy < body.top || cy > body.bottom || cx < body.left || cx > body.right) continue;
          const hit = document.elementFromPoint(cx, cy);
          if (hit && hit !== c && !c.contains(hit)) miss.push((c.className || '') + ':' + (c.textContent || '').trim().slice(0, 10));
        }
        return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom, radius: getComputedStyle(p).borderTopLeftRadius, hidden: p.hidden, miss };
      });
      if (sheet.hidden || sheet.w < 100 * k || sheet.miss.length) throw Error('社区面板打开异常：' + JSON.stringify(sheet));
      if (cfg.expectDevice === 'phone') {
        if (sheet.w < cfg.w * 0.8 * k) throw Error('手机社区面板不是底部抽屉：' + sheet.w);
        if (parseFloat(sheet.radius) < 20) throw Error('手机面板缺少 bottom sheet 圆角');
        await page.evaluate(() => document.querySelector('.cm-head .cm-close').click());
      } else {
        if (sheet.x < cfg.w * 0.55 * k) throw Error('电脑社区面板不是右侧抽屉：' + sheet.x);
        await page.evaluate(() => document.querySelector('.cm-head .cm-close').click());
      }
      await page.waitForTimeout(150);

      // 交互验证：云存档、图层、建设工具、页面入口确实可用
      const act = await page.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const out = {};
        document.querySelector('.cm-fab').click(); await wait(120);
        out.cloudPanel = !document.querySelector('.cm-panel').hidden;
        document.querySelector('.cm-head .cm-close').click(); await wait(120);
        if (CM.ui.toggleLayerPanel) CM.ui.toggleLayerPanel(true); await wait(200);
        out.layerPanel = !!document.querySelector('#layerPanel') && !document.querySelector('#layerPanel').classList.contains('hidden');
        if (CM.ui.toggleLayerPanel) CM.ui.toggleLayerPanel(false); await wait(120);
        const line = document.querySelector('#toolbar .tbtn[data-act="tool.line"]');
        if (line) line.click(); await wait(150);
        out.tool = CM.ui.tools.tool;
        CM.ui.openPage('tasks'); await wait(250);
        out.page = !document.querySelector('#rightPanel').classList.contains('closed');
        return out;
      });
      if (!act.cloudPanel || !act.layerPanel || act.tool !== 'line' || !act.page)
        throw Error('玩法入口交互失败：' + JSON.stringify(act));

      summary.push(cfg.expectDevice + '=' + cfg.expectLayout + '(控件' + r.controls + '/地图' + r.maps + '/工具' + r.toolActs.length + ')');
      await page.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log('PASS 手机/电脑两套布局彻底重排：玩法齐全、真实命中无遮挡、拓扑独立、无 emoji、无毛玻璃（' + summary.join(' / ') + '）');
}
