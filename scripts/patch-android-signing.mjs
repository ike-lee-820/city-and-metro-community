// 为 Capacitor 生成的 android/app/build.gradle 注入固定 release 签名配置。
// 密钥只从 CI 环境变量读取（对应 GitHub Actions Secrets），不写进仓库。
// 幂等：已注入且完整则跳过；残留残缺块会先清理再注入。
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const target = path.join(root, 'android', 'app', 'build.gradle');
const MARK = 'CM_COMMUNITY_RELEASE_SIGNING';

const block = `
    // ${MARK} · 固定 release 签名（密钥来自 CI secrets，不进仓库）
    if (System.getenv('CM_KEYSTORE_FILE')) {
        signingConfigs {
            release {
                storeFile file(System.getenv('CM_KEYSTORE_FILE'))
                storePassword System.getenv('CM_KEYSTORE_PASSWORD')
                keyAlias System.getenv('CM_KEY_ALIAS')
                keyPassword System.getenv('CM_KEY_PASSWORD')
            }
        }
        buildTypes {
            release {
                signingConfig signingConfigs.release
                minifyEnabled false
            }
        }
    }
`;

function inject(src) {
  const lines = src.split('\n');
  const at = lines.findIndex(line => /^android\s*\{/.test(line));
  if (at < 0) throw new Error('android { block not found in ' + target);
  lines.splice(at + 1, 0, block);
  return lines.join('\n');
}

// 清理上次留下的残缺注入（按标记行与块体特征行删除，避免 Gradle 语法错误）
function stripBroken(src) {
  return src.split('\n').filter(line => !line.includes(MARK) && !/signingConfig\s+signingConfigs\.release/.test(line)).join('\n');
}

let source = await readFile(target, 'utf8');

if (source.includes(MARK)) {
  const complete = /signingConfigs\s*\{/.test(source)
    && /signingConfig\s+signingConfigs\.release/.test(source)
    && /storeFile\s+file\(/.test(source);
  if (complete) {
    console.log('release signing already patched and valid');
  } else {
    console.warn('签名块不完整，清理残留后重新注入');
    source = inject(stripBroken(source));
    await writeFile(target, source);
    console.log('release signing repaired');
  }
} else {
  source = inject(source);
  await writeFile(target, source);
  console.log('release signing injected into android/app/build.gradle');
}

// 最终校验：括号配平且关键引用存在
const check = await readFile(target, 'utf8');
const open = (check.match(/\{/g) || []).length;
const close = (check.match(/\}/g) || []).length;
if (open !== close) throw new Error(`build.gradle 括号不配平: { ${open} vs } ${close}`);
if (!/signingConfig\s+signingConfigs\.release/.test(check)) throw new Error('注入后仍缺少 signingConfig 引用');
console.log(`build.gradle 校验通过（括号 ${open}/${close} 配平）`);
