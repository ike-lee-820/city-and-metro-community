# 城市与地铁 · 社区修改版

> 社区修改版，非官方。原版：<https://github.com/VinsonFung/city-and-metro> · 仅限非商业使用，详见 `COMMUNITY_EDITION.md` 与 `LICENSE.txt`。

## 快速开始

```bash
node scripts/build.mjs      # 生成 dist/ 并执行原版全套资源校验
```

用浏览器打开 `dist/index.html`（或 `index.html`）即可游玩，无需依赖与构建工具。桌面 Chrome / Edge / Firefox 均支持。

## 三端界面

点右下角「云存档 · 设置」按钮（或主菜单「云存档」）打开「社区版设置」：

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

## 语言切换与启动流畅度

- 三种语言的译文各自缓存，来回切换不再重建词典命中；同语言重复刷新直接跳过。
- 地名表按地图分片、每片 ≤6ms，在空闲回调里预构建；trie / 模板 / 繁体转换器同步初始化，首次切到 English 或繁体不再卡顿，也不会出现整段长任务。
- 本地资源后台缓存改为低频小批（每批 2 个、间隔 300ms，进度事件 250ms 节流），Service Worker 只负责读缓存、不再对每个请求重复写 60MB，避免与首屏渲染和模拟计算抢 IO。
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

部署后在**主菜单「云存档」按钮**（或右下角常驻「云存档 · 设置」入口）打开面板，点「生成新同步码」，把同一同步码填到其他设备即可。同步码不会上传明文，服务端只存其 SHA-256。原版主菜单「暂不支持云存档」的提示已改为已支持，并补了中英词典词条，切语言后仍显示正确文案。

- 「立即同步」：云端较新的存档下载为**新的本地手动存档**，本地较新的存档上传；不覆盖、不删除任何本地进度，冲突只提示。
- 开启自动同步后，本地保存成功约 12 秒节流上传最新存档；离线时静默失败，恢复联网后重试。
- 配额：单存档 8 MB、每账号 50 个存档、每账号 100 MB（可在 `cloudflare/worker/src/index.js` 调整）。
- 服务由使用者自行部署，本仓库不托管、不运营在线服务。

### 出现「服务不可达或被跨域策略拦截」时

浏览器在跨域请求拿不到带 CORS 头的响应时统一报 `Failed to fetch`，看不出 HTTP 状态，按下面顺序自查：

| 检查 | 期望 | 不符时 |
| --- | --- | --- |
| 浏览器打开 `https://metro.iobit.de5.net/api/health` | `{"ok":true,"service":"city-and-metro-cloud-save","d1":true}` | 403 `policy_default_denied`/Access 拦截 → 给该 hostname 加 bypass；522/521 → Worker 未部署或自定义域没绑上 |
| `curl -i https://metro.iobit.de5.net/api/health` 响应头 | 含 `access-control-allow-origin: *` | 缺失说明响应来自边缘策略而非 Worker，浏览器必然 `Failed to fetch` |
| `npx wrangler deploy` | 成功且绑定 `metro.iobit.de5.net` | zone 不在账号下或 hostname 已有 CNAME 会导致绑定失败，需先在控制台处理 |
| `npx wrangler d1 execute city-and-metro-saves --remote --file=./schema.sql` | 建表成功 | 未建表会报 SQL 错误（有 CORS 头，不会显示 `Failed to fetch`） |

Worker 正常时即便 401/500 也会显示具体错误文案；只有 `Failed to fetch` 属于网络/CORS/边缘策略层，与游戏存档逻辑无关，本地存档始终可用。

### 域名只返回「Hello World」

`Hello World` 是 Cloudflare 新建 Worker 的默认模板响应，说明 **`metro.iobit.de5.net` 已绑到一个空壳 Worker，云存档代码从未部署上去**。默认模板不带 CORS 头，所以客户端必然 `Failed to fetch`。必须把仓库里的 Worker 代码覆盖部署到**占着这个自定义域的那个 Worker**：

**方式 A · wrangler（推荐）**
```bash
cd cloudflare/worker
npx wrangler login
# 1. 控制台 Workers & Pages 查看 metro.iobit.de5.net 绑在哪个 Worker，把 wrangler.toml 的 name 改成它
# 2. 确认 D1 数据库名：npx wrangler d1 list
npx wrangler d1 execute city-and-metro-saves --remote --file=./schema.sql   # 幂等，不清空已有存档
npx wrangler deploy                                    # 同名部署，直接替换 Hello World 模板
```
`name` 必须与已绑定域名的 Worker 一致，否则会新建 Worker 并因 hostname 已有记录而抢域失败。

**方式 B · 控制台**（不用 wrangler）
1. Workers & Pages → 打开绑定 `metro.iobit.de5.net` 的 Worker → **编辑代码**，把 `cloudflare/worker/src/index.js` 全文粘贴替换默认模板 → 部署
2. 该 Worker → 设置 → 绑定 → 添加 → **D1 数据库**：变量名填 `DB`，数据库选 ID 为 `f68972da-ced7-4e48-b3b9-dee138a96ced` 的那个
3. Cloudflare 控制台 → D1 → 选中该库 → Console，粘贴 `cloudflare/worker/schema.sql` 执行

部署完再打开 `https://metro.iobit.de5.net/api/health`，必须返回 `{"ok":true,"service":"city-and-metro-cloud-save","d1":true}` 且响应头含 `access-control-allow-origin: *`；只看到 `Hello World` 就说明第 1 步没生效（部署到了另一个 Worker）。新版客户端点「测试连接」也会直接提示「响应的不是云存档 Worker」。

## Rust 计算内核与显示性能（界面不变）

游戏没有传统服务端：所谓「后端」就是**模拟计算内核**。原版已带一个 Rust/WASM 内核（`src-sim/road.rs` → `js/road-kernel.js`）负责道路最短路；社区版把第二重的**地铁广义成本最短路**也用 Rust 重写，两者构成模拟层的数值计算主体，JS 只做编排、UI 与回退。

| 内核 | Rust 源码 | 生成文件 | 对应原版函数 |
| --- | --- | --- | --- |
| 道路分配 | `src-sim/road.rs` | `js/road-kernel.js` | `carTree` / `carOriginRow` |
| 地铁最短路 | `src-sim/skim.rs` | `js/skim-kernel.js` | `metroTree` |

- **逐位等价**：不启用快速数学、不重排求和；f32 结果按 JS 的 `Float32Array` 语义在 f64 计算后舍入一次，最小堆的平局顺序保持一致。`scripts/test-skim-kernel.mjs` 用 6 组随机线网把 Rust/WASM 输出与原版 JS `metroTree` 逐字节比对，每次 `node scripts/build.mjs` 都会跑。
- **玩法与地图数据不变**：`js/geo_*.js`、`js/data_*.js` 一字未改；`sim.js` 只新增内核接入分支，内核异常或 WASM 不可用自动退回原版 JS 路径，交通缓存指纹 `js/sim-stamp.js` 已随之更新。
- **重建内核**：`scripts/build-skim-kernel.mjs`（`--check` / `--test` / 默认构建），需要 `rustc` 与 `wasm32-unknown-unknown` 目标；也可在 Actions 手动运行「重建 Rust 计算内核」，CI 会跑 Rust 单元测试、重新生成并回写两个内核文件。
- **显示层优化**：`js/display-perf.js` 缓存 Canvas 文本测量（键含语言，语言切换 / 字体加载 / resize 时清空），并给全屏画布加 `contain` 提示缩小重排范围。**不改变任何界面结构、颜色与绘制内容**，原版画质自适应、静止降频、跳月降频逻辑照旧。

## 手机 + 电脑：两套彻底独立的布局拓扑

上一轮只是把 MD3 设计系统覆盖到原版布局上；本轮**按设备把整套界面重新编排成两套不同的骨架**，由最后加载的 `css/layout-redesign.css` 与 `js/layout-redesign.js` 负责。DOM 节点、控件、事件、页面、快捷键仍然全部保留，性能开销只有切档位时的一次 CSS 变量重排（无观察器、无逐帧 JS）。

| | 手机 `bottom-nav` | 电脑 `nav-rail` |
| --- | --- | --- |
| 顶栏 | 两行 app bar：操作行 + 横向滚动指标行 | 单行全宽 app bar |
| 图层导航 | 横向 chip 条（`flex-direction: row`） | 左侧 navigation rail（`column`） |
| 图例 / 详情 / 设置 | MD3 bottom sheet（28px 顶部圆角） | 左侧 permanent drawer / 右侧 side panel / 右侧 modal drawer |
| 主操作 | 全宽底部导航栏（含云存档导航项） | 底部居中浮动 toolbar |
| 触控 / 输入 | 48dp 目标、安全区、无悬停依赖 | 悬停状态层、更高信息密度 |

- 平板沿用电脑骨架但收窄栏宽，为第三档，不影响手机与电脑各自独立适配。
- `js/layout-redesign.js` 输出 `data-layout`、在档位变化时请原版 UI 重测一次工具栏高亮并复位 chip 条滚动，不做常驻 DOM 观察。
- **校验**：`scripts/test-redesign.mjs` 在真实 Chromium 里等开局简报关闭、HUD 完全显示后，用 `elementFromPoint` 逐个控件做**真实命中检测**、检查可见顶层容器两两重叠面积，并断言两档拓扑差异（导航方向、工具栏宽度、面板形态与圆角）、24 个核心模块、21 张地图、5 个建设工具、9 个 UI 入口函数，以及云存档面板 / 图层面板 / 绘线工具 / 任务页面的实际点击可用。实测手机 26 个、电脑 30 个可交互控件，遮挡 0、容器重叠 0。`scripts/test-material-ui.mjs` 只做源码级 emoji 与入口校验，CI 不重复启动浏览器。
- 实测 390×844 Chromium 8 秒采样：帧间隔 p95 16.8ms、长任务 11 个（与原版启动期模块解析有关，社区层无额外负担）。

## Material Design 界面重写（表现层）

**遮挡已消除**：旧的「云存档 · 设置」是固定悬浮按钮，实测压住手机右下面板控件、电脑左下缩放控件与顶栏。现在同一个按钮由 `js/material-ui.js` 变成 MD3 导航项插入游戏自身容器：手机进 `#toolbar`（底部导航栏）、电脑/平板进 `#dock`（导航轨）；身份角标收进面板标题栏与主菜单内部，不再有悬浮覆盖层。主菜单的「云存档」按钮保留。

**重写的是整套视觉系统，不是玩法界面结构**：新增 `css/material.css`（最后加载），用 MD3 颜色角色 / 状态层 / 形状 / 高度 / 排版 / 动效覆盖原版所有变量与组件类，覆盖按钮、分段按钮、筛选芯片、输入框、卡片、顶栏、侧面板、主菜单、社区面板等；`css/style.css` 与 `css/community.css` 不改，所有 DOM 节点、事件、页面与快捷键原样保留。

- **手机 / 电脑单独适配**：手机用底部导航栏、48dp 触控目标、安全区、底部抽屉式面板；电脑用侧边导航轨、更高信息密度、悬停状态层；平板居中。
- **禁止 emoji**：`scripts/test-material-ui.mjs` 对 `js/` `css/` `desktop/` `index.html` 做源码级扫描，禁止 U+1F000–1FAFF、U+2600–27BF、U+FE0F；原有装饰符号全部换成印刷符号或内联 SVG，界面文本运行时也不含 emoji。
- **更高效**：移除全部 `backdrop-filter` 毛玻璃（地图每帧变化都要重新模糊，是最大的合成开销），改用 MD3 实色 surface + 轻阴影 + 状态层；动效统一强调缓动并尊重 `prefers-reduced-motion`。实测 390×844 Chromium 8 秒采样：帧间隔 p95 从约 50ms 降到 16.8ms、最长帧从约 133ms 降到 66.7ms、长任务从 18 个降到 10 个。
- **玩法零遗漏**：构建时 `scripts/test-material-ui.mjs` 在真实 Chromium 中加载手机与电脑两档，校验 5 个建设工具、16 项工具/时间注册项、21 张地图、全部 22 个核心模块、9 个 HUD 容器、可见控件数量，以及「社区入口与其它控件零重叠」；原版全套存档/地图/交通/开发层测试照常运行。

## 后台运行与显示流畅度（4.0.0 起）

- **Android**：CI 构建时 `scripts/patch-android-background.mjs` 向 Capacitor 工程注入 `KeepAliveService` 前台服务、`PARTIAL_WAKE_LOCK`、常驻通知、Android 13+ 通知权限与硬件加速声明。切到后台后进程保持前台优先级，WebView 不再被系统回收；配合 `js/background-runtime.js` 在页面隐藏且 rAF 被暂停时，以与原版主循环相同的 `dt=0.1s / 100ms` 驱动 `CM.game.update`，并走原版自动保存通道。rAF 仍在运行时探针让位，绝不重复推进。
- **Windows**：`desktop/electron-main.cjs` 关闭窗口改为隐藏到系统托盘，本地资源服务与游戏进程继续运行；托盘菜单可恢复窗口或退出，单实例锁避免重复启动多个模拟进程。
- **卡顿治理**：离线预缓存改为单文件小批（500ms 间隔）且在交互中 / 页面隐藏 / 帧耗时超预算时完全让出主线程；语言预热分片间隔加到 120ms 并只在空闲回调执行；Canvas 文本测量缓存扩至 16384 条并用 FIFO 淘汰；`js/frame-governor.js` 在持续掉帧（p95 > 32ms）时把渲染像素比逐级下调到 0.85 / 0.7（不低于 1 倍 CSS 像素），恢复后回升，5 秒冷却防抖动。**只调整调度与画布分辨率，界面结构、颜色、玩法与地图数据不变**，原版画质自适应与静止降频照旧。

## 社区发行版本（独立迭代，不沿用原版号）

`community-version.json` 是唯一版本源，与原版游戏内核版本分离：

| 字段 | 含义 |
| --- | --- |
| `version` | 社区发行号，从 `4.0.0` 起独立迭代；用于 Release tag `v<version>` 与产物文件名 |
| `code` | Android `versionCode`，每次版本变化 +1，保证固定签名 APK 可覆盖安装 |
| `game` | 所基于的原版网页版内核 / 存档版本 `3.8.0`，**社区侧不自行改动**（随上游升级时同步） |

- 版本文件里的版本**尚未发布**时首发用它、不递增；已发布过之后，每次 push 到 `main` 自动 `patch +1` 并回写版本文件（CI 令牌提交，不会递归触发构建）；手动运行「构建 APK 与 EXE」可选 `patch` / `minor` / `major` / `none`。
- `js/config.js` 的 `GAME_VERSION`、`game-manifest.json` 的 `version` 为 `3.8.0`（随上游同步）；`package.json` 版本只在 CI 运行器内同步，用于 electron-builder 产物名。
- 版本迭代由 `scripts/community-version.mjs` 完成，Android 版本由 `scripts/patch-android-version.mjs` 写入 `versionName` / `versionCode`。

## GitHub Actions 构建固定签名 release 产物

推送 `main` 或手动运行 workflow 触发 `.github/workflows/build-clients.yml`，**只输出两个 release 产物**（文件名随社区版本迭代）：

| 产物 | 生成方式 | 固定签名 |
| --- | --- | --- |
| `CityAndMetro-Community-<version>.apk` | `./gradlew assembleRelease` | RSA 2048 keystore（SHA-256 `D9:AA:99:A7:F4:E3:0E:39:...`），可覆盖安装 |
| `CityAndMetro-Community-<version>.exe` | electron-builder `--win portable` | 自签代码签名证书（SHA-256 `63:70:7D:78:D2:36:08:3B:...`），Authenticode 签名 |

签名密钥与证书**只在 GitHub Actions Secrets**（`CM_ANDROID_KEYSTORE_BASE64`、`CM_KEYSTORE_PASSWORD`、`CM_KEY_ALIAS`、`CM_KEY_PASSWORD`、`CM_WIN_CSC_LINK`、`CM_WIN_CSC_PASSWORD`），仓库内没有私钥，每次构建复用同一套密钥，签名保持不变。`scripts/patch-android-signing.mjs` 在 CI 里给 Capacitor 生成的 `android/app/build.gradle` 注入 `signingConfigs.release`；`apk-cert.txt` 步骤会核对 APK 证书指纹。`web` job 的 `internal-web-dist` 是内部中间产物，构建完成后自动删除。

构建成功后 `publish-release.yml` 读取该次构建的 `release-version` 产物，把两个文件发布到对应版本的 Release `v<version>` 并清除其它资产，每个 Release 里**只有 release apk 与 exe**；入口始终是 `releases/latest`。仅供非商业自用与测试；自签 EXE 首次运行仍会显示「未知发布者」，属正常现象。

## 校验

```bash
node scripts/verify-game.mjs            # 校验源资源与发布清单
node scripts/verify-game.mjs --dist     # 校验 dist
node scripts/test-responsive-ui.mjs     # 原版响应式缩放断言
node scripts/test-mobile-layout.mjs --help   # 原版移动端布局用例（需浏览器环境）
```

## 地图与车型修改（4.1.0 起）

- **23 张地图全部内置离线**：内核同步到原版 v3.6.0，新增首尔、苏州、澳门珠海、厦门与六城扩图；`game-manifest.json` 由构建生成并列出每个文件的哈希，离线运行时按清单把地理数据、城市数据、预制图与脚本写入本地缓存，APK / EXE 内嵌 `dist`。进 App 后断网也能选任意城市开局。缓存版本为 `cm-community-v3`，升级资源时记得递增（见《添加新地图指南.md》）。
- **金手指 · 车型修改**：连续点击「地铁芯」左上角芯片图标五次开启金手指，新增「车型修改」分区。可解锁未开放车型到本存档，或复制一台新车型并修改载客量、价格、运营费、寿命、编组、速度、启用/退出年份、名称与配色；配置写在存档的 `communityCheatModels` 字段，**只有本存档生效**，换存档或新开局清空。
- **刷 · 全图百分比**：dock 栏点「刷」打开面板，可选「人口刷」或「需求刷」，用滑块把全图设为 **50–1000%**（100% 为原样，另有 50/100/200/500/1000% 快捷按钮）。人口刷等比缩放全图人口与岗位，通勤等出行需求随之派生；需求刷只缩放出行需求，人口显示不变。配置按地图写入存档的 `communityCheats.brushPct` / `brushKind`，读档与下次打开继续生效，点「100%」或金手指里的「刷恢复 100%」即可还原。城市数组只在小区汇总前临时缩放、用完还原，不改地图数据与月度增长曲线。
- **金手指扩展选项（只本存档生效）**：在金手指里可选「最大编组」（8/12/16/32 节）、「最快时速」（160/200/250/300 km/h）、「站点大小」（超大 / 特大=超大 3 倍 / 极大=超大 100 倍，进出站、换乘能力、造价与运营费按倍数）。新档位会同时出现在建设工具的速度 / 新站 / 站台控件，以及车站站厅与站台卡片、线路运行速度、购车界面；配置写入 `communityCheats` 的 `maxCars` / `maxKmh` / `maxSize`，换存档自动还原为原版值。
- **各种比例屏幕可用**：`scripts/test-responsive-screens.mjs` 覆盖 11 档分辨率（320×568 小屏手机到 3440×1440 带鱼屏），真实开局后检查控件命中、容器越界与重叠；手机顶栏三行、桌面窄窗口两行顶栏与矮屏导航轨都有对应规则。

## 自行加入新地图

完整步骤见 [添加新地图指南.md](添加新地图指南.md)：geo / data 文件、两张预制图、`index.html` 两行登记、跑构建重建索引与清单、递增离线缓存版本、更新校验断言，最后跑验证清单。

## 校验（补充）

```bash
node scripts/test-community-features.mjs   # 离线地图、开局、金手指、车型修改、存档
node scripts/test-responsive-screens.mjs   # 11 档屏幕比例 UI 无遮挡
node scripts/test-redesign.mjs             # 手机 / 电脑两套布局真实命中
```
