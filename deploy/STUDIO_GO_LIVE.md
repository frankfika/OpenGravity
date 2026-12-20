# Studio / 话题交付 Go-Live 核验（M6 · T31）

> **范围**：本地分批开放、告警、回退与网关缓存复验的**离线核验**。本文不执行部署，不声明生产通过；所有结论仅来自本源码副本与本地隔离检查。

## 1. 离线预检

`deploy/studio-preflight.mjs`（纯 Node 标准库，无安装）只接受显式 `http://127.0.0.1:<port>` 的本地隔离 HTTP 服务，核验三项：

| 检查 | 期望 | 依据 |
| --- | --- | --- |
| `GET /api/v1/studio/capabilities` | 200、`Cache-Control: no-store`、`protocolVersion: 1`，三项设备能力均为 `false` | `apps/api/src/modules/auth/studio-devices.controller.ts:16` |
| `GET /api/v1/auth/studio-devices`（匿名） | 401/403 拒绝 | 同文件 `:33`（JwtAuthGuard） |
| `GET /api/v1/site/topics/:key/works` | 200、`Cache-Control: no-store` | `apps/api/src/modules/site/topic-works.controller.ts:16` |

```sh
# 先在本机以隔离配置启动 API（独立数据库、替身 Scion，绑定 127.0.0.1 随机端口），再执行：
node deploy/studio-preflight.mjs http://127.0.0.1:<port> [--topic studio]
node --test deploy/studio-preflight.test.mjs   # 本地 stub 覆盖失败场景
```

脚本拒绝 https/非 127.0.0.1 主机/URL 凭据/路径与查询，不跟随重定向，单请求超时 5 秒，响应上限 64 KiB，输出只含状态与结论、不回显响应体。全部通过退出码 0，任一失败为 1，目标非法为 2。

## 2. 确实可用的开关与恢复

| 开关 | 位置 | 停用行为 | 恢复与清理 |
| --- | --- | --- | --- |
| 网页交接（M1） | 唯一交付方式，无独立开关；关闭作品读写用 `allowWorks: false` | 作品读取与投稿同时关闭（不能只当停新稿用） | 改回 `true`；历史表与绑定保留，见 `docs/OPEN_GRAVITY_TOPICS.md` |
| 设备登录/回执/直投 | 代码固定 `false`，无环境开关 | 三项能力关闭，客户端遇此响应须保留 M1 | 开启前须完成 T15–T18 的 AS 选型与双账号验收，本阶段不得开启 |
| 逐题停新稿 | `SCION_TOPICS_JSON` 条目 `workSubmissionsPaused: true` | 该话题新建/修订 403（`WORK_SUBMISSIONS_PAUSED`）；同指纹重放仍返回原版本；公开作品、mine、回执、审核可读 | 改为 `false` 或移除，生效后用新请求号验证投稿；其他话题互不影响 |
| 话题 AI 预览/知识草稿 | `TOPIC_AI_PREVIEW_ENABLED`（默认禁用） | 预览与知识草稿接口关闭 | 仅在模型调用与预算授权后开启；与学习课程开关独立 |
| AI 学习课程 | `AI_PERSONAL_COURSES_ENABLED` 与 DB kill switch | 见 `deploy/AI_GO_LIVE.md` §7，与话题预览互不影响 | 按该文档 §7/§9 恢复 |
| 设备会话撤销 | 网页 `DELETE /api/v1/auth/studio-devices/:id` | 仅标记本人本地会话（当前无真实设备会话） | 撤销为终态标记，不物理删除 |

**下架回退不可绕过**：回退只可选择仍识别下架标记并保留审计的版本（`docs/OPEN_GRAVITY_TOPICS.md` M5），不得回退到绕过下架保护的旧版本。逐题停写只阻断确实的新建/修订；历史同请求号原文重放仍返回原版本与精确回执，不属于新稿，不受停写影响。若回退到的旧代码不能执行下架和停稿限制，须先在反代阻断受影响的读写入口（作品公开读、投稿、回执路径），再切换代码。

## 3. 未实现部分（上线前不得当作已有能力）

- 外部授权服务器（AS）未接入；设备登录、设备回执、设备直投均关闭，无启用开关。
- 管理端下架已实现并与最新 docs 一致（T29）：接口 `POST .../works/:id/takedown` 仅 admin（`topic-works.controller.ts:71`），前端 `apps/web/src/features/topics/WorkTakedown.tsx`。本副本经临时回环代理实测下架后重访公开列表未见原版（§7）；真实网关的成功/拒绝响应缓存头与 CDN 仍未验证。
- 真实 Scion 发帖、跨客户端同步、付费模型均未在本副本验证。

## 4. 反代日志与缓存风险（上线前置）

- **requestId 泄露**：回执路径 `/api/v1/site/topics/:key/works/receipts/:requestId` 把请求号放在 URL 路径里。仓库 nginx 示例（`deploy/nginx.conf`、`deploy/host-nginx*.example`）未自定义 `access_log`，默认格式会记录含 requestId 的完整路径。上线前须在反代对该路径关闭访问日志或脱敏，并核查 CDN、APM、异常上报链路的同路径采集；`docs/STUDIO_DEVICE_AUTH.md` 日志边界禁止记录 requestId 及带编号 URL。
- **旧缓存清理**：源站 `no-store` 只约束对应响应之后的存储，不能清除既有缓存或已下载副本。仓库示例未启用 `proxy_cache`；若运营方在 CDN/反代另有缓存层，下架或停稿后须主动 purge 对应 URL 的缓存键，并按 M5 流程「先访问 → 下架 → 重访」复验取不到下架原版、改编页不再展示其来源。不得对 capabilities、设备管理、回执、私人预览路径开启共享缓存。

## 5. 上线前置条件

- [ ] 隔离环境通过 §1 预检与 `node --test deploy/studio-preflight.test.mjs`
- [ ] 隔离 MySQL 已应用 `20261215090000_topic_works`（及下架迁移，若启用 M5），按 `docs/OPEN_GRAVITY_TOPICS.md` 本地回归通过
- [ ] `SCION_TOPICS_JSON` 路径与 `createdAtMs` 经 `scn repo info` 核对（负责人工作区执行，本副本不运行 scn），`allowQuestions` 与 AI 预览保持关闭
- [ ] 反代 receipts 路径日志脱敏已配置并抽查；CDN 无相关路径缓存或已 purge
- [ ] 负责人完成 AS 选型前，capabilities 三项保持 `false`（§1 预检每次发布后重跑）

## 6. 建议监控与停止条件

- **监控**：capabilities 响应的 `protocolVersion` 与三项布尔值（变更即告警）；receipts 路径 4xx/5xx 率；停稿话题的 403 `WORK_SUBMISSIONS_PAUSED` 计数；反代日志中 requestId 出现次数（应为 0）。
- **停止条件**：任一设备能力字段变为 `true` 而未经负责人批准 → 立即回退 API 版本并按 §2 停新稿；发现反代/CDN 日志或缓存含 requestId 或下架内容 → 先阻断受影响路径再清理；投稿服务对停稿话题返回非 403 → 按 §2 关闭该话题 `allowWorks` 并排查。

## 7. 验证记录

2026-12-20 负责人本机实际执行（隔离环境、模拟 Scion，不构成生产验证）：

- `node --test deploy/studio-preflight.test.mjs`：22/22 通过（本地 HTTP stub，覆盖能力开启、协议版本不符或缺失、匿名 200、缺 no-store、no-store 形似 token、重定向、超限响应、超时、不可达、非法目标、错误信息不回显入参）。
- 本机 Nest HTTP + MySQL 8.4：经源站直接访问与仅绑定 127.0.0.1 的临时 Node 反向代理两条路径，§1 三项预检各通过。
- 经临时代理：逐题停新稿返回 403 `WORK_SUBMISSIONS_PAUSED`；历史同请求号原文重放返回原版本与精确回执；恢复修订；下架后重访公开列表未见原版。均通过。
- CLI 入口校验：拒绝无参数与非回环目标，退出码 2。
- 仍未验证：真实 Nginx、网关日志、CDN、真实授权服务器（AS）与付费模型。
