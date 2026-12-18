// 把社区发行版本写入 Capacitor 生成的 android/app/build.gradle。
// versionCode 递增保证固定签名 APK 可覆盖安装；versionName 与 Release 版本号一致。
// 密钥无关，仅从环境变量读取，不写进仓库。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const target = path.join(root, 'android', 'app', 'build.gradle');
const version = process.env.CM_VERSION || '', code = Number(process.env.CM_VERSION_CODE || 0);
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('CM_VERSION 缺失或格式错误');
if (!Number.isInteger(code) || code < 1) throw Error('CM_VERSION_CODE 缺失或无效');
let s = await readFile(target, 'utf8');
if (/versionCode\s+\d+/.test(s)) s = s.replace(/versionCode\s+\d+/, 'versionCode ' + code);
else if (/defaultConfig\s*\{/.test(s)) s = s.replace(/defaultConfig\s*\{/, 'defaultConfig {\n        versionCode ' + code);
else throw Error('找不到 defaultConfig 块');
if (/versionName\s+"[^"]*"/.test(s)) s = s.replace(/versionName\s+"[^"]*"/, 'versionName "' + version + '"');
else s = s.replace(/defaultConfig\s*\{/, 'defaultConfig {\n        versionName "' + version + '"');
await writeFile(target, s);
console.log('Android versionName=' + version + ' versionCode=' + code);
