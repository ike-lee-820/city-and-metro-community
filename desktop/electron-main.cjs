'use strict';
/* 社区改版 · Windows 桌面壳
   不改动游戏任何逻辑：主进程只在 127.0.0.1 起一个本地静态服务，把随包内嵌的 dist 提供给窗口。
   这样 fetch、Web Worker、WASM 与 Service Worker 都按浏览器标准工作，全部计算留在客户端，无外网数据请求。 */

const { app, BrowserWindow, shell } = require('electron');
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

let localServer = null;
app.whenReady().then(async () => {
  localServer = await listen();
  const port = localServer.address().port;
  const win = new BrowserWindow({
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
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) win.loadURL('http://127.0.0.1:' + port + '/index.html'); });
}).catch(err => {
  console.error('本地资源服务启动失败', err);
  app.quit();
});

app.on('window-all-closed', () => { if (localServer) localServer.close(); app.quit(); });
