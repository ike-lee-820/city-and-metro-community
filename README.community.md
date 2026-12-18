# 城市与地铁 · 社区修改版

> 社区修改版，非官方。原版：<https://github.com/VinsonFung/city-and-metro> · 仅限非商业使用，详见 `COMMUNITY_EDITION.md` 与 `LICENSE.txt`。

## 快速开始

```bash
node scripts/build.mjs      # 生成 dist/ 并执行原版全套资源校验
```

用浏览器打开 `dist/index.html`（或 `index.html`）即可游玩，无需依赖与构建工具。桌面 Chrome / Edge / Firefox 均支持。

## 三端界面

点右下角「社」按钮打开「社区版设置」：

| 档位 | 判定 | 表现 |
| --- | --- | --- |
| 自动 | 触控 + 屏幕短边 | 短边 ≥600 判平板，其余触控设备判手机，无触控判电脑 |
| 手机 | 手动锁定 | 底部单列、触控目标 ≥44px、安全区、横屏矮屏改右侧抽屉 |
| 平板 | 手动锁定 | 双栏浮层、加宽侧栏与详情面板、无悬停依赖 |
| 电脑 | 手动锁定 | 原版桌面布局，≥1500px 大屏加宽信息面板 |

档位写入 `cm1.community.device`，随时可切回自动。原版设置页里的「界面大小」「界面语言」继续生效。

## 本地资源与计算

- 网页版：首次进入后空闲时在后台把 `game-manifest.json` 列出的全部资源缓存进 Cache Storage（`sw.js`），进度可在面板查看，支持断点续缓存；缓存完成后断网也能玩。
- APK：`npx cap sync android` 把 `dist` 复制进 Android 工程，由 Capacitor 的本地 WebView 服务提供。
- EXE：Electron 主进程只在 `127.0.0.1` 起本地静态服务，资源随包内嵌。
- 21 张地图的地理数据、英译词典、分块索引、模型与图片全部在包内；寻路、瓦片生成、交通模拟与渲染都在客户端 Worker / WASM 完成。云存档是唯一可选的外网连接。

## 语言切换

- 三种语言的译文各自缓存，来回切换不再重建词典命中；同语言重复刷新直接跳过。
- 启动时空闲预构建地名表 / trie / 模板 / 繁体转换器，首次切到 English 或繁体不再卡顿。
- 面板显示最近一次切换耗时与缓存状态。显示层翻译，存档与模型字符串保持中文原文。

## 云存档（Cloudflare Worker + D1）

服务域名**强制绑定 `https://metro.iobit.de5.net`，不能更换**，客户端已内置该地址，无需填写；面板里「服务地址」为只读。

D1 数据库已存在，配置写在 `cloudflare/worker/wrangler.toml`：

| 项 | 值 | 说明 |
| --- | --- | --- |
| `binding` | `DB` | 必须与 Worker 代码的 `env.DB` 一致，**留空会返回「D1 数据库未绑定」** |
| `database_id` | `f68972da-ced7-4e48-b3b9-dee138a96ced` | 已有数据库，不要再 `d1 create` |
| `[[routes]]` | `metro.iobit.de5.net` + `custom_domain = true` | Worker 作为该 hostname 的 origin，CF 自动建 DNS 与证书 |

```bash
cd cloudflare/worker
npx wrangler login
npx wrangler d1 list                                   # 若库名不同，先确认实际 database_name
npx wrangler d1 execute city-and-metro-saves --remote --file=./schema.sql   # 只需建表一次
npx wrangler deploy                                    # 按 routes 绑定自定义域
```

自定义域要求该域名所在 zone 在同一 Cloudflare 账号下，且该 hostname 没有已存在的 CNAME 记录。若面板里已有 Worker 占用了这个自定义域，把 `wrangler.toml` 的 `name` 改成那个 Worker 的名字再部署，避免另建 Worker 抢域。

部署后在「社区版设置 → 云存档」点「生成新同步码」，把同一同步码填到其他设备即可。同步码不会上传明文，服务端只存其 SHA-256。

- 「立即同步」：云端较新的存档下载为**新的本地手动存档**，本地较新的存档上传；不覆盖、不删除任何本地进度，冲突只提示。
- 开启自动同步后，本地保存成功约 12 秒节流上传最新存档；离线时静默失败，恢复联网后重试。
- 配额：单存档 8 MB、每账号 50 个存档、每账号 100 MB（可在 `cloudflare/worker/src/index.js` 调整）。
- 服务由使用者自行部署，本仓库不托管、不运营在线服务。

## GitHub Actions 构建 APK 与 EXE

推送 `main`、打 `v*` 标签或手动运行 workflow 都会触发 `.github/workflows/build-clients.yml`：

- `web`：跑 `node scripts/build.mjs` 产出 `web-dist` 产物；
- `apk`：Capacitor + Android Gradle 产出 debug APK（产物 `city-and-metro-apk`）；
- `exe`：Windows 上 electron-builder 产出便携版 EXE（产物 `city-and-metro-exe`）。

在 Actions 页面对应 run 的 Artifacts 区即可下载。APK 为 debug 签名，EXE 为未签名便携版，仅供非商业自用与测试。

## 校验

```bash
node scripts/verify-game.mjs            # 校验源资源与发布清单
node scripts/verify-game.mjs --dist     # 校验 dist
node scripts/test-responsive-ui.mjs     # 原版响应式缩放断言
node scripts/test-mobile-layout.mjs --help   # 原版移动端布局用例（需浏览器环境）
```
