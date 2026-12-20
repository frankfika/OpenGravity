# OpenGravity

[English](./README.md) | **简体中文**

> OpenGravity 是一套 AI 原生学习与知识探索平台 —— 平台课程 / AI 自建课程 / 学位 / 黑客松 / 实践项目 / 证书 / AI 助教，端到端可上线。
> pnpm monorepo，React 19 SPA + NestJS 主 API + 独立 BullMQ AI Worker + MySQL/Redis/MinIO；`apps/api-go` 已**冻结**为参考实现 —— 迁移停在 Phase 3，从未接过生产流量。

> **单仓单产品**：本仓库包含 OpenGravity 平台的全部能力 —— 组织治理、高级身份、AI 成本控制、高可用运维、企业白标和商业支持。不再单独发布 Community Edition；原公开的 AGPL-3.0 仓库已归档，历史已合并入本仓库。详细规则见 [产品策略](./docs/PRODUCT_STRATEGY.md)。

**网页版**　从首页搜索和发现内容，进入「课程」`/courses` 或「黑客松」`/hackathons`，在「我的学习」`/dashboard` 查看进度。

**Mac 版 OpenGravity Studio**　Studio 与网页版是同一个 OpenGravity 产品。Mac 同一窗口内置「课程」「黑客松」「我的学习」三个入口。联网时可用原有账号在同源网页服务上选课、学习、报名和提交作品，办完即可切回本地项目，用 Sip 选材、继续编辑草稿。课程内容不镜像到本机供离线学习。

**创作讲解**　访客可在「创作」`/create` 手写多页讲解，也可导入文件逐页预览。无需选择话题即可下载与 Studio 通用的 `og-explainer/1` 文件。本轮改动尚未部署，在线入口可用的功能以站点实际发布版本为准。[创作与文件交接指南](./docs/OPEN_GRAVITY_TOPICS.md#创作与文件交接)

| 仓库信息 | 值 |
| --- | --- |
| Git | `git@github.com:frankfika/OpenGravity.git`（公开可读，专有授权） |
| Scion | [13916784060/OpenGravity](https://scion.opencsg.com/13916784060/OpenGravity) |
| 分支 | `main` 是唯一长期分支；发布走不可变 tag `vX.Y.Z` |
| 许可证 | 专有授权，保留所有权利，见 [LICENSE](./LICENSE) |
| 治理 | [产品策略](./docs/PRODUCT_STRATEGY.md) · [贡献指南](./CONTRIBUTING.md) · [安全策略](./SECURITY.md) · [商标声明](./TRADEMARKS.md) |

**main 分支升级提示**　从 v1.15.0 升级时，先按顺序应用 `20261215090000_topic_works` 和 `20261215140000_hackathon_audience`，再更新 API 和前端。参见[跨届报名库与回访](./docs/features/hackathon-lifecycle.md)和[话题配置](./docs/OPEN_GRAVITY_TOPICS.md)。

**v1.15.0** 发布 OpenGravity。前端和 API 需要一起部署，本次没有新增数据库迁移。更新内容见 [CHANGELOG.md](./CHANGELOG.md)。

运行 `pnpm docs:check` 检查文档链接，开发、测试和部署命令见本文对应章节。

> **AI 自建课程（v1.7.0 起）**：用户可以从一个问题、关键词、主题或一本书创建自己的私人课程，先编辑课程蓝图，再生成结构化讲义、理解测评、不同解释版本，并由课程级 AI Tutor 持续辅助学习。生产环境默认关闭，必须完成真实 Provider staging 门禁后再开启。

> **支付状态**：开发环境用 mock 流程（需 `NODE_ENV !== production` 且 `ENABLE_MOCK_PAYMENTS=true`）；**生产环境 mock 接口 503**，购买/付款/退款需求走企业咨询工单（可追踪）。付费课程当前引导到企业咨询通道。真实支付 + webhook 验证在后续 release 单独发布。

## 产品文档与用户旅程

| 文档 | 覆盖范围 |
| --- | --- |
| [**产品说明书（`PRODUCT_MANUAL.md`）**](./docs/PRODUCT_MANUAL.md) | 面向产品、研发、QA、售前与客户的完整平台说明书（定位、角色权限、10 大功能域、旅程闭环、安全与成本保障、部署架构及边界） |
| [**功能域产品规格（`docs/features/`）**](./docs/features/README.md) | 10 篇按产品域拆分的规格文档（身份与登录、学习工作台、学位与访问、黑客松全流程、订单与支付、AI 自建课程、AI 运维、上传与导入、管理后台、白标与 CMS） |
| [**端到端用户旅程（`docs/user-journeys/`）**](./docs/user-journeys/README.md) | 10 篇按角色拆分的用户旅程（游客、学员、参赛者、讲师、管理员、企业采购），每篇末尾附真实断点与缺口追踪 |
| [**产品功能书（中文）**](./docs/FEATURES.zh-CN.md) · [**Product Feature Catalog (EN)**](./docs/FEATURES.md) | 全站能力一句话总览（功能名 / 角色 / 用途 / 功能点 / 业务规则 / 入口） |
| [**用户手册**](./docs/USER_MANUAL.md) · [**管理员手册**](./docs/ADMIN_MANUAL.md) | 学员端使用指南与 12 页管理后台运维手册 |
| [**术语表**](./docs/GLOSSARY.md) | 统一的产品与技术术语 |
| [**AI 上线 Runbook**](./deploy/AI_GO_LIVE.md) · [**v1.10 测试指南**](./docs/TEST-GUIDE-v1.10.zh-CN.md) | AI 自建课程生产激活闸门、Kill Switch 与 QA 测试规范 |

---

## 核心亮点：AI 自建课程

自 v1.7.0 引入并在 v1.11.0 持续加固的个人 AI 学习闭环：

- **从任意问题建课**：输入问题、关键词、主题或书名，并设置目标水平、可用时间、语言、数学/代码偏好和讲解深度。
- **先审蓝图再生成**：AI 生成章节、课时、概念关系与时长；用户可以改标题、排序、隐藏课时，再确认生成。
- **结构化讲义**：支持稳定深链、阅读位置恢复、按需生成下一课和保留旧版本的安全重生成。
- **三种解释动作**：简单一点、深入一点、换个例子，结果会持久保存。
- **理解测评**：每次固定三题，提供逐题反馈、误区、掌握度证据和唯一下一步建议，不向客户端泄露答案键。
- **课程 AI Tutor**：按项目保存会话，自动理解当前课时，可跨课时延续学习上下文。
- **严格私有隔离**：只有创建者和管理员可访问；不会进入搜索、推荐、Sitemap、学位、公开证书、积分或徽章体系。
- **成本与可靠性保护**：数据库 Outbox、独立 Worker、幂等重试、Provider checkpoint、并发限制、预算预留/结算、BYOK 隔离和管理员 kill switch。

功能由 `AI_PERSONAL_COURSES_ENABLED` 和数据库运行时开关共同控制。关闭时 Web 会隐藏入口，API/Worker fail-closed，但历史在途请求仍会由 janitor 完成保守成本结算。

---

## 功能总览（What is included）

### 学员

- 用一个问题、关键词、主题或书名创建私人 AI 课程,先编辑课程蓝图再生成课时
- 学结构化 AI 讲义,按需要「简单一点 / 深入一点 / 换个例子」,完成三题理解测评,再用课程级 AI Tutor 继续学
- AI 助教的引用是 `src` 标签 `TYPE:ID:TITLE:URL`(course / degree / hackathon / site / lesson),指向来源页面,不带视频时间戳 —— 时间戳(`positionSec`)只属于笔记
- 跨刷新与登录态恢复上次课时与阅读位置
- 浏览已发布课程、学位、讲师与黑客松(站内报名或外部链接,按活动配置)
- 在活动详情填写站内报名表，提交成功即为「已报名」。开启邀请的活动支持选填推荐码，邀请链接会自动带入。
- 在「我的学习 → 我的黑客松」查看状态。在活动详情的「参赛作品」里保存草稿或正式提交，按活动要求提供演示、仓库、视频和网盘分享链接。
- 免费 / 付费 / 公益三类课程都可见,不静默隐藏某一类
- 报名免费内容并跟踪课时完成
- 完成全部课时后拿课程证书;完成学位下全部课程后拿学位证书
- 证书列表页下载 `.svg` 文件,详情页的「下载 PDF」走浏览器打印对话框另存
- 在学员后台查看订单、证书、通知、账号绑定与 AI 偏好
- 通过公开验证页核验有效证书

### 讲师与管理员

- 独立控制个人课程可用性与平台 AI 预算,查看队列 / Provider / 成本指标,处理告警,带审计地重放符合条件的 DLQ 任务
- 通过 12 个后台管理页面管理课程、模块、课时、学位、讲师、用户、徽章、黑客松、企业咨询、评价、AI 配置（5 页签 `/admin/ai`）与系统设置（13 页签白标 CMS `/admin/settings`）
- 在活动编辑页配置精选排序、举办方式、海报、报名表、作品材料和邀请积分。进入「活动管理」查看报名名单、导出邀请统计、查看和评审作品。获奖者在「我的证书」查看黑客松证书。
- 用 16 张 CMS 配置表驱动导航、页面文案、枚举、行业、证言、搜索词与页脚内容;CMS 后台写路径收口在显式 DTO→Prisma 字段映射,表里没有的字段丢弃并告警而不是报 500
- 基于真实存储事件查看审计日志与运营看板
- 配置邮箱密码（≥12 位，含大小写字母 + 数字 + 特殊符号）与 Google/GitHub OAuth。**SAML 尚未完整交付**:provider 被登录列表过滤掉,`GET /auth/sso.saml/start` 恒 400,当前不能当浏览器登录方式用
- 主题现状：前端当前固定为统一亮色模式（`apps/web/src/stores/themeStore.ts`），未开放实时暗色模式切换

### 可靠性与产品保障

- 匿名学位接口只暴露已发布内容
- API 失败渲染明确的重试态,而不是假装「没有内容」
- 缺少 AI Provider、冻结的 Go 实现里未完成的 AI / URL 导入功能返回 503,不返回伪造的成功数据
- 支付永远不作为课程或学位完成的证明
- 证书撤销后仍可审计;唯一键 `(userId, type, refId)` 意味着撤销的证书仍占着这个位置,重复完成同一内容不会再签发新证书
- 报名授权走 `EnrollmentGrant` 账本:同一目标可并存 order / degree / direct 多条来源授权,退款只撤销对应来源那一条,不再互相覆盖
- 邀请归因以首次成功报名为准。取消单独统计，已发积分保留，重报不会重复发奖。
- 通知链接只指向真实存在的后台路由
- 弹窗与抽屉具备可访问名称、Esc 关闭、焦点陷阱与焦点还原
- 生产请求体大小限制在反向代理层就生效,请求到 API 前已被裁剪
- 个人 AI 课程只有创建者与管理员可见,不进公开发现与学位路径,不发放积分、徽章与正式证书
- AI 生成使用事务性 outbox 投递、Provider checkpoint、每用户并发上限、原子预算预留与保守的崩溃 / 超时结算

---

## 1. 架构总览

```mermaid
flowchart LR
  subgraph CLIENT["客户端 (apps/web, React 19 SPA)"]
    UI["路由 + 页面<br/>(React Router 7)"]
    STATE["Zustand stores<br/>+ React Query cache"]
  end

  subgraph API["API (apps/api, NestJS 11)"]
    AUTH["Auth<br/>(email 密码 / Google·GitHub OAuth)"]
    DOMAIN["37 domain modules<br/>courses / learning projects / AI jobs<br/>orders / progress / assessments<br/>tutor / operations / ai / ..."]
    CMS["CMS<br/>(16 张配置表,<br/>后台可改零硬编码)"]
    HEALTH["/api/v1/health + /api/v1/health/ready<br/>(redis / mysql / minio 三件套)"]
    WORKER["独立 AI Worker<br/>BullMQ / budget / checkpoint"]
  end

  subgraph DATA["数据 & 基础设施"]
    MYSQL[("MySQL 8.0<br/>70 models")]
    REDIS[("Redis 7<br/>throttler store")]
    S3[("MinIO / S3<br/>对象存储")]
  end

  LLM["OpenAI-compatible Provider<br/>(管理员配置 + Verify 后启用)"]
  OAUTH["Google / GitHub OAuth"]

  UI -->|HTTPS / JWT| AUTH
  UI -->|HTTPS| DOMAIN
  UI -->|HTTPS| CMS
  UI -->|可选| LLM
  AUTH -->|可选| OAUTH
  DOMAIN --> MYSQL
  DOMAIN --> REDIS
  DOMAIN --> S3
  DOMAIN -->|AI 调用| LLM
  DOMAIN --> REDIS --> WORKER
  WORKER --> MYSQL
  WORKER -->|AI 调用| LLM
  AUTH --> MYSQL
  AUTH --> REDIS
  CMS --> MYSQL

  subgraph FROZEN["冻结区（不在生产路径）"]
    GO["apps/api-go<br/>(Go/Fiber 参考实现,迁移停在 Phase 3)"]
  end
  GO -. "冻结参考,不接生产流量" .-> MYSQL
```

**关键设计原则**:
- **配置驱动**:后台可改的文案/枚举/导航/品牌色全部走 16 张 CMS 表,**源码零硬编码**(white-label 可改名/换色/换文案不改代码);CMS 后台写路径收口在显式 DTO→Prisma 字段映射,DTO 里表里没有的字段丢弃并告警,不会 500
- **可插拔 auth**:`AUTH_PROVIDERS` 列表配置,email 密码 / OAuth Google / OAuth GitHub 任意组合。**SAML 尚未完整交付**:provider 被登录列表过滤掉,`GET /auth/sso.saml/start` 恒 400,当前不能当登录方式用
- **横向扩展**:Redis throttler store 让多实例部署时 rate limit 共享计数
- **白盒 + 闭源友好**:mock 支付 / 退款在生产 503,真实业务依赖 webhook(未启用前关闭);付费课程当前引导到企业咨询通道
- **可观测**:`/api/v1/health/ready` 暴露 mysql/redis/minio 三件套状态
- **Go 迁移已冻结**:`apps/api-go` 是参考实现,迁移停在 Phase 3,从未接生产流量 —— `deploy/nginx.conf` 只 upstream `api:8080`,`docker-compose.production.yml` 里没有 Go 服务。**该目录不能删**:`go build ./...` 在 `scripts/ai-course/run-contracts.mjs` 里执行,CI 的 `ai-contracts` job 跑它,`publish-images` 又依赖 `ai-contracts`,删掉会直接阻断生产镜像发布
- **设计 token 与固定亮色**:全站颜色只走 `apps/web/src/styles/tokens.css`（规则见 `apps/web/DESIGN.md`）。`apps/web/src/stores/themeStore.ts` 当前固定全站为日光亮色模式（清除 `.dark` class 并固定 `data-theme="light"`，不提供实时暗色切换）；恒定深底卡片/hero/toast 使用 `bg-neutral-950` + `text-ink-fg`。`node apps/web/scripts/migrate-ink-surface.mjs --check` 校验表面/文字配对。
- **字体自托管**:不依赖外部 CDN，`@fontsource` + 本地 Satoshi，OFL-1.1 已入扫描白名单。

---

## 2. 代码地图

```text
OpenGravity/                              pnpm monorepo（仓库根目录）
├── apps/
│   ├── api/                                NestJS 11 REST API (port 8080)
│   │   ├── src/main.ts                     入口 + helmet CSP + 全局 ValidationPipe
│   │   ├── src/worker.ts                   独立 BullMQ AI Worker 入口
│   │   ├── src/app.module.ts               根 module + ThrottlerModule(Redis store)
│   │   ├── src/modules/                    37 domain modules（见 §4）
│   │   ├── src/common/                     共享: guards / filters / pipes / redis / prisma
│   │   └── prisma/                         seed 脚本 (seed.ts / seed-cms / bootstrap-production)
│   │
│   ├── api-go/                             Go/Fiber 冻结参考实现（迁移停在 Phase 3，禁止生产切流）
│   │   ├── cmd/server/                     服务入口 + 路由挂载
│   │   ├── internal/                       handler / service / repo / middleware
│   │   ├── db/                             sqlc queries + SQL migration
│   │   ├── api/                            OpenAPI 契约 + 生成代码
│   │   ├── docs/                           Phase 0–3 迁移记录与最终验证报告
│   │   └── test/e2e/                       dockertest 真实 MySQL 回归
│   │
│   └── web/                                React 19 SPA (port 5500)
│       ├── src/router.tsx                  React Router 7 路由树 + lazy split
│       ├── src/features/                   15 个业务域: home / courses / degrees / hackathons / auth / admin / ...
│       ├── src/components/                 共享 UI: Layout / WebAssistant / 错误页 / 卡片
│       ├── src/stores/                     Zustand: auth / theme / webAssistant
│       ├── src/lib/                        api 客户端 / 各域 api wrapper / auth 适配器
│       └── e2e/                            Playwright 浏览器 smoke
│
├── packages/
│   └── shared-types/                       前后端共享 TS 类型 (zero deps)
│                                         （dist/ 是入库的构建产物，CJS 消费方直接加载）
│
├── prisma/
│   ├── schema.prisma                       70 models / 145 索引与唯一约束
│   └── migrations/                         30 已提交迁移
│
├── deploy/                                 生产部署工具集
│   ├── api-entrypoint.sh                   API 容器启动（不执行 migration）
│   ├── migration-entrypoint.sh             一次性 migrate deploy → seed cms → bootstrap
│   ├── generate-production-env.mjs         生成 .env.production (random secrets)
│   ├── validate-production-env.mjs         校验生产 env 占位符
│   ├── nginx.conf                          反向代理 + SPA fallback + 静态资源
│   └── README.md                           完整发布 / 回滚 / 备份 SOP
│
├── scripts/                                本地装配、发布门禁与扫描
│   ├── setup-demo.sh                       一键本地环境（docker + install + migrate + seed）
│   ├── scan.sh                             密钥 + 依赖协议扫描（发布门禁）
│   ├── gitleaks.toml                       gitleaks 规则与白名单
│   ├── scan-license-allow.txt              允许的宽松依赖协议白名单
│   ├── check-doc-links.mjs                 文档链接 + 锚点体检（仓库内 Markdown 全扫）
│   ├── e2e-real-flow.mjs                   真实依赖业务流 E2E
│   └── ai-course/                          AI 课程门禁脚本
│
├── .github/workflows/                      CI / Go API / 生产部署 / automerge 机器人
├── docs/                                   用户 / 管理员 / 术语表 / 产品策略 / 路线图
│   ├── features/                           功能域规格（10 篇，按产品域拆）
│   └── user-journeys/                      用户旅程（10 篇，按角色拆）
├── docker-compose.yml                      dev: mysql + redis + minio
├── docker-compose.production.yml           prod: MySQL / Redis / MinIO / migration / API / AI Worker / Web
├── .env.example                            dev 模板
├── .env.production.example                 prod 模板
├── pnpm-workspace.yaml
└── package.json                            根 scripts (dev / test / check / e2e / deploy:*)
```

---

## 3. 业务能力矩阵(按用户角色)

| 角色 | 能做什么 | 入口 |
| --- | --- | --- |
| **未登录访客** | 浏览课程 / 学位 / 黑客松 / 讲师,搜索,查看公开讲师统计,公开证书验证 | `/`, `/courses`, `/degrees`, `/hackathons`, `/instructors/:slug`, `/verify/:serial` |
| **学员(student)** | 上述 + 注册报名 / 下单(`POST /api/v1/orders/:id/pay` 仅开发环境 `ENABLE_MOCK_PAYMENTS=true` 可用,生产返回 503 并引导企业咨询) / 自动获得报名 / 进度跟踪 / 笔记 / 评价 / helpful 投票 / 站内通知 / 课程 / 学位 / 黑客松 证书 | `/auth/login`, `/dashboard/*` |
| **讲师(instructor)** | 学员所有能力 + 公开讲师墙展示(自动从 `Course.instructor` 字符串回填,admin 可编辑) | `/instructors/:slug` |
| **管理员(admin)** | 所有学员能力 + 12 个后台管理页（含课程/讲师/学位/用户/徽章/黑客松/企业咨询/评价/审计/AI 5 页签运维/CMS 16 张表 CRUD）+ 草稿生成(AI) | `/admin/*` |

**关键业务规则**:
- 课程层级:`Course → Chapter(模块) → Lesson(课时) → Resource(资源)`,NanoDegree 统计课程数+课时数(不再把模块叫"章节")
- 报名获得:`POST /api/v1/orders/:id/pay`（仅开发环境 `ENABLE_MOCK_PAYMENTS=true`；生产返回 503，付费课程走企业咨询通道并由管理员人工开通）只授予报名资格，**永不签发证书**
- 证书签发:可见课时 100% 完成 → 课程证书；有效学位下全部课程完成 → 学位证书；黑客松作品判为 `winner` → 黑客松证书。三个入口都走 `issueCertificate`，按 `(userId, type, refId)` 幂等
- 订单状态机:`pending → paid → (refunded)`,并发 pay 走 `updateMany + status guard` 原子化
- 授权账本:报名授权走 `EnrollmentGrant`,唯一键 `eg_user_target_source_ref_key`(user + 目标 + 来源 + refId)。同一个目标可以同时持有 order / degree / direct 多条来源授权,退款只撤销对应来源那一条,不再互相覆盖
- 证书唯一:`@@unique([userId, type, refId])` —— 同一 (用户, 类型, 关联对象) 最多一张证书。撤销后不因重复完成课时再生成新证书,撤销语义 =「资格已被使用过」
- 黑客松取消后重报保留原邀请归因和积分流水。
- 证书下载:列表页下载的是 `.svg` 文件;详情页的「下载 PDF」走浏览器原生打印对话框,用户自己选「另存为 PDF」
- 笔记:lesson 级 + 可选 `positionSec`(视频时间点) —— 视频时间戳只属于笔记,AI 助教引用不带时间戳
- AI 助教引用:`[[src:TYPE:ID:TITLE:URL]]`(TYPE 只能是 course / degree / hackathon / site / lesson),指向来源页面,不含视频秒数
- AI 兜底:平台没有 Verified + Active 配置或上游报错 → 返回固定提示,不伪造生成结果

---

## 4. API 模块地图(37 个 domain 目录)

API 前缀 `/api/v1`,Swagger 在 `/api/docs`。下表覆盖 `apps/api/src/modules/` 下全部 **37** 个模块目录：

| 域目录 | 端点 / 模块关键能力 | 鉴权 |
| --- | --- | --- |
| **auth** | 注册 / 登录 / refresh rotation / logout / `/:providerId/{start,callback}` OAuth / 密码重置 / 账号绑定 | 公开 + Bearer |
| **users** | CRUD + 软删(`deletedAt`) + 改密 / 改角色 / 管理员重置密码 / 恢复账号 / `grant-course` / `grant-degree` | 公开 + Bearer + admin |
| **courses** | 列表(4 种 sort) / 详情 / 模块+课时+资源 CRUD / 多讲师挂载 | 公开 + admin |
| **degrees** | 学位 CRUD / 课程关联 / 学员进度 | 公开 + admin |
| **enrollments** | 报名 / `EnrollmentGrant` 授权账本 / 软删 | Bearer |
| **progress** | 课时完成 / 跨设备同步 / 课程 100% 触发课程与学位证书 | Bearer |
| **notes** | lesson 笔记 CRUD(本人编辑,可选 `positionSec`) | Bearer |
| **reviews** | 评价 CRUD / helpful 投票去重 | 公开 + Bearer + admin |
| **orders** | 创建 / 模拟支付 `POST /:id/pay`(开发,生产 503) / 取消 / 模拟退款 `POST /:id/refund`(开发,生产 503) | Bearer |
| **hackathons** | 活动配置 / 站内与外部报名 / 微信邀请与推荐码 / 报名和邀请统计 / 网盘材料提交 / 作品评审 | 公开 + Bearer + admin |
| **instructors** | 公开讲师墙(`instructors` + `expertises`,仅 published) / 统计 / 专长管理 | 公开 + admin |
| **badges** | 学员徽章 / 规则 DSL / admin CRUD / 积分排行榜 | 公开 + Bearer + admin |
| **points** | 积分流水 / 本人积分查询 | Bearer |
| **certificates** | 颁发 / 列表 / SVG 导出 / 公开验证 `/verify/:serial` | 公开 + Bearer |
| **practices** | 实践项目 CRUD / 学员开始+完成 / 评测结果 | Bearer + admin |
| **chat** | WebAssistant 会话 / 消息 / RAG 检索(Prisma `contains` 兜底) | Bearer |
| **ai** | 课程与学位草稿生成 / 管理员 Provider 配置与 Verify / 用户 BYOK 配置 | Bearer + admin |
| **learning-projects** | AI 自建课程项目创建(`202`) / 蓝图审校 / 确认生成 / 版本管理 | Bearer |
| **personal-learning** | AI 自建课程讲义阅读 / 位置恢复 / 3 种解释变体 / 3 题理解测评 | Bearer |
| **project-tutor** | AI 自建课程项目级 AI Tutor 会话与跨课时上下文问答 | Bearer |
| **ai-course-generation** | AI 课程蓝图、讲义、变体与测评生成处理器与 Schema | 内部服务 |
| **ai-jobs** | BullMQ AI 队列、Outbox Dispatcher、Worker 心跳、Lease 与 Janitor 恢复 | 内部服务 + Worker |
| **ai-model-gateway** | 统一 LLM Provider 传输层（OpenAI-compatible / Anthropic / Gemini / Ollama）与超时边界 | 内部服务 |
| **ai-budget** | 平台日预算与用户级日额度原子预留、结算与回滚 | 内部服务 |
| **ai-operations** | `/api/v1/ai-personal-courses/capabilities`、`/admin/ai-course-metrics`、运行开关、DLQ 重放与告警 | 公开 + admin |
| **learning-home** | 学员学习首页聚合(`/dashboard`)与最近学习汇总 | Bearer |
| **notification** | 站内信 / 4 类 enum / 未读计数与标记已读 | Bearer |
| **learning-events** | 客户端学习事件上报(用于分析) | Bearer |
| **enterprise** | 企业咨询 / 询价工单 / 邮件通知 | 公开 + admin |
| **uploads** | 预签名上传到 S3/MinIO 与私密附件访问校验 | Bearer |
| **url-import** | URL 解析(用于课程内容导入,YouTube / Bilibili 白名单) | admin |
| **audit** | 审计日志(IP/UA 脱敏,谁在什么时间操作了什么) | admin |
| **admin** | 看板 KPI / 趋势图表 / 待办 / 系统状态 | admin |
| **cms** | 16 张配置表(`app_settings` / `enum_translations` / `site_settings` / `page_settings` / `industries` / `testimonials` / `top_nav_items` / `footer_columns` / ...) + `sitemap` | 公开 + admin |
| **site** | 站点公开配置、导航与页脚聚合读取 | 公开 |
| **health** | `GET /api/v1/health` (liveness) / `/health/ready` (mysql+redis+minio) / `/health/ai-worker` | 公开 |
| **prisma** | Prisma Client 生命周期管理与全局数据库连接模块 | 内部共享模块 |

完整 Swagger:<http://localhost:8080/api/docs>

---

## 5. 数据模型速览

```mermaid
erDiagram
  User ||--o{ Enrollment : "1:N"
  User ||--o{ Order : "1:N"
  User ||--o{ Note : "1:N"
  User ||--o{ Review : "1:N"
  User ||--o{ Certificate : "1:N"
  User ||--o{ Notification : "1:N"
  User ||--o{ PointTransaction : "1:N"
  User ||--o{ UserBadge : "1:N  (through Badge)"
  User ||--o{ UserAiProviderConfig : "1:N"

  Course ||--o{ Chapter : "1:N (模块)"
  Chapter ||--o{ Lesson : "1:N (课时)"
  Lesson ||--o{ Resource : "1:N"
  Lesson ||--o{ Note : "1:N"
  Course ||--o{ Review : "1:N"
  Course ||--o{ Enrollment : "1:N"
  Course ||--o{ Order : "1:N (type=course)"
  Course ||--o{ CourseInstructorLink : "M:N (through Instructor)"

  NanoDegree ||--o{ DegreeCourse : "M:N (through Course)"
  NanoDegree ||--o{ Enrollment : "1:N (type=degree)"
  NanoDegree ||--o{ Order : "1:N (type=degree)"

  Hackathon ||--o{ HackathonRegistration : "1:N"
  Hackathon ||--o{ Judge : "1:N"
  Hackathon ||--o{ Sponsor : "1:N"

  PracticeProject ||--o{ PracticeCompletion : "1:N"

  ChatSession ||--o{ ChatMessage : "1:N"
  LearningEvent }o--o{ Lesson : "client telemetry"

  AuditLog }o--|| User : "actor (nullable for system)"
  Notification }o--|| User : "recipient"
```

设计要点：70 个 model、145 个索引与唯一约束、软删（`deletedAt`）统一策略、order/pay 走 `updateMany + status guard` 防并发、`AuditLog` 记录所有管理操作。报名授权不再靠 `Enrollment.source` 单字段，而是走 `EnrollmentGrant` 账本表（唯一键 `eg_user_target_source_ref_key`），同一目标可并存 order / degree / direct 多条来源授权。

---

## 6. 快速开始(5 分钟)

### 前置

- Node.js 20+
- pnpm 11.18.0 (`corepack enable`)
- Docker Desktop / Compose

### 一气呵成(推荐)

```bash
git clone git@github.com:frankfika/OpenGravity.git OpenGravity
cd OpenGravity
bash scripts/setup-demo.sh     # 自动: .env + docker up + pnpm install + migrate + 灌完整 demo
pnpm dev                        # api :8080 + web :5500
```

`scripts/setup-demo.sh` 会自动:
1. 从 `.env.example` 复制 `.env`, 用 `openssl rand -hex 32` 生成 JWT_SECRET
2. `docker compose up -d` 启 mysql / redis / minio 并等 health check
3. `pnpm install` 装根 + 所有 workspace 依赖
4. `pnpm db:generate` + `pnpm db:migrate` 应用所有迁移
5. `pnpm db:seed:demo` 灌 6 步 demo 数据(用户 / CMS 16 表 / 讲师 / 学员 / 选课 / 订单)

### 手动版(想自己看每一步的)

```bash
git clone git@github.com:frankfika/OpenGravity.git OpenGravity
cd OpenGravity
pnpm install
cp .env.example .env            # 已含 dev 默认值, 改 JWT_SECRET 即可
docker compose up -d            # 启动 mysql :3307 + redis :6380 + minio :9010
pnpm db:generate
pnpm db:migrate                 # 应用迁移
pnpm db:seed:demo               # 完整 demo 数据 (admin / 16 讲师 / 6 课程 / 学员 / 订单 / 徽章)

pnpm dev                        # api :8080 + web :5500
```

启动后会拿到:

| 服务 | 地址 |
| --- | --- |
| **Web 前端** | <http://localhost:5500> |
| **API 后端** | <http://localhost:8080/api/v1> |
| **Swagger API 文档** | <http://localhost:8080/api/docs> |
| **健康检查(redis/mysql/minio 三件套)** | <http://localhost:8080/api/v1/health/ready> |

> **局域网访问**:把 `localhost` 换成机器 IP(同 WiFi 下手机/另一台电脑可看)。Mac 用 `ifconfig | grep "inet "` 查。

---

## 7. 演示指南(给"非技术"同事 / 投资人 / 客户)

> 不用装任何东西、不用懂代码。浏览器打开 4 个页面就行。

### 3 步进系统

1. **打开** <http://localhost:5500>(让服务跑的人给你地址)
2. **登录**(任选一个账号,都已写库 — 见下方账号清单)
3. **点对应的路径** — 5 分钟看完所有能力

### 账号清单(3 个核心 + 10 个额外演示学员,任选登)

**核心账号** — `db:seed:demo` 必出,演示必用:

| 角色 | 邮箱 | 密码 | 用途 |
| --- | --- | --- | --- |
| **管理员 (主)** | `admin@opencsg.com` | `admin123` | 登 `/admin/*` 看后台所有功能 |
| **管理员 (备)** | `admin@secondplanet.local` | `admin123` | 原始 seed 账号,跟老版兼容 |
| **学员 (主)** | `student@test.com` | `123456` | 看前台,演示主用 — 已含 1 笔演示已支付订单(¥79.99) |

**10 个额外演示学员** — `db:seed:demo` 必出,给首页 KPI 凑数(让"已学完课程" / "总学习时长" / "成就徽章" 看上去真实):

| 邮箱 | 密码 | 备注 |
| --- | --- | --- |
| `alice@secondplanet.local` ~ `jack@secondplanet.local` | `123456` | 10 人 (Alice / Bob / Carol / David / Emma / Frank / Grace / Henry / Ivy / Jack),各有不同选课/实践完成/徽章组合 |

> 所有 demo 账号的 `passwordResetRequired` 已设成 `false`,登进去不会被强制改密。生产 bootstrap 账号强制强密码且需改密。

### 5 条必看路径

| # | 角色 | 路径 | 看什么 |
| --- | --- | --- | --- |
| 1 | **访客**(不用登) | <http://localhost:5500/> | 首页 8 段位、热门课程、CTA 按钮 |
| 2 | **访客** | <http://localhost:5500/courses> | 6 个 seed 课程,4 种排序(newest/recent/rating/popular) |
| 3 | **学员**(`student@test.com`) | <http://localhost:5500/dashboard/orders> | "我的订单" — 1 笔演示已支付订单(¥79.99 · 白帽黑客:数字防御) |
| 4 | **学员**(`alice@secondplanet.local`) | <http://localhost:5500/dashboard/certificates> | 完成任一已报名课程全部可见课时后查看自动签发的课程证书与 `/verify/:serial` |
| 5 | **管理员**(`admin@secondplanet.local`) | <http://localhost:5500/admin/dashboard> | 后台看板:KPI / 课程管理 6 tab / 用户管理 Drawer / 审计日志 / AI 配置 / 系统设置 |

### 管理员后台完整路径(12 个子页面)

> 全部在 `/admin/*` 命名空间下,登管理员账号后直接点侧边栏访问（`AdminLayout.tsx` 12 项与 `router.tsx` 一一对应）。

| # | 路径 | 作用 | 看点 |
| --- | --- | --- | --- |
| 1 | <http://localhost:5500/admin/dashboard> | 数据看板 | 4 KPI / 4 图表 / 待办 / 系统状态（60s 自动刷新） |
| 2 | <http://localhost:5500/admin/courses> | 课程管理 | 6 tab 编辑(`info` / `instructors` / `chapters` / `practices` / `pricing` / `publish`) + URL 导入 |
| 3 | <http://localhost:5500/admin/instructors> | 讲师管理 | 讲师 CRUD、专长（expertise）、与课程多对多关联 |
| 4 | <http://localhost:5500/admin/degrees> | 学习路径 | 学位 CRUD + 关联课程编排 |
| 5 | <http://localhost:5500/admin/users> | 用户管理 | 列表 + 行内 Drawer(7 section:基本信息 / 学习概况 / 订单 / 证书 / 积分 / 授权课程与学位 / 活动日志) |
| 6 | <http://localhost:5500/admin/hackathons> | 黑客松管理 | 7 tab 工作区(`basic` / `registration` / `registrations` / `invitations` / `sponsors` / `judges` / `submissions`)；结果公布与公开排名页尚无入口 |
| 7 | <http://localhost:5500/admin/enterprise> | 企业咨询 | 咨询工单列表 + 状态流转 |
| 8 | <http://localhost:5500/admin/badges> | 徽章管理 | 徽章 CRUD + 嵌套规则 DSL |
| 9 | <http://localhost:5500/admin/reviews> | 评价管理 | 学员评价列表 + 软删合规 + helpful 统计 |
| 10 | <http://localhost:5500/admin/audit> | 审计日志 | 谁在什么时间操作了什么(支持 entity / action / userId 过滤) |
| 11 | <http://localhost:5500/admin/ai> | AI 配置 | 5 tab 运维台(`配置` / `运行开关` / `指标` / `DLQ` / `告警`)，Provider Key 加密掩码并 Verify |
| 12 | <http://localhost:5500/admin/settings> | 系统设置 | 13 tab 白标 / CMS 配置台，直连 16 张 CMS 表 |

### 演示一条完整业务流(2 分钟)

跟着点一遍,展示从访客到学员到管理员的全链路:

1. 打开 `/`,点首页"开始学习" → 跳到 `/courses`
2. 点任一课程 → 跳到 `/courses/:id` 详情页
3. 点"立即报名" → 跳到 `/auth/login` 注册 / 登录
4. 学员登录后 → 回课程详情,免费/公益课点"立即报名"直接开通；付费课点"联系顾问购买"跳 `/enterprise` 提交咨询（仅开发环境开启 `ENABLE_MOCK_PAYMENTS=true` 时可在 `/dashboard/orders` 调 `POST /api/v1/orders/:id/pay` 模拟支付）
5. 进入 `/dashboard/learning/:courseId/lessons/:lessonId` → 完成全部可见课时后自动签发课程证书（**支付永不签发证书**）
6. **切换管理员** → 在 `/admin/users` 抽屉查看学员订单/证书/积分并可手动「授权课程/学位」(`grant-course` / `grant-degree`)；在 `/admin/audit` 查看对应审计日志
7. 切到 `/admin/courses` → 编辑课程定价 / 模块 / 资源,改完保存

### 7 个更多可点的(可选)

| 路径 | 角色 | 卖点 |
| --- | --- | --- |
| `/hackathons` | 公开 | 6 个黑客松,有 `upcoming` 的能点"报名" |
| `/instructors/sky-walker` | 公开 | 讲师墙详情页(从 `Course.instructor` 字符串回填的 6 个讲师) |
| `/instructors?expertise=Rust` | 公开 | 讲师墙按专长 chip 筛选(16 讲师 14 专长) |
| `/degrees` | 公开 | 2 个学位项目(自动统计关联课程数) |
| `/verify/:serial` | 公开 | 公开证书验证 — 学员完成全部课时后自动签发证书,管理员可在 `/admin/users` 抽屉查序列号 |
| `/admin/courses` | admin | 课程编辑 6 tab(info / instructors / chapters / practices / pricing / publish) |
| `/admin/users` | admin | 用户管理 Drawer — 7 个 section(基本信息 / 学习概况 / 订单 / 证书 / 积分 / 授权课程与学位 / 活动日志) |
| `/admin/ai` | admin | 平台 AI 5 页签运维台 — OpenAI-compatible / Anthropic / Gemini / Ollama Provider 配置、Verify、运行开关、指标、DLQ 与告警 |

### 演示数据快照

```
users: 13 (2 admin + 1 student + 10 extra)    courses: 6          degrees: 2   hackathons: 6
instructors: 16 (15 published + 1 draft)      expertises: 14      badges: 10
instructor↔expertise links: 37               course↔instructor links: 13
enrollments: 22     practice completions: 6    paid orders: 2     user badges: 8
```

### 已知边界(演示时直接告诉对方,别装作没事)

| 功能 | 当前状态 | 原因 |
| --- | --- | --- |
| **真实支付** | mock 流程,生产环境 503,UI 显示「支付未开放」 | 没接 Stripe / 微信 / 支付宝,真实支付 + webhook 验证在后续 release 单独发；付费课程当前引导到企业咨询通道 |
| **AI 助手对话** | 后台没有 Verified + Active 配置时回"AI 服务暂不可用" | 管理员在 `/admin/ai` 填写 Base URL / Model / Key 并 Verify |
| **OAuth Google/GitHub** | 默认只启 `email_password` | 在 `.env` 配 `AUTH_PROVIDERS=...` + 对应 client id/secret 即可 |
| **SAML** | 未完整交付,当前不能当登录方式用 | provider 被登录列表过滤掉,`GET /auth/sso.saml/start` 恒 400;缺 SP-initiated 起始端点,只有 POST 回调能校验 SAMLResponse |
| **真实邮件发送** | 询价通知默认只落库 | 设 `RESEND_API_KEY` + `MAIL_FROM` 即发邮件 |

### 启停命令速查

```bash
# 启动
pnpm dev                          # API + Web(热更新)
pnpm dev:api                      # 只 API
pnpm dev:web                      # 只 Web

# 看进程
lsof -iTCP:8080 -iTCP:5500 -sTCP:LISTEN

# 停
pkill -f "nest\|vite"

# 跑测试
pnpm check          # lint + test + build
pnpm e2e            # Playwright 浏览器 smoke (前端壳层 + 路由)
pnpm e2e:real       # 真实依赖 E2E 业务流 (需先起 MySQL+Redis+MinIO+API)
```

---

## 8. 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 同时起 API + Web (热更新) |
| `pnpm dev:api` / `pnpm dev:web` | 单独起一个 |
| `pnpm test` | API Jest + Web Vitest + deploy 校验 |
| `pnpm check` | lint + 全量测试 + 前后端生产构建(发版前必跑) |
| `pnpm lint` | 全 workspace lint/typecheck |
| `pnpm build` | API + Web 单独构建(产物到 `apps/*/dist/`) |
| `pnpm e2e` | Playwright 浏览器 smoke(自动起 dev server) |
| `pnpm e2e:real` | 真实依赖 E2E 业务流(MySQL+Redis+MinIO+API 启动后跑, CI 自动) |
| `pnpm db:migrate` | 开发环境迁移 |
| `pnpm --filter @secondplanet/api db:migrate:prod` | 生产环境迁移(只 apply,不创建新迁移) |
| `pnpm db:seed` | dev 种子数据(6 课程 / 2 学位 / 6 黑客松) |
| `pnpm db:seed:demo` | 完整 demo 数据(6 步: 用户 / CMS / 16 讲师 / 学员 / 选课 / 订单 / 徽章) |
| `pnpm setup:demo` | **新同事开箱** — `bash scripts/setup-demo.sh` 一键(docker + install + migrate + seed) |
| `bash scripts/scan.sh` | 密钥 + 依赖协议扫描(发布门禁) |
| `pnpm docs:check` | 文档链接 + 锚点严格体检(`node scripts/check-doc-links.mjs --strict`) |
| `pnpm db:studio` | Prisma Studio |
| `pnpm deploy:generate-env` | 生成 `.env.production`(random secrets + image SHA) |
| `pnpm deploy:validate` | 校验生产 env 配置(无占位符 / 必填项) |
| `pnpm check:go` | Go 编译 + vet + 非 Docker 测试(`apps/api-go` 冻结,但必须保持能编译) |
| `cd apps/api-go && go build ./... && go vet ./...` | Go API 编译 + 静态检查 |

---

## 9. 环境变量(关键)

完整模板:[`.env.example`](./.env.example) / [`.env.production.example`](./.env.production.example)

| 变量 | 用途 | 必填 | 生产要求 |
| --- | --- | --- | --- |
| `DATABASE_URL` | MySQL 连接 | ✓ | 独立账号,非 root |
| `JWT_SECRET` | JWT 签名 | ✓ | ≥32 字符,`openssl rand -hex 32` |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | 缓存 + 限流 + BullMQ AI 队列（可选 `REDIS_DB`；代码不使用 `REDIS_URL`） | ✓ | 独立密码实例 |
| `CORS_ORIGIN` | Web 来源白名单 | ✓ | 只填正式域名 |
| `AUTH_PROVIDERS` | 启用的登录方式列表 | ✓ | `email_password` / `oauth.google` / `oauth.github` 逗号分隔 |
| `AUTH_OAUTH_*` | Google / GitHub OAuth | 可选 | 生产回调用 HTTPS |
| `ENABLE_MOCK_PAYMENTS` | 开发环境模拟支付开关 | 可选 | **生产保持 `false`**，mock 接口在生产返回 `503` |
| `MINIO_*` / `S3_*` | 对象存储 | ✓ | 生产用 S3, dev 用 MinIO |
| `AI_KEY_ENCRYPTION_KEY` | 加密后台/用户 AI key 的服务端主密钥（不是 Provider Key） | ✓ | 64 位 hex(32 字节) |
| `AI_PERSONAL_COURSES_ENABLED` | AI 自建课程部署级功能开关 | 可选 | 默认 `false`，生产开启需通过 staging 门禁 |
| `AI_PLATFORM_DAILY_BUDGET_USD` | 平台 AI 日预算上限（USD） | 开启 AI 时必填 | 需同时配 `AI_FEATURE_DAILY_BUDGET_RATIOS` |
| `AI_OPS_ALERT_WEBHOOK` | AI 运维告警 HTTPS Webhook | 开启 AI 时必填 | 生产环境开启个人课程时强制 HTTPS |
| `BOOTSTRAP_DATA` | 首次启动写 admin + 示例学员 | 可选 | 首次 `true`,之后 `false` |
| `ENTERPRISE_NOTIFY_EMAIL` | 企业询价通知邮箱 | 可选 | 不填则只落库 |

### 可插拔 auth 示例

```bash
# 仅邮箱密码
AUTH_PROVIDERS=email_password

# 邮箱 + Google OAuth
AUTH_PROVIDERS=email_password,oauth.google
AUTH_OAUTH_GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
AUTH_OAUTH_GOOGLE_CLIENT_SECRET=xxx
AUTH_OAUTH_GOOGLE_REDIRECT_URI=https://opengravity.example.com/auth/oauth/callback

# 全部（当前实际可用的三种；sso.saml 尚未完整交付，不会出现在登录按钮中）
AUTH_PROVIDERS=email_password,oauth.google,oauth.github
```

---

## 10. 部署架构

```mermaid
flowchart TB
  USER(["用户浏览器"])
  NGINX["Nginx<br/>(reverse proxy + TLS)"]
  WEB["Web container (${WEB_IMAGE})<br/>(dist/ 静态)"]
  API["API container (${API_IMAGE})<br/>(Node 20, port 8080)"]
  WORKER["AI Worker (${API_IMAGE})<br/>(BullMQ / budget / checkpoint)"]
  MIGRATION["Migration one-shot (${API_IMAGE})<br/>(migrate deploy + bootstrap)"]
  MYSQL[("MySQL 8.0<br/>持久化")]
  REDIS[("Redis 7<br/>限流 + BullMQ + 缓存")]
  MINIO[("MinIO / S3<br/>对象存储")]

  USER -->|HTTPS| NGINX
  NGINX -->|/static| WEB
  NGINX -->|/api/*| API
  NGINX -->|/ai-academy/*| MINIO
  MIGRATION --> MYSQL
  API --> MYSQL
  API --> REDIS
  API --> MINIO
  REDIS --> WORKER
  WORKER --> MYSQL
```

**8 个 Compose 服务**（`docker-compose.production.yml`：`mysql` / `redis` / `minio` / `minio-init` / `migration` / `api` / `ai-worker` / `web`，外加宿主机 Nginx 反向代理）：应用镜像通过 `${API_IMAGE}` 与 `${WEB_IMAGE}`（基础组件通过 `${MYSQL_IMAGE}` / `${REDIS_IMAGE}` / `${MINIO_IMAGE}` / `${MINIO_MC_IMAGE}`）按环境注入，**不可变部署**（镜像 SHA 与 git commit 绑定）。

**发布流程**:
1. `pnpm check` 必过
2. `pnpm deploy:generate-env --domain opengravity.example.com --admin-email x --student-email y --image-sha $(git rev-parse HEAD)` 生成 `.env.production`
3. `pnpm deploy:validate` 校验
4. `scp` 上传 + `docker compose -f docker-compose.production.yml up -d`
5. 一次性 `migration` 服务完成 `prisma migrate deploy` + `seed-cms` + `bootstrap-production`(空库首次)，成功后 API 与独立 `ai-worker` 才启动；API/Worker 自身不执行 migration

完整 SOP + 回滚 + 备份:见 [`deploy/README.md`](./deploy/README.md)

### 10.1 生产部署实操(当前路径:直连 SSH,不走 GitHub Actions)

> **本仓库的 GitHub Actions 目前不可用。** 组织账单被锁,所有 job —— 包括 `Deploy production` 的 `workflow_dispatch` —— 根本没启动就失败,原始报错:
>
> > The job was not started because recent account payments have failed or your spending limit needs to be increased.
>
> 账单修好之前,**一律走 SSH 手工部署**。工作流文件 `.github/workflows/deploy-production.yml` 仍然描述了发版的标准形态,可作参考,但不要浪费一次 run 去试。

生产机自己拉源码:仓库已注册只读 deploy key,服务器直接 clone 对应 commit,不需要上传压缩包。

| 项 | 值 |
|------|------|
| 主机 | `49.234.25.35`(腾讯云轻量应用服务器,上海) |
| 账号 | `ubuntu`(`sudo` 免密;root 的 SSH 已禁用) |
| 本机私钥 | `~/Documents/secretkey/serverdeploy.pem`(RSA 2048,权限 `0600`) |
| 部署根目录 | `/opt/secondplanet-enterprise/`(`current` 软链 → `releases/<40 位 SHA>`) |
| 生产配置 | `shared/.env.production`(`0600`;所有 secret 都在这里 —— 只在服务器上 grep,绝不把值写进仓库或文档) |
| 备份 | `shared/backups/<UTC 时间戳>/`(`mysql.sql` + `minio/` + `manifest.txt`) |
| 服务器 deploy key | `~/.ssh/sp_git_deploy`(只读;已在 GitHub 注册为 deploy key) |

**第 1 步 —— 提交并推送。** release 目录以 commit SHA 命名,所以服务器 fetch 之前这个 commit 必须已经在远端:

```bash
git add -A && git commit -m "..." && git push origin main
```

推送用 HTTPS:GitHub 的 SSH 端点会拒绝部分网络来源的连接(`Connection closed by <ip> port 22`)。用 `gh auth setup-git` 配好 HTTPS remote。

**第 2 步 —— 清磁盘。** 40G 盘常年 85–93%。占空间的是 Docker 镜像,不是 `releases/`(每个 release 才 ~15M):每个 API 镜像 1.4G,旧版本堆着不动。**构建前必须清**,否则直接 `no space left`:

```bash
ssh -i ~/Documents/secretkey/serverdeploy.pem ubuntu@49.234.25.35 \
  'docker image prune -f && docker builder prune -f'
```

**当前正在运行**的那版镜像要留着 —— 它是回滚目标,而且运行中的容器引用着它,`docker image prune` 不会动它。

**第 3 步 —— 在服务器上拉源码。** release 目录名用完整 40 位 SHA:

```bash
SHA=$(git rev-parse main)
ssh -i ~/Documents/secretkey/serverdeploy.pem ubuntu@49.234.25.35 "
  R=/opt/secondplanet-enterprise/releases/$SHA
  mkdir -p \"\$R\" && cd \"\$R\"
  git init -q
  git remote add origin git@github.com:frankfika/OpenGravity.git 2>/dev/null
  git fetch --depth 1 origin main
  git checkout -q FETCH_HEAD
  git rev-parse HEAD"
```

**第 4 步 —— 先备份再校验。** 动任何东西之前先备份正在跑的那版:

```bash
DEPLOY=/opt/secondplanet-enterprise; ENV=$DEPLOY/shared/.env.production
current=$(readlink -f $DEPLOY/current)
RELEASE_SHA=$(basename "$current") "$current/deploy/backup-production.sh" "$ENV" "$DEPLOY/shared/backups" </dev/null
node $DEPLOY/releases/$SHA/deploy/validate-production-env.mjs $ENV
```

**第 5 步 —— 在主机上构建镜像。** 中国区构建走国内镜像源,缓存热了也要 10–20 分钟:

```bash
ARGS="--build-arg BUILDKIT_SYNTAX=docker.m.daocloud.io/docker/dockerfile:1.7 \
  --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:22.18.0-bookworm-slim \
  --build-arg NGINX_IMAGE=docker.m.daocloud.io/library/nginx:1.28.0-alpine \
  --build-arg DEBIAN_MIRROR=mirrors.tencentyun.com \
  --build-arg NPM_CONFIG_REGISTRY=https://registry.npmmirror.com"
DOCKER_BUILDKIT=1 docker build --progress=plain $ARGS --target api -t secondplanet-api:$SHA $RELEASE
DOCKER_BUILDKIT=1 docker build --progress=plain $ARGS --target web -t secondplanet-web:$SHA $RELEASE
```

`NPM_CONFIG_REGISTRY` **对 pnpm 无效** —— 镜像里 pnpm 仍走 `registry.npmjs.org`。单个包 17–23 秒、偶尔 `error 23` 重试是正常的,不是网络故障。

**第 6 步 —— 切流并做健康检查。** 一次性 `migration` 服务负责 `prisma migrate deploy`;它干净退出后 API 和 `ai-worker` 才启动:

```bash
API_IMAGE=secondplanet-api:$SHA WEB_IMAGE=secondplanet-web:$SHA \
  docker compose --env-file $ENV -f $RELEASE/docker-compose.production.yml \
  up -d --no-build --wait --wait-timeout 240
curl --fail http://127.0.0.1:8088/healthz
curl --fail http://127.0.0.1:8088/api/v1/health/ready
```

**第 7 步 —— 收尾。** 健康检查过了再写镜像清单、切 `current` 软链:

```bash
printf 'API_IMAGE=secondplanet-api:%s\nWEB_IMAGE=secondplanet-web:%s\n' "$SHA" "$SHA" > $RELEASE/.release-images
ln -sfn $RELEASE $DEPLOY/current
docker image prune -f
```

**第 8 步 —— 确认迁移真的落库。** compose 绿灯**不等于** schema 变了:`prisma migrate deploy` 退出 0 只代表命令没报错,必须查账本和字段:

```bash
ENV=$DEPLOY/shared/.env.production
DBU=$(grep -oP 'DATABASE_URL=mysql://\K[^:]+' $ENV)
DBP=$(grep -oP 'DATABASE_URL=mysql://[^:]+\:\K[^@]+' $ENV)
DBN=$(grep -oP 'DATABASE_URL=mysql://[^/]+/\K[^?]+' $ENV)
docker exec ai-academy-mysql-1 mysql --default-character-set=utf8mb4 -u"$DBU" -p"$DBP" "$DBN" \
  -e "SELECT migration_name, finished_at IS NOT NULL AS applied, rolled_back_at IS NOT NULL AS rolled
      FROM _prisma_migrations ORDER BY started_at DESC LIMIT 8;"
```

MySQL CLI **必须**加 `--default-character-set=utf8mb4`,否则写进去的中文会变乱码。

**回滚。** `current/.release-images` 里存着上一版的镜像 tag。健康检查失败时,用上一版镜像 + 上一版 compose 文件重新拉起,并确认站点恢复。数据库迁移只前向执行 —— 回滚镜像前先确认新迁移和旧代码兼容。

```bash
current=$(readlink -f $DEPLOY/current)
old_api=$(sed -n 's/^API_IMAGE=//p' "$current/.release-images")
old_web=$(sed -n 's/^WEB_IMAGE=//p' "$current/.release-images")
API_IMAGE=$old_api WEB_IMAGE=$old_web \
  docker compose --env-file $ENV -f "$current/docker-compose.production.yml" \
  up -d --no-build --wait --wait-timeout 240
```

**运维注意事项**:

- 生产 `sshd` **只认 RSA 客户端密钥**;ed25519 会在 preauth 阶段被静默拒绝(`auth.log` 里没有 `Failed publickey`)。
- `docker image prune -a` 会把上一版镜像删掉。`current/.release-images` 只记了当前在跑的那版,想多留一级回滚点就先记下旧 tag 再清。
- `.env.production` 里按 digest 钉住的基础镜像(`repo:tag@sha256:...`)在 prune 后依然可用;`docker images` 显示成 `<none>` tag 只是列表显示问题,用 `docker image inspect "<完整 digest 引用>"` 验证。
- 服务器到 GitHub 的 SSH 带宽很慢(每分钟几十 MB)。release 大的时候,上传压缩包比让服务器 clone 快。
- 备份目录里有 `.incomplete` 标记的说明没跑完,**不能**用来恢复。

**测试环境与演示账号**：线上站点同时作为测试环境（生产库已绑定下述测试账号，2026-11-29 验证可登录；Swagger 仅开发环境暴露，生产不开放）。

**完整测试手册（分步操作 + curl 冒烟脚本 + 黑客松报名检查清单）：[docs/QA_TEST_GUIDE.md](./docs/QA_TEST_GUIDE.md)。**

| 链接 | 用途 |
|------|------|
| `https://www.secondplanet.cc` | 站点首页 |
| `https://www.secondplanet.cc/hackathons` | 黑客松列表（本次上线重点功能） |
| `https://www.secondplanet.cc/admin` | 管理后台入口（需管理员账号） |
| `https://www.secondplanet.cc/api/v1/health/ready` | 就绪探针，预期 `{"status":"ok"}` |
| `https://www.secondplanet.cc/healthz` | 存活探针，预期返回 `ok` |

管理后台各页面（均需管理员登录，2026-11-30 实测全部可达）：

| 链接 | 页面 |
|------|------|
| `https://www.secondplanet.cc/admin/dashboard` | 数据看板 —— KPI 总览 |
| `https://www.secondplanet.cc/admin/courses` | 课程管理 |
| `https://www.secondplanet.cc/admin/instructors` | 讲师管理 |
| `https://www.secondplanet.cc/admin/degrees` | 学习路径（学位）管理 |
| `https://www.secondplanet.cc/admin/users` | 用户管理 |
| `https://www.secondplanet.cc/admin/hackathons` | 黑客松管理 |
| `https://www.secondplanet.cc/admin/hackathons/:id` | 黑客松编辑器（从列表点进去，`:id` 换成实际活动 ID） |
| `https://www.secondplanet.cc/admin/hackathons/:id/people` | 黑客松人员 —— 报名 / 邀请 / 作品 |
| `https://www.secondplanet.cc/admin/enterprise` | 企业咨询 |
| `https://www.secondplanet.cc/admin/badges` | 徽章管理 |
| `https://www.secondplanet.cc/admin/reviews` | 评价管理 |
| `https://www.secondplanet.cc/admin/audit` | 审计日志 |
| `https://www.secondplanet.cc/admin/ai` | AI 配置 |
| `https://www.secondplanet.cc/admin/settings` | 系统设置 |

`/admin/cms` 会重定向到 `/admin/settings`，`/admin/audit-logs` 会重定向到 `/admin/audit`。

两个可直接点开测试的生产黑客松（ID 于 2026-11-30 核对）：

| 链接 | 黑客松 |
|------|--------|
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98` | 测试黑客松（进行中） |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee` | 测试专用黑客松（QA 验收场）（进行中） |
| `https://www.secondplanet.cc/admin/hackathons/a27f1569-7e51-47d9-bf2e-614cf8cf9e98/people` | 测试黑客松 —— 人员页 |
| `https://www.secondplanet.cc/admin/hackathons/f25d370d-f2d9-4971-9049-ca4c25521dee/people` | 测试专用黑客松 —— 人员页 |

演示账号（线上生产库实测可用，2026-11-30 全部验证登录通过；Swagger/API 调试走本地开发环境的 `/api/docs`）：

| 账号 | 密码 | 角色 | 说明 |
|------|------|------|------|
| `test-admin@secondplanet.cc` | `admin123` | 管理员 | 主管理员账号 |
| `test-admin2@secondplanet.cc` | `Sp@Test2026!` | 管理员 | 第二个管理员 —— 测权限边界用 |
| `test-instructor@secondplanet.cc` | `Sp@Test2026!` | 讲师 | 讲师后台 / 课程创作 |
| `test-student@secondplanet.cc` | `123456` | 学员 | 标准学员流程 |
| `test-newcomer@secondplanet.cc` | `Sp@Test2026!` | 学员 | 0 积分 / 1 级 —— 空状态测试 |
| `test-veteran@secondplanet.cc` | `Sp@Test2026!` | 学员 | 2000 积分 / 5 级 —— 进度 / 徽章测试 |
| `test-participant@secondplanet.cc` | `Sp@Test2026!` | 学员 | 150 积分 / 2 级 / 已标记黑客松参赛者 |

通过管理员 API 建号时，密码至少 12 位且必须含大写、小写、数字和符号。这样建出来的账号**首次登录不会被强制改密**，固定密码可直接用于测试。

**支付上线前置条件**(未完成前不要开启):
1. 接入真实支付网关 SDK
2. 服务端校验 webhook 签名 / 金额 / 币种 / 订单号 / 幂等键
3. 支付成功**只能**由可信 webhook 改变订单状态
4. 完成 1-3 前,生产 mock 接口 503,UI 把购买/付款/退款转入企业咨询

---

## 11. 质量门(发版前必过)

```bash
pnpm check       # lint + test + build  (全 workspace 0 错)
pnpm e2e         # Playwright 浏览器 smoke  (真后端 + 真前端)
pnpm deploy:validate   # 生产 env 校验
```

| 维度 | 当前 | 触发条件 |
| --- | --- | --- |
| API Jest | 全过（数量见上文门禁行） | `apps/api` 改 controller / service / dto |
| Web Vitest | 全过（数量见上文门禁行） | `apps/web` 改组件 / hook / lib |
| deploy 校验 | 全过（数量见上文门禁行） | `deploy/` 改校验 / 入口 / 生成脚本 |
| AI 课程 Playwright | 全过，无 Axe serious/critical 豁免 | AI Hub / 学习工作台 / 鉴权 / capability 改动 |
| 真实业务流 E2E | 全过（数量见上文门禁行） | API / DB / Redis / MinIO 业务链路改动 |
| Go API（冻结） | build / vet / 非 Docker race + 串行 dockertest 验证通过 | `apps/api-go` 改动；完整 e2e 禁止并发跑 |
| TS check | 0 错 | `pnpm -r lint` |
| Vite build | 0 错(主 bundle 不暴露 dev-only 路由) | `apps/web` 任何改动 |
| Nest build | 0 错 | `apps/api` 任何改动 |
| deploy validate | 0 占位符 | 改 `.env.production` 后必跑 |
| 密钥与协议扫描 | `bash scripts/scan.sh` 0 泄漏 | 任何引入依赖或配置文件的改动 |
| 文档链接体检 | `pnpm docs:check`（`node scripts/check-doc-links.mjs --strict`）0 失效 | 任何改动仓库内 Markdown 时 |

---

## 12. 文档地图 / Documentation

| 文档 | 适用 | 内容 |
| --- | --- | --- |
| [产品说明书](./docs/PRODUCT_MANUAL.md) | 全员 / 客户 / 售前 | 完整平台产品说明书：定位、角色、10 大功能域、旅程与边界 |
| [产品与仓库策略](./docs/PRODUCT_STRATEGY.md) | 全员 | 仓库角色 / 单仓口径 / 许可证边界 / 版本与发布 |
| [贡献指南](./CONTRIBUTING.md) | 开发者 | 分支、测试、合并约定 |
| [安全策略](./SECURITY.md) | 开发者 / 报告者 | 漏洞私下披露流程 |
| [商标声明](./TRADEMARKS.md) | 商务 | SecondPlanet / 第二星球 商标使用边界 |
| [功能域产品文档索引](./docs/features/README.md) | 产品 / 研发 / QA / 销售 | 按产品域拆的 10 篇规格（身份与登录、学习工作台、学位与访问、支付与订单、黑客松全流程、AI 课程生成、AI 运维、后台控制台、上传与导入、白标 CMS） |
| [用户旅程文档索引](./docs/user-journeys/README.md) | 产品 / 研发 / QA | 按角色拆的 10 篇端到端旅程（游客、学生选课、学生学习拿证、学生账号、AI 自建课程、参赛者、讲师、后台内容、后台黑客松、企业采购），每篇末尾标注真实断点 |
| [用户手册](./docs/USER_MANUAL.md) | 学员 | 注册 / 选课 / 学习 / 笔记 / 证书 / 黑客松报名 |
| [管理员手册](./docs/ADMIN_MANUAL.md) | admin | 课程上架 / 审核 / 黑客松编排 / CMS / 审计 |
| [术语表](./docs/GLOSSARY.md) | 全员 | 模块 / 课时 / 学位 / NanoDegree / 实践项目 |
| [产品路线图](./docs/ROADMAP-1.6.md) | 产品/技术 | 当前进度 + v1.5.5 收口 + v1.6.0 AI 学习闭环规划 |
| [Go 迁移最终验证](./apps/api-go/docs/FINAL-VALIDATION-2026-08-12.md) | 后端/测试 | Phase 2 本地验证结果、已知生产边界与切流前事项 |
| [Go 迁移执行计划](./docs/go-migration-execution-plan.md) | 架构/后端 | NestJS → Go 的 OpenAPI-first / Strangler Fig 路径 |
| [生产部署运行手册](./deploy/README.md) | 运维 | 容器编排 / Nginx / TLS / 备份 / 回滚 |
| [完整 Changelog](./CHANGELOG.md) | 全员 | 每个 release 详细 notes(命名 `vMAJOR.MINOR.PATCH`) |
| [v1.7.0 Release Notes](./docs/releases/v1.7.0.md) | 全员 | AI 自建课程版本亮点与启用说明 |
| [AI 自建课程研发计划](./docs/AI_SELF_COURSE_DEVELOPMENT_PLAN.md) | 产品 / 研发 / 运维 | 产品范围、架构、API、预算与发布门禁 |
| [AI 自建课程前端规格](./docs/AI_SELF_COURSE_FRONTEND_SPEC.md) | Web | 路由、组件、状态、响应式与无障碍规范 |
| [AI 自建课程测试策略](./docs/AI_SELF_COURSE_TEST_STRATEGY.md) | QA / 发布 | 权限矩阵、故障注入、CI 与证据规范 |
| [AI 上线 Runbook](./deploy/AI_GO_LIVE.md) | 运维 / 平台 | AI 自建课程生产激活闸门、Preflight 与 Kill Switch |
| [Prisma Schema](./prisma/schema.prisma) | 开发 | 70 model + 145 索引与唯一约束 + 30 迁移完整定义 |
| [v1.10 测试指南](./docs/TEST-GUIDE-v1.10.zh-CN.md) | QA | v1.10 版本的测试范围与用例约定 |
| [产品功能书（中文）](./docs/FEATURES.zh-CN.md) | 产品/研发/QA/销售 | 完整功能清单：功能名 / 角色 / 用途 / 功能点 / 业务规则 / 入口，按 19 个产品域组织 |
| [Product Feature Catalog（English）](./docs/FEATURES.md) | product/eng/QA/sales | The same feature catalog, organized by 19 product domains |
| [English README](./README.md) | 全员 | 英文版仓库门面：架构 / 上线状态 / 快速开始 |
| Swagger | 开发 | 启动 API 后看 `/api/docs`(在 `/api/docs-json` 拿 JSON) |

---

## 13. 贡献

```bash
git checkout -b feature/your-change
pnpm check                    # 必过
git add <specific files>      # 不要 git add . (避免误带 .env / untracked)
git commit -m "feat: ..."
git push origin feature/your-change
```

PR 必须说明:
- 行为变化(用户可见)
- 数据库迁移(`prisma migrate dev` 产物)
- 环境变量变化(更新 `.env.example` / `.env.production.example`)
- 验证结果(`pnpm check` + `pnpm e2e` 输出)

打上 `automerge` 标签的 PR,会在该 commit 上的所有工作流转绿后由 `.github/workflows/auto-merge.yml` 自动合并。详细 release notes 模板见 [`CHANGELOG.md`](./CHANGELOG.md)。

---

## 14. AI 自建课程后端（贡献者参考）

该功能采用 API + 独立 BullMQ Worker + DB outbox：创建项目返回 `202`，固定 jobId 入队，Worker 以 lease/CAS、用户并发信号量和预算 reservation 驱动 course plan、讲义、3 题测评、评分和内容变体。生产默认 `AI_PERSONAL_COURSES_ENABLED=false`；开启前必须部署 migration service 与 `ai-worker`，配置平台日预算和 Provider timeout。

Swagger `/api/docs` 包含学习项目和管理员运维接口。管理员可从规范路径 `/api/v1/admin/ai-course-metrics` 读取聚合指标，并从 `/api/v1/admin/ai-operations/dlq` 安全重放最终失败执行；Worker 健康使用独立 `/api/v1/health/ai-worker`，不会污染主站 readiness。完整上线、kill switch 与故障处理见 [管理员手册](./docs/ADMIN_MANUAL.md) 和 [生产部署手册](./deploy/README.md)。

---

## License

专有授权，保留所有权利：[`LICENSE`](./LICENSE)。SecondPlanet / 第二星球 商标不随源码许可证授权，见 [`TRADEMARKS.md`](./TRADEMARKS.md)。
