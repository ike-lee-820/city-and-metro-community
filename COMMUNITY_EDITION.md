# 社区修改版声明 / Community Edition Notice

> **这是《城市与地铁》的社区修改版，不是官方版本。**
> 原版作者：**VinsonFung** · 原版仓库：<https://github.com/VinsonFung/city-and-metro>

本仓库基于原版网页版 v3.8.0 制作，遵守原版的非商业许可，仅用于学习、研究与非商业游玩、修改与分享。

## 许可与署名（必须保留）

- 原版著作权：`Copyright © 2026 VinsonFung. All rights reserved.`
- 原版与社区改版**均严禁商业使用**：不得收费游玩、出售、投放广告、接受商业赞助或用于其他商业变现；免费发布、修改或改名不构成例外。
- 完整保留 `LICENSE.txt`、`THIRD_PARTY_NOTICES.txt`、`licenses/` 与 `js/vendor/` 下各第三方许可文件及署名。
- OpenStreetMap 地理数据遵循 **ODbL 1.0**，版权归 © OpenStreetMap 贡献者所有；详见 `licenses/ODbL-1.0.txt` 与 `THIRD_PARTY_NOTICES.txt`。游戏自有代码的许可与地理数据库许可分别适用。
- OpenCC-JS（MIT / Apache-2.0）、pinyin-pro 3.29.5（MIT）、Three.js 0.170.0（MIT）、Simple Icons（CC0 1.0）、Rust 标准库（MIT OR Apache-2.0）等第三方组件保留各自许可。
- 游戏界面左上/左下常驻「社区修改版 · 非官方」角标并提供原版链接；发布网站时请保持该标注醒目可见，且**不得冒充官方版本**。
- 本仓库不会向原版仓库提交 Pull Request。

## 相对原版的修改（清楚说明）

新增内容，均为外围增量，**相对所基于的原版 v3.8.0，核心玩法、模拟规则、地图数据、地理数据库、存档格式与 `js/geo_*.js` / `js/data_*.js` 未做社区侧改动**：

1. **三端界面适配**：新增 `js/device-profile.js` 与 `css/community.css`，在原版 mobile / desktop 两级断点之外补出独立 `tablet` 档，输出 `data-device` / `data-input`，提供触控目标下限、安全区与大屏信息密度规则，并允许在「社区版设置」中手动锁定档位。原 `css/style.css` 未修改。
2. **本地资源与本地计算**：新增 `sw.js` 与 `js/offline-runtime.js`，把首次联网读取收敛为「下载到本地一次」，后台预缓存 `game-manifest.json` 列出的全部资源并可断点续缓存；APK / EXE 内资源直接内嵌。所有模拟、寻路、瓦片与渲染计算仍在客户端 Worker / WASM 内核内完成，云存档之外不发起任何数据请求。
3. **语言切换优化**：改造 `js/i18n.js` 的译文缓存为按语言分区，切换时不再全量清空；同语言重复调用直接跳过；可见控件同步翻译、其余节点按帧分片；地名表按地图分片预构建（每片 ≤6ms）；新增 `js/i18n-fast.js` 在游戏空闲时预构建 21 张地图的地名表、词典 trie、英文模板与繁体转换器。显示层翻译，存档与模型字符串仍保持原文。
4. **云存档**：新增 `js/cloud-save.js`、`js/cloud-entry.js` 与 `cloudflare/worker/`（Cloudflare Worker + D1）。主菜单新增「云存档」按钮并更正原版「暂不支持云存档」提示，右下角常驻「云存档 · 设置」入口；同步码本地随机生成，服务端只存 SHA-256；上传的是原版存档信封原文，下载后走原版 `CM.Save.importText` 校验并另存为本地手动存档。为支持只读上传，仅在 `js/save.js` 末尾新增 `Save.readText()`，既有存档逻辑未改。网络失败自动降级为本地存档。
5. **客户端与 CI**：新增 `desktop/electron-main.cjs`（本地 127.0.0.1 静态服务 + Electron 窗口）、`capacitor.config.json`、`package.json`、`.github/workflows/build-clients.yml` 与 `publish-release.yml`、`scripts/patch-android-signing.mjs`。只输出固定签名的 release APK 与 EXE：密钥与代码签名证书仅存于 GitHub Actions Secrets，仓库内不含私钥，每次构建复用同一套密钥。
6. 入口 `index.html` 新增上述样式与脚本引用，加载器改为加载全部样式表（此前只读首个 `<link>`，导致 `css/community.css` 未生效、设置面板与云存档入口不可见）；`scripts/build.mjs` 增加把 `sw.js` 复制进 `dist` 的步骤；`scripts/verify-game.mjs` 给社区样式表也加版本哈希。
7. **启动流畅度**：`js/offline-runtime.js` 的后台缓存改为每批 2 个、间隔 300ms、进度事件 250ms 节流；`sw.js` 不再对每个请求重复写入缓存，版本清单改网络优先；主菜单入口通过包装 `showStart` 注入，无常驻 DOM 观察器。
8. **社区发行版本独立迭代**：新增 `community-version.json` 与 `scripts/community-version.mjs`，发行号从 `4.0.0` 起自行迭代（push 自动 patch+1，手动可指定 minor/major），不再沿用原版号 `3.8.0`；`code` 作为 Android `versionCode` 递增以支持覆盖安装。原版内核版本 `js/config.js` 的 `GAME_VERSION` 与 `game-manifest.json` 的 `version` 随上游升级同步到 `3.8.0`，社区侧不自行改动，存档兼容性与相关测试随上游一同验证。构建与发布工作流从版本产物动态生成 tag `v<version>` 与 APK/EXE 文件名，`scripts/patch-android-version.mjs` 把版本写入 Gradle；不再通过 tag push 触发构建，避免发布时递归构建。

9. **Rust 计算内核与显示性能**：新增 `src-sim/skim.rs` / `src-sim/skim-worker.js` / `scripts/build-skim-kernel.mjs`，把原版 `metroTree`（地铁广义成本最短路）用 Rust 重写为 WASM 内核 `js/skim-kernel.js`，与原版已有的 `src-sim/road.rs` 一起承担模拟层最重的数值计算。**逐位等价、不改任何玩法规则**：不启用快速数学、不重排求和，f32 舍入与最小堆平局顺序均按 JS 语义；`scripts/test-skim-kernel.mjs` 用 6 组随机线网逐字节比对 Rust 输出与原版 JS 函数。`js/sim.js` 只新增内核接入分支，WASM 不可用或内核异常时完整退回原版 JS 路径；交通缓存源码指纹 `js/sim-stamp.js` 相应更新。新增 `js/display-perf.js` 缓存 Canvas 文本测量并给全屏画布加 `contain` 提示，界面结构、颜色与绘制内容不变；`.github/workflows/build-rust-kernels.yml` 可在 CI 重建内核并跑 Rust 单元测试。

10. **后台保活与显示性能**：`scripts/patch-android-background.mjs` 在 CI 生成的 Android 工程里注入前台服务 `KeepAliveService`、唤醒锁、常驻通知、通知权限与硬件加速声明，使切后台后进程留存、模拟继续；`desktop/electron-main.cjs` 改为关闭窗口隐藏到系统托盘、单实例锁，桌面端进程常驻。新增 `js/background-runtime.js`（隐藏且 rAF 被暂停时以原版 dt 驱动 `CM.game.update`，并由原版自动保存通道触发云同步）与 `js/frame-governor.js`（持续掉帧时分级下调渲染像素比、恢复后回升）。`js/offline-runtime.js` 缓存改为交互/隐藏/超预算时让出主线程、单文件小批；`js/i18n-fast.js` 预热片间隔 120ms；`js/display-perf.js` 文本测量缓存 16384 条 FIFO 淘汰。以上均为外围调度与显示层优化，不改界面结构、玩法规则与地图数据。

11. **Material Design 界面重写（仅表现层）**：新增 `css/material.css`（最后加载）与 `scripts/test-material-ui.mjs`，用 MD3 颜色角色、状态层、形状、高度、排版与动效覆盖原版变量与组件类，手机用底部导航栏 / 48dp 触控目标 / 安全区 / 底部抽屉，电脑用侧边导航轨与悬停反馈，平板居中；`css/style.css` 与 `css/community.css` 原文不动，**所有 DOM 节点、控件、事件、页面与快捷键保留，玩法与地图数据零改动**。新增 `js/material-ui.js` 把此前会遮挡其它界面的悬浮「云存档 · 设置」按钮改为 MD3 导航项插入 `#toolbar`（手机）或 `#dock`（电脑/平板），身份角标收进面板标题栏与主菜单（`js/cloud-entry.js` 注入），不再有悬浮覆盖层。全面禁用 emoji：源码级扫描禁止 U+1F000–1FAFF、U+2600–27BF、U+FE0F，原有表情与装饰符号改为印刷符号或内联 SVG。性能上移除全部 `backdrop-filter` 毛玻璃改用实色 surface，实测帧间隔 p95 由约 50ms 降至 16.8ms、长任务由 18 个降至 10 个。构建时以真实 Chromium 校验两档界面的玩法入口齐全、无 emoji 与零遮挡。

12. **手机 + 电脑两套彻底独立的布局拓扑**：新增 `css/layout-redesign.css`（最后加载）与 `js/layout-redesign.js`，不再只是给同一套布局改尺寸，而是按设备把全部 HUD 容器重新编排：手机为「两行 top app bar + 横向图层 chip 条 + 全宽底部导航栏 + MD3 bottom sheet（图例 / 详情 / 社区面板）」，电脑为「全宽 top app bar + 左侧 navigation rail + 永久抽屉 + 右侧 side panel / modal drawer + 居中浮动工具栏」，平板为电脑骨架收窄版。所有位置、尺寸、形状、层级、滚动行为集中到 CSS 变量，切档位时浏览器一次重排；编排脚本只输出 `data-layout`、在档位变化时请原版 UI 重测一次工具栏高亮并复位 chip 条滚动，无常驻观察器、无逐帧回调。**DOM 节点、控件、事件、页面、快捷键、玩法与地图数据一个不改**。`scripts/test-redesign.mjs` 在真实 Chromium 的游戏 HUD 显示状态下用 `elementFromPoint` 做逐控件真实命中检测、可见顶层容器两两重叠面积检查，并断言两档拓扑差异、24 个核心模块、21 张地图、5 个建设工具、9 个 UI 入口函数以及云存档 / 图层 / 绘线 / 任务页面的实际点击可用；实测手机 26 个、电脑 30 个可交互控件，遮挡 0、容器重叠 0。`scripts/test-material-ui.mjs` 改为纯源码级 emoji 与入口校验，CI 不重复启动浏览器。

## 云存档与合规边界

云存档服务由使用者自行部署到自己的 Cloudflare 账号，服务域名强制绑定 `metro.iobit.de5.net`（不可更换），`binding` 为 `DB`、`database_id` 为 `f68972da-ced7-4e48-b3b9-dee138a96ced`；本仓库不提供、不托管、不运营任何在线服务，也不收集玩家数据。请以非商业、无广告、无赞助的方式使用；若对外发布，须保留本声明与上述署名。

13. **跟随上游地图与内核升级（4.1.0）**：把原版 v3.6.0 的地图与核心脚本整体同步进来，地图从 21 张增至 23 张（新增首尔 `se`、苏州 `su`，并带上六城扩图、城市任务、客流与换乘等更新），`js/geo-index.js`、预制图、`game-manifest.json` 与 `dist/` 一并重建；离线缓存名与本地标记升级为 `cm-community-v2` / `cm1.community.offline.v2`，保证所有地图及预制图都进入离线包，进 App 断网也能开局。新增 `scripts/test-responsive-screens.mjs`，在 320×568 至 3440×1440 共 11 种屏幕比例下真实开局，校验主菜单与 HUD 控件命中、容器不出视口、无大面积重叠；手机顶栏重排为三行、桌面窄窗口与矮屏的导航轨位置随之调整。
14. **金手指车型修改（4.1.0）**：新增 `js/cheat-models.js`，在「金手指」面板里可解锁当前地图尚未开放（含外城 / 其它年代 / 其它制式）的车型，或以现有车型为模板复制出新车型，修改名称、简称、载客量、价格、运营费系数、寿命、最大编组、最高速度、启用/退出年份与车身配色。改动写入存档的 `communityCheatModels` 字段，随读档恢复，换存档或新开局自动清空；运行时只改内存车型表与查询函数，不修改原版车型数据文件，也不影响其它存档。
15. **自行加入新地图**：新增《添加新地图指南.md》，说明 geo / data / 预制图 / 入口登记四件套、注册链路、离线清单与缓存版本、断言更新与完整验证清单；`scripts/test-community-features.mjs` 会逐一抓取清单内的地理数据与预览图，确认每张地图离线可达。

16. **刷改为「点击地图当地翻倍」（4.1.1）**：dock 栏「刷」由全局倍率面板改为模式开关；进入刷模式后，在捕获阶段拦截地图上的点击（不触发原版工具、选中与平移），把点击格 3×3 邻域内的人口 / 岗位与由它们派生的通勤等出行需求翻倍。`communityCheats.brushCells` 按地图记录每格累计倍率（1→2→4 封顶）与点击次数（最多 60 次），并限制影响半径与刷点格数，避免数值过高；小区汇总前临时放大当地格子、汇总后还原数组，重复刷新不会叠乘，城市数组、月度增长曲线与原版玩法规则不变。刷点随存档与用户文件夹配置保留，读档后按标记由原版帧循环重建正式交通模型。

17. **金手指扩展选项（4.1.2）**：新增 `js/cheat-options.js`，把金手指配置 `maxCars`（8/12/16/32）、`maxKmh`（160/200/250/300）、`maxSize`（XL 超大 / XXL 特大 = 超大 3 倍 / MAX 极大 = 超大 100 倍）按当前存档应用到 `CFG.metro` 与 `CFG.cost/ops` 的数据表，并包装 `Metro.sizeList / xlUnlocked / defPl / platKey / lineKmh`、`Fleet.speedOpen / buy` 与 `Game.createGen` 等少量查询/放行点。原版建设工具、车站站厅与站台卡片、线路运行速度、购车界面都是按这些表生成选项，因此新档位在**建设与管理界面同时出现**；`UI.prototype.showTrainShop` 的编组档位由 `[4,6,8]` 扩为 `[4,6,8,12,16,32]`，默认配置下输出与原版完全一致。切图时 `setMapData` 会替换 `CFG.cost/ops/systems` 对象，模块按对象缓存原值并在每次开局、读档、设置变更时重新应用，默认配置不改动任何原版数值。新增速度档位仅扩展 `speedGrades` 表与车型开放判定，不改求解、造价公式与地图数据；配置随 `communityCheats` 存档，换存档自动还原。

18. **读档与大编组全链路修复**：金手指配置（含自定义车型）提前到原版载入流程之前应用，避免 32 节站台 / 300 km/h 线路在读档时被当成非法档位、交路压回 8 节或载入报错；改配置后用原版「运营不变的换网」刷新交通模型里缓存的编译结果，购车、调入与智能分配界面立即看到新编组。新增 `js/save-compat.js`：仅在存档校验值与正文不符时重算校验值再走原版完整校验，正文真损坏依旧拒绝；`scripts/test-cheat-restore.mjs` 覆盖建设→购买→分配→存档→读档全链路。

19. **刷改为全图百分比（50–1000%）**：dock 栏「刷」不再拦截地图点击、也不再记录逐格刷点；面板与金手指界面提供「人口刷 / 需求刷」切换与百分比滑块（含 50/100/200/500/1000% 快捷值），100% 为原样。人口刷在 `Model.buildZonesGen` 汇总前临时把全图 `pop/jobs` 按倍率缩放、汇总后还原，`City.totals` 同步显示；需求刷包装 `Model.tripRates` 等比缩放出行率，不改人口显示。配置写入 `communityCheats.brushPct` / `brushKind`，按地图独立保存，读档后由原版帧循环重建交通模型。原版地图数据、城市数组、月度增长曲线与玩法规则均不变。
