# M6 T34 · Studio 试点复盘

**当前进度为隔离环境联调。** Scion 已创建 OpenGravity #69–#73 和 Studio #76–#80。生产未接身份源，也没有启用设备能力的配置开关。作者仍可通过网页导入、预览并确认送审，网页设备管理及管理员下架入口沿用现有接口。[M1 文件交接](./OPEN_GRAVITY_TOPICS.md)

Mac 内置页面使用应用内的网页会话，与系统浏览器的登录状态分开。即使已在系统浏览器登录，也可能需要在应用内再次登录同一账号。内置页面无权读取本地项目或调用本机模型。设备直投仍由原有能力开关和设备授权控制。本轮改动未部署，窗口内能办理的在线业务取决于同源站点实际发布的版本。

## 本地验收记录

- **旧库升级**　在 MySQL 8.4 的隔离旧库预置合成用户、作品和读者反馈，从 39 项迁移升至 41 项，依次新增设备会话表和版本下架时间列。重复执行迁移未产生额外变更，52 项验收检查通过。[迁移核对脚本](../prisma/studio-upgrade-check.sql)
- **草稿来源**　在隔离目录用合成 RSS 验证了上游 Sip 0.4.3 的原生 Rust MCP 实现。Studio 客户端只读，可导入和移除引用。作者按需将选中的内容复制为本机草稿，源内容保留。
- **设备与作品**　本地 HTTPS `oidc-provider` 9.16.2 使用 `devInteractions` 和合成身份。真实 Chromium 完成授权，原生 Swift 回环监听与 PKCE S256 换码、机密客户端内省、测试账号映射及升级后旧库的设备会话均已联调。原生交互确认由测试回调代替。[设备接口与授权边界](./STUDIO_DEVICE_AUTH.md)
- **中断与审核**　设备经 HTTPS 直投后丢失响应，重启后按原请求号查到精确回执。退回、修订后新版发布、读者反馈、管理员下架及撤销设备后拦截访问均通过。上游 Scion 话题使用夹具，真实作者试点数据仍待采集。

## 本地复验

负责人在完整隔离目录记录了 Jest 245 项、Vitest 135 项、Playwright 110 项通过，另有 2 项 Playwright 用例按条件跳过。下表保留聚焦复验命令及原有专项检查口径。命令从 OpenGravity 根目录运行，依赖按锁文件安装，并预先构建共享类型、生成 Prisma Client。

| 操作命令 | 前置条件与通过标准 |
| --- | --- |
| `pnpm --dir apps/api exec jest --runInBand src/modules/auth/studio-access.spec.ts src/modules/auth/studio-introspection.adapter.spec.ts src/modules/auth/studio-devices.spec.ts src/modules/site/studio-works.controller.spec.ts src/modules/site/topic-works.spec.ts src/modules/chat/topic-preview.spec.ts` | 内省适配器使用本地 HTTPS 测试端点，设备作品路由用例注入内省与数据库替身。凭据缺失或混合返回 401，单一格式正确的 opaque Bearer 在未注入适配器时返回 503，有效会话缺 scope 返回 403。精确回执按作者、话题和请求号读取。 |
| `pnpm --dir apps/web exec vitest run src/features/auth/StudioDevices.test.tsx src/features/topics` | 模拟 API。设备列表和撤销确认通过。下架取消不发请求，确认发送指定版本和原因，版本失效后重新选择。 |
| `OG_STUDIO_ROOT=/path/to/Studio OG_STUDIO_APP=/path/to/Studio.app node tests/studio-release-local.mjs` | 路径替换为可信 Studio 源码和配套 Mac 应用，备好 Python 3.12 与 Studio 测试依赖。Studio 单测、发布检查（`--profile full`）、Node 证据评测三步全过，版本与指纹齐全（`missingFingerprints` 为空），JSON 的 `overall` 为 `pass`，退出码 0。 |
| `node tests/studio-private-course.mjs` | 先运行 `pnpm build:api`，并显式设置 `TOPIC_TEST_DATABASE_URL` 指向已迁移的独立 `mysql://<user>:<pass>@127.0.0.1:<port>/topic_test`。真实 Prisma/MySQL 与业务服务使用合成数据，队列、预算、内容策略和 Scion 使用替身。建课幂等、越权拒绝、学习恢复及作品审核、下架与回执共 35/35 通过，清理失败 0，退出码 0。 |
| `node --test scripts/ai-course/evaluate-topic-evidence.test.mjs` | 从标准输入读取合成数据，两组逐字引文分别统计，未授权或输入无效时拒绝且不回显。6 项通过。 |

[上线核验手册](../deploy/STUDIO_GO_LIVE.md)记录了离线预检、停稿、回退及缓存复验。在独立数据库和 Scion 替身的本机 API 已启动后，设置 `PORT` 为实际监听端口，运行 `node deploy/studio-preflight.mjs "http://127.0.0.1:${PORT}" --topic studio`。三项设备能力均关闭、匿名设备管理被拒、公开作品响应带 `no-store`，全部检查通过时退出 0。

生产身份源与账号映射、刷新及撤销传播、原生界面的人工确认、生产证书与应用签名公证、全新设备安装仍待验收。模型网关与计费、线上日志脱敏和 CDN 下架缓存清除也待验证。试点与部署由负责人决定。

## 线下补采

| 项目 | 线下记录口径 | 当前状态 |
| --- | --- | --- |
| 作者完成 | 记录开始人数、完成网页送审人数及中断步骤 | 未采集 |
| 独立读者反馈 | 由非作者读完指定版本，记录是否有帮助及具体原因 | 未采集 |
| 支持耗时 | 按参与者和问题记录人工协助分钟数 | 未采集 |
| 授权样本 | 核对样本授权范围与凭据，记录可用数量；原始凭据线下留存 | 未采集 |
| 人均费用 | 同期实际总费用、币种和参与人数，按人折算 | 未采集 |
| 故障与退出原因 | 记录失败步骤、影响、能否恢复及退出者自述 | 未采集 |

由负责人取得授权后补采并复核，再决定是否开展试点。
