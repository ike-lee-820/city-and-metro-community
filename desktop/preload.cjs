'use strict';
/* 社区版 · Windows 桌面存档桥（sandbox 安全边界内）
   只暴露同步的键值读写，主进程把每个键写成用户文件夹存档目录下的一个独立文件。
   网页侧 CM.Save 通过它保存进度，避免本地服务随机端口导致浏览器存储分区变化而「丢档」。 */
const { contextBridge, ipcRenderer } = require('electron');

function call(op, key, value) {
  try { return ipcRenderer.sendSync('cm-native-store', { op: op, key: key, value: value }); }
  catch (e) { console.warn('存档桥不可用', e); return null; }
}
contextBridge.exposeInMainWorld('CMNativeStore', {
  available: true,
  dir: function () { return call('dir'); },
  openDir: function () { return call('openDir'); },
  get: function (key) { return call('get', key); },
  put: function (key, value) { if (call('put', key, value) !== true) throw new Error('用户文件夹存档写入失败'); return true; },
  del: function (key) { return call('del', key); },
  keys: function () { return call('keys') || []; },
});
