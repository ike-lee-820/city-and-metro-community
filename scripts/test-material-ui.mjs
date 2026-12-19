// 界面源码级校验：禁止 emoji、入口与样式表引用完整、MD3 设计令牌与关键组件规则齐备。
// 真实浏览器下的布局、遮挡与玩法入口校验由 scripts/test-redesign.mjs 承担，避免重复启动浏览器。
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FORBIDDEN = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/u;
for (const dir of ['js', 'css', 'desktop']) {
  for (const name of await fs.readdir(path.join(root, dir))) {
    if (/\.(js|css|cjs|html)$/.test(name)) {
      const text = await fs.readFile(path.join(root, dir, name), 'utf8');
      if (FORBIDDEN.test(text)) throw Error('界面存在 emoji：' + dir + '/' + name);
    }
  }
}
const html = await fs.readFile(path.join(root, 'index.html'), 'utf8');
if (FORBIDDEN.test(html)) throw Error('入口存在 emoji');

for (const sheet of ['css/style.css', 'css/community.css', 'css/material.css', 'css/layout-redesign.css'])
  if (!html.includes('href="' + sheet + '"')) throw Error('缺少样式表：' + sheet);
for (const js of ['js/device-profile.js', 'js/material-ui.js', 'js/layout-redesign.js', 'js/cloud-entry.js', 'js/main.js'])
  if (!html.includes('<script src="' + js + '"></script>')) throw Error('缺少脚本：' + js);
if (html.indexOf('href="css/layout-redesign.css"') < html.indexOf('href="css/material.css"')) throw Error('布局表必须在最后加载');

const material = await fs.readFile(path.join(root, 'css/material.css'), 'utf8');
for (const key of ['--md-primary', '--md-on-surface', '--md-shape-full', '--md-elev-3', '--md-state-layer', 'backdrop-filter: none !important'])
  if (!material.includes(key)) throw Error('MD3 设计系统缺少：' + key);
const layout = await fs.readFile(path.join(root, 'css/layout-redesign.css'), 'utf8');
for (const key of [':root[data-device="phone"]', ':root[data-device="desktop"]', ':root[data-device="tablet"]', '--lay-top-h', '--lay-nav-h'])
  if (!layout.includes(key)) throw Error('两套布局缺少：' + key);

console.log('PASS 界面源码级校验：无 emoji、入口与样式表完整、MD3 令牌与两套布局规则齐备');
