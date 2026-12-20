# `tests/studio-native` · 本机原生链路验收套件

本套件用于在本机隔离环境中复验 OpenGravity Studio 原生登录、设备会话、投稿对账、审核/下架及本机隔离 Sip 联调链路。

> **边界说明**：仅使用本机合成身份（`synthetic` / `*.example.invalid`）、本机回环 OIDC (`https://localhost:<port>`)、隔离 MySQL `topic_test` 与本机私有 Sip 探针（仅 `GravityFixture` 合成查询）。本套件**不覆盖**生产 AS、公证签名、真实网关/计费或线上环境，通过结果不构成发布放行。

## 覆盖链路

1. **前置隔离核对 (`preflight.cjs`)**：拒绝非 `127.0.0.1/topic_test` 数据库、意外 `NODE_ENV` / 不一致 `DATABASE_URL`、`tests/studio-native/` 未清理临时残留、非私有或非回环 `STUDIO_SIP_PROBE` 及缺失构建产物。
2. **本机原生 OIDC + PKCE + Swift 登录 (`Native.swift` + `issuer.mjs`)**：临时 CA/证书仅存于 `0700` 临时目录；Playwright 仅允许回环请求，验证 `S256`、opaque token、受信 introspection 与本地 `StudioDeviceSession` 绑定。
3. **隔离 Sip MCP (`chain.py`)**：仅读取显式私有 `STUDIO_SIP_PROBE` 并固定使用 `GravityFixture` 查询，验证 `highlights` / `search` / `document` / `preview` / `import` / `list` / `quote` / `remove` / `disconnect`。
4. **SQLite → HTTPS → MySQL 端到端 (`chain.cjs` + `chain.py`)**：跨账号草稿复制隔离、首次 POST 断线恢复与精确回执、退回与仓库不匹配冲突、修订 v2 与旧基线 409、发布后历史回执不变、读者反馈、管理员下架与幂等。
5. **设备令牌与站点 JWT 严禁混用 + 撤销**：验证站点 JWT 无法访问所有设备路由、设备令牌无法访问所有站点 JWT 路由、Cookie+Bearer 或双 `Authorization` 混合凭据一律返回 401、他人无法撤销本人会话、撤销后设备路由全拒且站点 JWT 不受影响。

## 前置条件

- macOS，已安装 `node` (>=20)、`python3.12`、`swiftc`、`openssl`
- 在 OpenGravity 根目录已构建 API：`pnpm build:api`
- `tests/studio-native` 依赖按既有 `pnpm-lock.yaml` 安装就绪（`oidc-provider`），`apps/web` 已备好 Playwright Chromium
- 本机独立已迁移且**空库**的 MySQL：`mysql://<user>:<pass>@127.0.0.1:<port>/topic_test`（不带任何 query/fragment；若存在未清理遗留行，套件在写入前直接拒绝）
- 本地 `OpenGravityStudio` 源码目录 (`OG_STUDIO_ROOT`)
- 位于仓库目录之外、权限为 `0600`（或 `0400`）的本机隔离 Sip 探针 JSON (`STUDIO_SIP_PROBE`)：
  ```json
  {
    "endpoint": "http://127.0.0.1:<port>/mcp",
    "token": "<local-test-token>"
  }
  ```
  且对应本机隔离 Sip 中具备 `GravityFixture` 合成测试数据。

## 运行方式

可从任意工作目录执行：

```bash
OG_STUDIO_ROOT=/path/to/OpenGravityStudio \
STUDIO_SIP_PROBE=/private/path/to/sip-probe.json \
TOPIC_TEST_DATABASE_URL='mysql://<user>:<pass>@127.0.0.1:<port>/topic_test' \
bash tests/studio-native/run.sh
```

## 离线自检（无需数据库、真服务或联网）

用于快速复验隔离边界、防泄露与路径校验：

```bash
node --test tests/studio-native/preflight.test.mjs
```

## 安全与清理保证

- **不泄密**：清除 `DEBUG`/`NODE_DEBUG`/`PLAYWRIGHT_DEBUG`/`PWDEBUG`/`PRISMA_LOG_LEVEL` 与代理变量，关闭 Prisma/Nest 日志；终端仅输出固定步骤与脱敏错误类型，不打印数据库连接串、令牌、Sip 凭据或原文。
- **临时密钥清理**：CA 私钥 `root.key` 在签发叶子证书后立即删除；整套临时目录（含 `key.pem`、证书与编译产物 `login`）通过 `EXIT/INT/TERM/HUP` trap 自动删除。
- **数据库清理**：操作前核对 `SELECT DATABASE() = 'topic_test'` 且核心表无遗留；`finally` 仅按本次生成的合成 `ids` 与 `topic_spaces` 精确清理并二次复核。
