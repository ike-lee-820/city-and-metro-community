// 为 Capacitor 生成的 android/app/build.gradle 注入固定 release 签名配置。
// 签名密钥只从 CI 环境变量读取（对应 GitHub Actions Secrets），不写进仓库。
// 幂等：已注入过则直接跳过。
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

let source = await readFile(target, 'utf8');
if (source.includes(MARK)) {
  console.log('release signing already patched');
} else {
  const lines = source.split('\n');
  const at = lines.findIndex(line => /^android\s*\{/.test(line));
  if (at < 0) throw new Error('android { block not found in ' + target);
  lines.splice(at + 1, 0, block);
  source = lines.join('\n');
  await writeFile(target, source);
  console.log('release signing injected into android/app/build.gradle');
}
