'use strict';
/* 社区改版 · Windows 桌面壳
   不改动游戏任何逻辑：主进程只在 127.0.0.1 起一个本地静态服务，把随包内嵌的 dist 提供给窗口。
   这样 fetch、Web Worker、WASM 与 Service Worker 都按浏览器标准工作，全部计算留在客户端，无外网数据请求。
   关闭窗口时隐藏到系统托盘继续运行（模拟、自动存档与云同步不中断），托盘菜单可恢复或退出。 */

const { app, BrowserWindow, shell, Tray, Menu, nativeImage } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', 'dist');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

function serve(req, res) {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
  catch (e) { res.writeHead(400).end(); return; }
  if (pathname === '/') pathname = '/index.html';
  const file = path.resolve(ROOT, '.' + pathname);
  if (!file.startsWith(ROOT + path.sep) && file !== ROOT) { res.writeHead(403).end(); return; }
  fs.readFile(file, (err, bytes) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found'); return; }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(bytes);
  });
}

function listen() {
  return new Promise((resolve, reject) => {
    const server = http.createServer(serve);
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

let localServer = null, win = null, tray = null, quitting = false;

// 单实例：重复启动只恢复已有窗口，避免多个后台进程重复跑模拟。
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

function showWindow() {
  if (!win) return;
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

function createTray() {
  try {
    const iconPath = path.join(ROOT, 'img', 'favicon.png');
    const icon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip('城市与地铁 · 社区修改版（后台运行中）');
    const menu = Menu.buildFromTemplate([
      { label: '显示游戏窗口', click: showWindow },
      { label: '后台运行说明', enabled: false },
      { type: 'separator' },
      { label: '退出', click: () => { quitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu);
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
  } catch (err) { console.warn('系统托盘不可用，关闭窗口仍会保持进程', err); }
}

function createWindow(port) {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    title: '城市与地铁 · 社区修改版',
    backgroundColor: '#eaf1f7',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.setMenuBarVisibility(false);
  win.loadURL('http://127.0.0.1:' + port + '/index.html');
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // 关闭 = 隐藏到托盘，本地服务与游戏进程继续存活；真正退出走托盘菜单或 before-quit。
  win.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    win.hide();
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(async () => {
  if (!singleInstance) return;
  localServer = await listen();
  const port = localServer.address().port;
  createWindow(port);
  createTray();
  app.on('activate', () => { if (!win) createWindow(port); else showWindow(); });
  // 单实例：再次打开 exe 时恢复已有窗口，不新起进程
  app.on('second-instance', showWindow);
}).catch(err => {
  console.error('本地资源服务启动失败', err);
  app.quit();
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { /* 保留进程：窗口隐藏后由托盘继续托管 */ });
app.on('will-quit', () => { if (localServer) localServer.close(); });
