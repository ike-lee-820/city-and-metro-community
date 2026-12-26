'use strict';
/* 社区改版 · Windows 桌面壳
   不改动游戏任何逻辑：主进程只在 127.0.0.1 起一个本地静态服务，把随包内嵌的 dist 提供给窗口。
   这样 fetch、Web Worker、WASM 与 Service Worker 都按浏览器标准工作，全部计算留在客户端，无外网数据请求。
   关闭窗口时隐藏到系统托盘继续运行（模拟、自动存档与云同步不中断），托盘菜单可恢复或退出。 */

const { app, BrowserWindow, shell, Tray, Menu, nativeImage, ipcMain } = require('electron');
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

// 固定端口：浏览器存储按 origin 分区，随机端口会让每次启动读到不同的 localStorage / IndexedDB。
function listen() {
  return new Promise((resolve) => {
    const server = http.createServer(serve);
    server.once('error', () => server.listen(0, '127.0.0.1', () => resolve(server)));
    server.listen(41837, '127.0.0.1', () => resolve(server));
  });
}

// ---------------- 用户文件夹存档 ----------------
// 每个键一个 UTF-8 文本文件，目录取「文档/城市与地铁社区版存档」；不可写时退回 Electron userData。
let SAVE_DIR = null;
function saveDir() {
  if (SAVE_DIR) return SAVE_DIR;
  const candidates = [];
  try { candidates.push(path.join(app.getPath('documents'), '城市与地铁社区版存档')); } catch (e) {}
  try { candidates.push(path.join(app.getPath('userData'), 'saves')); } catch (e) {}
  for (const dir of candidates) {
    try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); SAVE_DIR = dir; return dir; }
    catch (e) { /* 换下一个目录 */ }
  }
  return null;
}
function safeName(key) {
  const k = String(key == null ? '' : key);
  return /^[A-Za-z0-9._-]{1,180}$/.test(k) ? k : null;
}
function storeFile(key) {
  const name = safeName(key);
  const dir = saveDir();
  return name && dir ? path.join(dir, name + '.txt') : null;
}
ipcMain.on('cm-native-store', (event, req) => {
  let out = null;
  try {
    const op = req && req.op;
    if (op === 'dir') out = saveDir();
    else if (op === 'openDir') { const d = saveDir(); if (d) { shell.openPath(d); out = true; } }
    else if (op === 'get') { const f = storeFile(req.key); out = f && fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; }
    else if (op === 'put') {
      const f = storeFile(req.key);
      if (f && typeof req.value === 'string') {
        const tmp = f + '.tmp';
        fs.writeFileSync(tmp, req.value, 'utf8');
        fs.renameSync(tmp, f);   // 原子替换，写一半断电也不会毁掉旧存档
        out = true;
      }
    } else if (op === 'del') { const f = storeFile(req.key); if (f && fs.existsSync(f)) { fs.unlinkSync(f); out = true; } }
    else if (op === 'keys') {
      const dir = saveDir();
      out = dir ? fs.readdirSync(dir).filter(n => n.endsWith('.txt')).map(n => n.slice(0, -4)) : [];
    }
  } catch (e) { console.warn('存档文件操作失败', e); }
  event.returnValue = out;
});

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
      { label: '打开存档文件夹', click: () => { const d = saveDir(); if (d) shell.openPath(d); } },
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
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs') },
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
