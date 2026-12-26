// 社区发行版本独立迭代（不沿用原版游戏内核版本 3.6.0）。
// community-version.json 是唯一版本源：version = 发行号，code = Android versionCode，
// game = 所基于的原版游戏内核/存档版本（随上游升级时同步更新，社区侧不自行改动）。
// 用法：node scripts/community-version.mjs [--read|--bump patch|minor|major|none]
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(root, 'community-version.json');

export async function readVersion(f = file) {
  const d = JSON.parse(await readFile(f, 'utf8'));
  if (!/^\d+\.\d+\.\d+$/.test(d.version)) throw Error('社区版本号格式错误');
  if (d.game !== '3.6.0') throw Error('原版游戏内核版本不可随意更改');
  return d;
}
export function bump(d, kind = 'patch') {
  const [a, b, c] = d.version.split('.').map(Number);
  let next;
  if (kind === 'none') next = d.version;
  else if (kind === 'patch') next = [a, b, c + 1].join('.');
  else if (kind === 'minor') next = [a, b + 1, 0].join('.');
  else if (kind === 'major') next = [a + 1, 0, 0].join('.');
  else throw Error('未知版本迭代类型: ' + kind);
  return { version: next, code: d.code + (next === d.version ? 0 : 1), game: d.game };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), d = await readVersion();
  if (args.includes('--read')) {
    console.log(d.version + ' ' + d.code + ' ' + d.game);
  } else {
    const i = args.indexOf('--bump'), kind = i >= 0 ? args[i + 1] : 'patch';
    if (!['patch', 'minor', 'major', 'none'].includes(kind)) throw Error('未知版本迭代类型: ' + kind);
    const next = bump(d, kind);
    if (next.version !== d.version) {
      await writeFile(file, JSON.stringify(next, null, 2) + '\n');
      console.log('社区版本 ' + d.version + ' -> ' + next.version + '（versionCode ' + next.code + '）');
    } else console.log('社区版本保持 ' + d.version);
    console.log('version=' + next.version);
    console.log('code=' + next.code);
    console.log('tag=v' + next.version);
  }
}
