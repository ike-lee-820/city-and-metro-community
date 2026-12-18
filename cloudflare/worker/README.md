# 云存档服务（Cloudflare Worker + D1）

非官方社区改版的可选自建服务。仅限非商业使用，不得投放广告、收费或接受商业赞助。

## 部署

服务域名**强制绑定 `metro.iobit.de5.net`，不能更换**（`wrangler.toml` 的 `[[routes]]` + `custom_domain = true`）。D1 数据库已存在：`database_id = f68972da-ced7-4e48-b3b9-dee138a96ced`，`binding = "DB"` 对应代码里的 `env.DB`，**binding 留空会报「D1 数据库未绑定」**。

```bash
cd cloudflare/worker
npx wrangler login
npx wrangler d1 list                                   # 确认实际 database_name
npx wrangler d1 execute city-and-metro-saves --remote --file=./schema.sql   # 幂等，不清空已有存档
npx wrangler deploy                                    # 同名部署，覆盖默认模板
```

自定义域要求该 zone 在同一 Cloudflare 账号下，且 hostname 上没有已存在的 CNAME 记录。若已有 Worker 占用该自定义域，把 `wrangler.toml` 的 `name` 改成那个 Worker 的名字再部署，否则会新建 Worker 并因 hostname 已有记录而抢域失败。

> 若打开 `https://metro.iobit.de5.net/api/health` 只看到 `Hello World`，说明域名绑到了 Cloudflare 默认模板 Worker，本服务的代码没部署上去。按上面的 `name` 要求执行 `npx wrangler deploy` 覆盖它，或在控制台把该 Worker 的代码替换为 `src/index.js` 全文并添加名为 `DB` 的 D1 绑定；部署后健康检查应返回 `{"ok":true,"service":"city-and-metro-cloud-save","d1":true}`。

本地开发：`npx wrangler d1 execute city-and-metro-saves --local --file=./schema.sql`，再 `npx wrangler dev`。

## API

全部请求带 `Authorization: Bearer <同步码>`（≥20 字符，客户端随机生成 32 字节并 base64url 编码）。服务端以 `SHA-256(同步码)` 作为 `account_id`，不保存明文。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/saves` | 列出云端存档元数据 |
| GET | `/api/saves/:slotId` | 取存档信封原文 |
| PUT | `/api/saves/:slotId` | 上传，body 为 `{meta, text}`；可用 `If-Match` 做版本校验 |
| DELETE | `/api/saves/:slotId` | 删除 |

限制：单存档 8 MB、每账号 50 个存档、每账号 100 MB；CORS 允许任意来源，便于本地文件、Electron 与 Capacitor 客户端接入。存档正文原样保存，服务端不解析、不参与游戏计算。
