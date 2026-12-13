# OpenGravity 产品说明书

> **版本**：`v1.12.0` 开发版 · **更新日期**：`2026-11-29` · **定位**：面向产品、研发、QA、售前与企业客户的 OpenGravity 全平台产品说明书
> **单仓策略**：本仓库承载完整的 OpenGravity 平台（见 [产品与仓库策略](./PRODUCT_STRATEGY.md)），无独立社区版分叉。

---

按任务查阅 [用户手册](./USER_MANUAL.md) 或 [管理员手册](./ADMIN_MANUAL.md)。黑客松更新以仓库当前实现为准，实际功能取决于目标环境部署版本。

## 1. 产品定位与核心价值

**OpenGravity** 是一个 **AI 原生学习与知识探索平台**，将结构化课程学习、微学位体系、黑客松赛事协同、可验证证书、AI 自建个人课程与白标内容管理（CMS）整合在同一套多端架构中。

- **对个人学习者**：提供「发现课程/微学位 → 在线三栏沉浸式学习（目录 / 视频与讲义 / AI 助教）→ 笔记时间戳回跳 → 积分与徽章激励 → 结课/学位证书与公开核验」的完整闭环。
- **对赛事组织者与参赛者**：提供「自定义报名表 → 微信邀请与推荐码 → 网盘材料提交 → 作品评审 → 获奖证书」的端到端黑客松平台。
- **对 AI 深度自学者（开关受控）**：一句话输入问题、关键词、主题或书名，生成**可编辑课程蓝图**，按需生成讲义、局部讲解变体、三题理解测评与项目感知 AI 助教，且与公开课程体系严格隔离。
- **对平台运营与企业交付方**：提供 12 页一体化管理后台、16 张 CMS 白标配置表、AI 预算熔断/DLQ 重放运维台、全链路审计与脱敏，以及私有化 Docker Compose 交付能力。

---

## 2. 角色体系与权限矩阵

平台通过 `UserRole`（`student` / `instructor` / `admin`）配合后端 `RolesGuard` **默认拒绝（fail-closed）** 机制控制权限（未加 `@Roles(...)` 的受保护端点一律返回 `403`）：

| 角色 | 典型使用场景 | 核心可执行能力 | 明确边界 / 不可执行 |
| --- | --- | --- | --- |
| **游客（未登录）** | 浏览门户、课程/学位/讲师/黑客松目录、搜索与核验证书 | 浏览已发布公开内容、查看预览课时、`/verify/:serial` 核验证书、提交企业采购咨询 | 下单、报名、学习私有课时、使用 AI 助教、下载私有附件 |
| **学员（`student`）** | 选课学习、参与黑客松、管理账号偏好与 BYOK 密钥 | 免费课/学位自助报名、三栏学习与笔记、AI 助教问答、黑客松报名/邀约/提交、查看订单/证书/积分/徽章、配置个人 BYOK | 进入 `/admin/*`（统一跳 `/403`）、查看他人订单/学习项目、修改他人或已进评审的作品、自封 `winner` |
| **讲师（`instructor`）** | 平台展示型授课讲师账号 | 拥有学员全部学习能力；作为公开讲师名片展示于 `/instructors/:slug`（后台由管理员维护） | **当前无独立自助发课/改课台面**，不能读取他人学习遥测（`learning-events/lesson` 已收口仅管理员） |
| **管理员（`admin`）** | 内容运营、赛事组织、用户开通、AI 运维与白标配置 | 进入 12 页 `/admin/*` 后台：课程/章节/学位/讲师/徽章/评价管理、用户封禁与 `grant-course`/`grant-degree` 人工开通、黑客松建赛、报名与邀请统计、作品评审、AI 运维开关与 DLQ 重放、16 表 CMS 配置、审计日志检索 | 绕过生产支付关闭限制（mock 支付/退款在生产恒返回 `503`） |
| **企业采购方** | 团队培训采购或付费课程购买咨询 | 免登录通过 `/enterprise#inquiry` 提交采购/付款协助表单，由管理员在后台跟进并人工开通课程或学位 | **当前无独立企业组织/席位管理员模型** |

---

## 3. 按功能点拆解的全平台功能说明（`F-01` – `F-56`）

以下按 10 个核心产品域逐点拆解 OpenGravity 当前版本的功能点；每节均附对应的深度规格文档与角色旅程索引，详见 [`docs/features/README.md`](./features/README.md)。

### 3.1 身份认证与账号中心（`F-01` – `F-07`）

> 详细规格：[`identity-and-sso.md`](./features/identity-and-sso.md) · 用户旅程：[`student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-01` | 邮箱密码注册与智能导流 | 游客 | `/auth/register` | 校验邮箱唯一性与强密码（12–128 位，含大小写/数字/符号），`POST /auth/email_password` 注册限流 `5 req/min`；注册后依据 `useAiCourseCapability()` 决定跳 `/ai-courses/new?onboarding=1` 或 `/dashboard`，有 `?from=` 则回跳来源页 | 已上线 |
| `F-02` | 邮箱密码登录与会话刷新 | 游客 / 已注册用户 | `/auth/login` · `/login` | 邮箱统一小写归一化；Access Token（内存）+ HttpOnly Refresh Cookie 双轨刷新，登出严格匹配 Cookie 属性清除；同源 `from` 安全回跳，管理员登录直达 `/admin` | 已上线 |
| `F-03` | Google / GitHub OAuth 登录与账号绑定 | 游客 / 已登录用户 | `/auth/oauth/callback` · `/dashboard/settings/bindings` | 支持 OAuth 一键登录与已登录账号增删第三方绑定；`AuthProvider` 公开列表自动隐藏 `config` 密钥字段；保留主登录凭证防误解绑 | 已上线 |
| `F-04` | 忘记密码与邮件重置 | 游客 | `/auth/forgot` · `/auth/reset` | 先查 `/auth/password-reset/capability`，邮件服务未配置时降级提示联系管理员；重置成功撤销全部历史 Refresh Token | 已上线 |
| `F-05` | 强制首次改密与重登 | 受重置用户 | `/dashboard/settings/bindings?change-password=required` | 管理员重置密码置位 `passwordResetRequired` 后，`AuthGuard` 全站拦截放行至改密页；改密后吊销全部会话并自动登出跳 `/auth/login` 重新登录 | 已上线 |
| `F-06` | 个人主页、成就展示与通知中心 | 已登录用户 | `/profile` · `/dashboard/notifications` | 展示在学课程、已报名黑客松、收到邀请、52 周学习热力图、积分与徽章；通知中心支持 4 页签筛选与单条/批量已读 | 已上线 |
| `F-07` | SAML 2.0 SSO 企业单点登录 | 企业用户 | `/api/v1/auth/sso.saml` | Provider 已注册但缺少 `createAuthorizationUrl`，`start` 恒返 `400`，登录按钮默认过滤不展示 | **未完整交付** |

### 3.2 公开目录、检索与课程详情（`F-08` – `F-12`）

> 详细规格：[`learning-workspace.md`](./features/learning-workspace.md) · 用户旅程：[`visitor-browsing.md`](./user-journeys/visitor-browsing.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-08` | 首页学习工作区与动态模块排序 | 游客 / 学员 | `/` | 展示全站公开统计、热门课程、进行中黑客松与微学位；支持通过 CMS 后台配置首页模块排序与品牌文案 | 已上线 |
| `F-09` | 课程目录浏览与多维筛选 | 游客 / 学员 | `/courses` | 仅返回 `PUBLIC_COURSE_WHERE`（已发布且公开）课程；支持 300ms 防抖搜索、分类/难度/免费/付费/公益筛选与 24 项分页；异常态展示 `QueryErrorState` 重试 | 已上线 |
| `F-10` | 课程详情、试看与资源权限剥离 | 游客 / 学员 | `/courses/:id` | 非授权访客自动剥离非试看课时 `videoUrl` 与锁定资源链接；第三方外链课程展示直达学习入口 | 已上线 |
| `F-11` | 相似课程推荐与课程评价 | 游客 / 学员 | `/courses/:id` | `findSimilarCourses` 强制校验源课程公开态，防探测私有/草稿课；支持学员发表评分评价与有用投票 | 已上线 |
| `F-12` | `⌘K` 全局检索与公开讲师名片 | 游客 / 学员 | `/search` · `⌘K` · `/instructors` · `/instructors/:slug` | 并行聚合课程、学位、黑客松与讲师结果（单路失败降级提示）；公开讲师接口剥离 `contactEmail` 与 `notes` 私有字段，统计仅计入公开课与有效证书（完课率钳制 `[0, 1]`） | 已上线 |

### 3.3 三栏学习工作台、激励与证书（`F-13` – `F-19`）

> 详细规格：[`learning-workspace.md`](./features/learning-workspace.md) · 用户旅程：[`student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-13` | 我的学习中心与续学恢复 | 学员 | `/dashboard` · `/dashboard/learning` | 聚合公开报名与个人项目，记录最近学习课时与阅读位置，刷新或跨端登录后一键继续上次进度 | 已上线 |
| `F-14` | 三栏沉浸式学习工作台 | 学员 | `/dashboard/learning/:courseId/lessons/:lessonId` | 左栏章节大纲（进度状态）、中栏播放器（HTML5 / YouTube / Bilibili）与资料区、右栏课程 RAG AI 助教流式对话；需通过 `courseAccess.assertCanLearn` 校验 | 已上线 |
| `F-15` | 课程笔记与视频时间锚点跳转 | 学员 | 学习工作台「笔记」页签 | 支持关联视频秒数 `positionSec` 记笔记，点击时间戳按钮直接 seek 定位播放进度 | 已上线 |
| `F-16` | 完课登记与积分奖励 | 学员 | 学习工作台「标记完成」/ 90% 自动触发 | 首次完成公开课课时奖励 **10 积分**；AI 私有课仅更新项目进度，不发放平台积分；`getLearningStats` 单次查询计算连续学习天数 | 已上线（信任制完课） |
| `F-17` | 简单规则与组合规则徽章自动解锁 | 学员 | 完课/报名/实践后自动触发 | 支持单条件简单徽章（`current >= target`）与 AND/OR/NOT 嵌套 JSON 规则徽章；解锁后自动奖励对应徽章积分并去重防重领 | 已上线 |
| `F-18` | 课程实践项目提交 | 学员 | 学习工作台「实践」页签 | 公开课程绑定的 `isActive` 实践任务支持提交 GitHub/在线演示/说明与进度查询（`take: 200`）；仅限已获课程授权学员访问 | 已上线 |
| `F-19` | 结课证书唯一签发与公开核验 | 学员 / 游客 | `/dashboard/certificates` · `/dashboard/certificates/:id` · `/verify/:serial` | 100% 完成可见未删课时后在事务内签发（`@@unique([userId, type, refId])` 防并发重发）；撤销证书永久占位不可再生；列表下载 `.svg`，详情打印 PDF，`/verify/:serial` 免登录验真 | 已上线 |

### 3.4 微学位与授权账本（`F-20` – `F-23`）

> 详细规格：[`degrees-and-access.md`](./features/degrees-and-access.md) · 用户旅程：[`student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-20` | 微学位目录与有序课程路径 | 游客 / 学员 | `/degrees` · `/degrees/:id` | 匿名仅见已发布学位；展示阶段模块排序、总课时与关联公开课程（`degreeInclude` 自动剔除已删章节与隐藏课时） | 已上线 |
| `F-21` | 免费/公益学位同事务全量开通 | 学员 | `/degrees/:id` → 购买弹窗 | `free`/`charity` 学位下单即在单事务内开通学位报名、`EnrollmentGrant` 账本及旗下全部公开课程授权 | 已上线 |
| `F-22` | `EnrollmentGrant` 多来源授权账本 | 系统 / 学员 | `enrollment_grants` | 同一课程可同时保有 `order`、`degree`、`direct` 多条来源；单边退款或移课仅撤销本来源授权，其余有效来源继续保留访问权 | 已上线 |
| `F-23` | 微学位结业证书自动签发 | 学员 | 旗下末门课程完课后自动触发 | 当且仅当有效学位报名旗下**所有**关联公开课的全部可见课时均已完成时，自动签发学位证书 | 已上线 |

### 3.5 黑客松赛事全流程（`F-24` – `F-30`）

> 详细规格：[`hackathon-lifecycle.md`](./features/hackathon-lifecycle.md) · 用户旅程：[`hackathon-participant.md`](./user-journeys/hackathon-participant.md) · [`admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-24` | 赛事列表与详情展示（站内/外链双模式） | 游客 / 学员 | `/hackathons` · `/hackathons/:id` | 「正在报名」「往期活动」双标签页，隐藏 `cancelled` 赛事；列表失败展示 `QueryErrorState` 重试；外链模式直达外部报名 URL | 已上线 |
| `F-25` | 7 类字段自定义报名表与私有附件 | 参赛者 | `/hackathons/:id?register=1` | 支持单行/多行文本、单选、多选、数字、URL 与私有文件上传；草稿本地暂存，未登录自动引导回跳；`judging`/`finished`/`cancelled` 状态禁止报名与预签附件 | 已上线 |
| `F-26` | 站内报名与取消 | 管理员 / 参赛者 | `/admin/hackathons/:id/people` · `/hackathons/:id` | 提交成功立即生效，后台查看或导出名单。取消后重报保留原邀请归因 | 当前开发版 |
| `F-27` | 微信邀请、推荐码与积分 | 参赛者 / 管理员 | `/hackathons/:id?invite=<token>` · 活动管理「邀请统计」 | 支持复制微信文案和推荐码。首次报名归因，奖励受上限控制。取消单列，已发积分保留，汇总及明细可导出 | 当前开发版 |
| `F-28` | 作品草稿、提交与锁定 | 有效报名参赛者 | `/hackathons/:id`「参赛作品」 | 标题和介绍必填，演示、仓库、视频和网盘材料由主办方配置。作品正式提交后进入评审流程，评审阶段锁定编辑 | 当前开发版 |
| `F-29` | 评审与评分记录 | 管理员 / 已绑定活动评委 | `/admin/hackathons/:id/people?tab=submissions` | 管理员查看材料并记录分数、评语与结果。已绑定的活动评委具备接口评审权限，目前没有独立评委页面 | 当前开发版 |
| `F-30` | 获奖作品自动发证与防重通知 | 系统 / 参赛者 | 评审提交为 `winner` 时触发 | 判为 `winner` 自动为作品作者本人签发黑客松证书并发送通知；复评更新分数/评语前校验已存在有效证书，抑制重复通知 | 已上线（前台缺公开榜单） |

### 3.6 订单、支付与企业采购（`F-31` – `F-35`）

> 详细规格：[`payments-and-orders.md`](./features/payments-and-orders.md) · 用户旅程：[`student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md) · [`enterprise-procurement.md`](./user-journeys/enterprise-procurement.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-31` | 免费/公益内容即时免单开通 | 学员 | `/courses/:id` · `/degrees/:id` | 调 `POST /orders` 直接落库 `Enrollment` 与 `direct` 授权返回 `enrolled: true`，不产生待支付订单 | 已上线 |
| `F-32` | 付费建单与 `pendingKey` 并发去重 | 学员 | `POST /api/v1/orders` | 通过可空唯一列 `Order.pendingKey` 保障同一用户同一商品同时仅保留一条未支付订单；取消/支付后置 `NULL` 释放 | 已上线 |
| `F-33` | 订单列表、详情与协助直链 | 学员 | `/dashboard/orders` · `/dashboard/orders/:id` | 支持 5 页签状态筛选与详情查看（他人订单恒返 `404`）；生产关闭支付时展示「付款协助 / 退款协助」直链跳转企业咨询并带入订单号 | 已上线 |
| `F-34` | 模拟支付与阶梯退款 | 学员（仅开发态） | `POST /orders/:id/pay` · `/refund` | 仅当 `NODE_ENV !== 'production' && ENABLE_MOCK_PAYMENTS=true` 可用；课程未学退 100%、7 天内且 `<20%` 退 95%、其余及已学学位拒绝；**生产恒返回 `503`** | **生产未开启** |
| `F-35` | 企业采购咨询与后台人工开通 | 游客 / 管理员 | `/enterprise#inquiry` · `/admin/enterprise` · `/admin/users` | 咨询提交受 `3 req/min` 限流并可选发邮件；管理员跟进线索状态（`pending`/`contacted`/`qualified`/`closed`/`archived`），并在用户详情抽屉一键人工 `grant-course` / `grant-degree` | 已上线 |

### 3.7 AI 自建个人课程（`F-36` – `F-42`，生产默认关闭）

> 详细规格：[`ai-course-generation.md`](./features/ai-course-generation.md) · 用户旅程：[`student-ai-self-course.md`](./user-journeys/student-ai-self-course.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-36` | 一句话提问/书名/主题建课 | 学员 | `/ai-courses` · `/ai-courses/new` | 提交自然语言诉求与学习偏好，强制携带 UUID v4 `Idempotency-Key` 幂等建项并在 `SERIALIZABLE` 事务内预留预算 | **生产默认关闭**（需 `AI_PERSONAL_COURSES_ENABLED=true`） |
| `F-37` | 可编辑课程蓝图与审批物化 | 学员 | `/ai-courses/:projectId/plan` | 轮询任务状态出蓝图（上限 24 课时），支持改标题、排序、隐藏课时（`planVersion` 乐观锁），批准后物化章节课时并派发首课生成 | **生产默认关闭** |
| `F-38` | 逐节异步生成讲义 | 学员 | `/ai-courses/:projectId/learn` | 基于 BullMQ 异步生成结构化讲义块，支持阅读位置单调更新与完成本节时预生成下一课 | **生产默认关闭** |
| `F-39` | 局部讲解变体 | 学员 | 个人学习工作台段落/导师面板 | 支持「简单一点（`simplify`）」「深入一点（`deepen`）」「换个例子（`new_example`）」按需生成并落库 | **生产默认关闭** |
| `F-40` | 三题理解测评与异步主观评分 | 学员 | 个人学习工作台 `AssessmentPanel` | 课时内容就绪后按版本复用/生成 3 题测评；读接口剥离 `correctAnswer` 与评分细则；纯选择题同步出分，主观题走异步任务评分 | **生产默认关闭** |
| `F-41` | 项目/课时感知 AI 导师 | 学员 | 个人学习工作台 `ProjectTutorPanel` | 支持切换「本节 / 整课」对话范围（限流 `1/s`、`20/min`），走用户个人或受控预算配额 | **生产默认关闭** |
| `F-42` | 私有隔离与项目归档恢复 | 学员 | `/ai-courses` | AI 自建课强制 `origin='ai_personal'` + `visibility='private'`，不入公开列表/学位/积分/徽章/证书；归档自动取消在途任务 | **生产默认关闭** |

### 3.8 AI 运维、预算与 BYOK（`F-43` – `F-47`）

> 详细规格：[`ai-operations.md`](./features/ai-operations.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-43` | 个人 BYOK 多 Provider 加密管理 | 学员 / 讲师 / 管理员 | `/dashboard/settings/ai` | 支持 `gemini`/`openai`/`claude`/`minimax`/`openai-compatible`/`ollama`；`AES-256-GCM` 密文落库，`UpdateAiConfigDto` 强校验；本地 Ollama 回环仅限非生产且 `ALLOW_LOCAL_OLLAMA=true` | 已上线 |
| `F-44` | 平台全局 Provider 配置与单活验证 | 管理员 | `/admin/ai`「配置」 | 支持 7 种预设 + 自定义兼容地址；保存置 `verifiedAt=null` 并单活切换；`verify` 测试真实连通性并加 `@Throttle` 防刷 | 已上线 |
| `F-45` | 每日 USD/Token 原子预算与自动熔断 | 系统 / 管理员 | `ai_budget_reservations` | `SERIALIZABLE` 事务按 6 类功能比例分配平台日预算（默认 `$10` dev / 生产必填）；超阈值自动置位熔断开关（不阻塞用户 BYOK）；超限返 `429` + `retryAfter` | 已上线 |
| `F-46` | 队列监控、心跳、Janitor 与 DLQ 重放 | 管理员 | `/admin/ai`「指标」「DLQ」 | 展示 60m/1440m 队列、失败率与 Worker 心跳；`AiProviderDeadlineJanitor` 对超时失联任务保守记账；DLQ 支持合规失败任务 `manualRetries < 2` 人工重放 | 已上线 |
| `F-47` | CAS 运行时开关与 5 分钟自动告警 | 管理员 | `/admin/ai`「运行开关」「告警」 | 独立开关 `personalCoursesDisabled` 与 `platformProviderBudgetDisabled`（带 `expectedUpdatedAt` 防并发覆盖与审计日志）；每 60s 评估 8 项告警并经 HTTPS Webhook + 15 分钟 Redis 冷却推送 | 已上线 |

### 3.9 对象存储上传与 URL 导课（`F-48` – `F-50`）

> 详细规格：[`uploads-and-imports.md`](./features/uploads-and-imports.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-48` | 对象存储预签名直传 | 学员 / 管理员 | `POST /api/v1/uploads/sign` | 分级控制公开资源与私有附件（黑客松报名附件及历史作品附件需要权限校验）；`P2025` 写回统一转 `404` | 已上线 |
| `F-49` | 黑客松材料访问 | 参赛者 / 管理员 | 活动报名与作品详情 | 报名表可要求私有附件。作品新材料填写网盘链接及提取码，历史私有作品附件按权限下载 | 当前开发版 |
| `F-50` | 外部 URL 一键导课 | 管理员 | `/admin/courses`「URL 导入」 | 解析网页结构生成课程草稿（`short`/`medium` 限流保护）；支持单条导入与后台批量 API（`import-batch-from-urls`） | 已上线 |

### 3.10 管理后台与白标 CMS（`F-51` – `F-56`）

> 详细规格：[`admin-console.md`](./features/admin-console.md) · [`white-label-cms.md`](./features/white-label-cms.md) · 用户旅程：[`admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md)

| 编号 | 功能点 | 适用角色 | 入口路径 | 核心规则与能力说明 | 当前状态 |
| --- | --- | --- | --- | --- | --- |
| `F-51` | 12 页一体化管理后台与移动端拦截 | 管理员 | `/admin/*` | 非管理员访问统一由 `AuthGuard` 重定向至 `/403`；移动端视口由 `AdminLayout` 展示 `MobileBlocked` 桌面访问提示页 | 已上线 |
| `F-52` | 运营仪表盘与待办监控 | 管理员 | `/admin/dashboard` | 15 个并行 Prisma 查询计算今日 GMV、DAU、活跃报名与完课率（过滤软删报名与撤销证书），每 60s 自动刷新 | 已上线 |
| `F-53` | 课程、讲师、学位、徽章与评价管理 | 管理员 | `/admin/courses` · `/instructors` · `/degrees` · `/badges` · `/reviews` | 6 标签课程编辑器、讲师排序与软删、微学位关联公开课、简单/组合规则徽章配置、全局评价筛选与合规软删 | 已上线 |
| `F-54` | 用户抽屉与全链路审计日志 | 管理员 | `/admin/users` · `/admin/audit` | 6 分区用户详情抽屉（改角色、一次性重置密码、封禁/解封、`grant-course`/`grant-degree` 开通、积分 `amount` 流水）；审计日志支持大小写兼容筛选与 IP/UA 脱敏 | 已上线 |
| `F-55` | 16 表 13 标签白标 CMS 配置台 | 管理员 | `/admin/settings`（别名 `/admin/cms`） | 覆盖品牌文案、页面配置、9 类枚举翻译、行业、案例、快捷 Prompt、分类、热搜、Auth Provider、导航页脚、i18n 与日期格式；`64 KB`/深度 10 校验、`safeNavPath` 防 XSS 与 `cms-content.mapper.ts` 显式映射 | 已上线 |
| `F-56` | 动态 SEO `sitemap.xml` 与站点统计 | 游客 / 搜索引擎 | `/sitemap.xml` · `/api/v1/site/stats` | 输出公开课程（上限 1000）、已发布学位（500）与非取消黑客松（200），`Cache-Control: max-age=3600` | 已上线 |

---

## 4. 核心端到端用户旅程

平台将产品路径按角色拆分为 **10 条端到端用户旅程**（总索引见 [`docs/user-journeys/README.md`](./user-journeys/README.md)），每篇文档均追踪「入口页面 → 交互动作 → 后端调用 → 异常降级 → 真实断点」。

```mermaid
flowchart LR
  V["游客浏览与检索<br/>/courses · /degrees · /hackathons"] --> AUTH["注册 / OAuth 登录<br/>能力开关智能分流"]
  AUTH --> FREE["免费课/学位<br/>事务即时开通"]
  AUTH --> PAID["付费课/学位<br/>引导 /enterprise#inquiry"]
  PAID --> ADMIN["管理员后台<br/>人工开通课程/学位"]
  FREE --> LEARN["三栏学习工作台<br/>视频 · 笔记 · AI 助教"]
  ADMIN --> LEARN
  LEARN --> CERT["100% 完课自动发证<br/>/verify/:serial 公开核验"]

  AUTH --> HACK["黑客松报名与作品<br/>自定义表单 · 微信邀请 · 网盘材料"]
  HACK --> SUBMIT["报名通过后直接提交个人作品"]
  SUBMIT --> JUDGE["后台评审打分留痕<br/>winner 自动发奖证"]
```

| 角色 | 旅程文档 | 覆盖关键路径 |
| --- | --- | --- |
| **游客** | [`visitor-browsing.md`](./user-journeys/visitor-browsing.md) | 首页工作区、目录检索、`⌘K` 全局搜索、课程/学位详情预览、`/verify/:serial` 核验 |
| **学员** | [`student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md) | 免费报名、付费引导企业咨询、订单列表与详情「付款/退款协助」 |
| **学员** | [`student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md) | 续学恢复、音视频播放、笔记时间锚点、AI 助教、积分徽章、证书下载与核验 |
| **学员** | [`student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md) | 注册登录、强制改密重登、OAuth 绑定、个人主页、BYOK 密钥与通知中心 |
| **学员** | [`student-ai-self-course.md`](./user-journeys/student-ai-self-course.md) | 提问建课、蓝图审改、逐节生成、变体与三题测评、项目导师、归档恢复 |
| **参赛者** | [`hackathon-participant.md`](./user-journeys/hackathon-participant.md) | 站内报名、邀请码/邮箱邀约、审批跟踪、作品草稿/提交、评审锁审 |
| **讲师** | [`instructor-publishing.md`](./user-journeys/instructor-publishing.md) | 管理员代为创建讲师名片与上架课程，前台 `/instructors/:slug` 聚合展示 |
| **管理员** | [`admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md) | 活动配置、名单与邀请导出、作品评分与发证 |
| **管理员** | [`admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md) | 课程/章节/实践上架、URL 导入、微学位编排、13 标签 CMS 白标配置、AI 运维 |
| **企业** | [`enterprise-procurement.md`](./user-journeys/enterprise-procurement.md) | 咨询提交（`3 req/min` 限流）、后台线索流转、`/admin/users` 开通课程或学位 |

---

## 5. 可靠性、安全与成本保障机制

- **授权账本与退款防误撤**：`EnrollmentGrant` 记录每条 `order` / `degree` / `direct` 来源；订单退款仅撤销该订单自身授权，保留学位或人工开通的有效权限。
- **证书与订单并发不变量**：`Certificate` 强制 `@@unique([userId, type, refId])` 且撤销记录永久占位，防止重复完课刷出新证；`Order.pendingKey` 防止并发双击重复建单。
- **状态机与越权防护**：黑客松参赛提交 DTO 仅允许 `draft` / `submitted`，评审中/获奖/未通过作品禁止编辑；非管理员邀请响应剥离受邀人 PII 且校对定向邮箱；公开讲师接口严格剥离 `contactEmail`/`notes`。
- **限流与防 SSRF**：企业咨询、URL 导入、认证注册与 AI Verify 均绑定具名 `short`/`medium` 限流器；AI Base URL 强制 HTTPS 与 DNS 私有网段过滤，本地 Ollama 仅限非生产且显式 `ALLOW_LOCAL_OLLAMA=true`。
- **异步 AI 与预算熔断**：采用数据库 Outbox + 独立 BullMQ Worker + 用户级信号量 + `SERIALIZABLE` 预算预留事务 + Provider 超时保守记账，超限自动熔断平台额度而不影响用户 BYOK。
- **审计与脱敏**：后台关键操作与运行开关切换写入 `AuditLog`（支持大小写兼容筛选），记录前自动将 IPv4/IPv6 与 User-Agent 脱敏。

---

## 6. 技术架构与部署交付

```text
Browser (React 19 + Vite + Tailwind + Design Tokens)
   │
   ▼
Nginx / TLS (请求体限制、静态资源与 /api/v1 反向代理)
   ├──► NestJS API (37 个领域模块，Prisma ORM)
   │       ├──► MySQL 8 (72 Models, 149 索引与唯一约束, 30 条迁移)
   │       ├──► Redis (限流、用户并发信号量、告警冷却)
   │       └──► S3 / MinIO / RustFS (公开与私有双桶预签名)
   └──► 独立 BullMQ AI Worker (消费 Redis 队列，结算 AI 预算与检查点)

注：apps/api-go 已冻结于 Phase 3，不承接任何生产流量，仅保留编译以通过发布门禁。
```

- **部署形态**：提供标准化 [`docker-compose.yml`](../docker-compose.yml)（本地研发）与 [`docker-compose.production.yml`](../docker-compose.production.yml)（8 容器生产编排 + 一次性迁移容器 + 生产 env 自动生成与校验脚本）。
- **白标交付**：支持通过 `/admin/settings`（13 个后台标签页）无代码定制品牌文案、导航页脚、行业案例、多语言枚举与界面提示，全站设计色值统一由 Design Token 门禁校验（0 硬编码残留）。

---

## 7. 当前产品边界与路线图透明说明

为确保产品、销售与客户预期一致，以下当前系统边界与待演进项在所有文档中保持透明：

1. **生产支付通道未开放**：`POST /orders/:id/pay` 与 `/refund` 在生产环境恒返回 `503`；付费课程与学位当前统一通过「企业采购咨询 → 线下成交 → 管理员后台开通」闭环交付。
2. **SAML SSO 尚未完全交付**：`sso.saml` 尚未实现 SP-initiated 重定向授权，登录页仅开放邮箱密码及已配置的 Google / GitHub OAuth。
3. **AI 自建课程默认关闭**：需在目标环境通过真实 Provider 验收与环境变量/运行时双开关激活后方对学员开放。
4. **视频完课为信任制**：后端记录学习事件与播放进度断点，但 `completeLesson` 暂不强制校验视频播放时长百分比。
5. **讲师与企业组织模型尚在路线图**：`UserRole.instructor` 尚未关联 `Instructor` 表与独立发课工作台；平台暂无企业多租户/席位管理员模型。
6. **黑客松后续体验补强**：系统具备用于绑定评委的接口，后台可评审和打分，前台仍缺独立的非管理员评委工作台与公开获奖榜单展示。

---

## 8. 配套文档导航

| 文档 | 适用对象 | 说明 |
| --- | --- | --- |
| [中文仓库总览 README](../README.zh-CN.md) · [English README](../README.md) | 全体成员 | 架构地图、本地启动、演示账号、环境变量与 CI 门禁 |
| [中文产品功能清单](./FEATURES.zh-CN.md) · [English Catalog](./FEATURES.md) | 产品 / 销售 / QA | 按 19 个产品域整理的逐项能力与规则表 |
| [功能域规格目录](./features/README.md) | 研发 / QA / 产品 | 10 篇分域深度规格说明书 |
| [用户旅程索引](./user-journeys/README.md) | 产品 / 设计 / QA | 10 篇按角色拆分的端到端操作旅程与断点追踪 |
| [学员使用手册](./USER_MANUAL.md) | 终端学员 / 演示 | 账号、选课、学习、拿证、黑客松与个人中心操作指南 |
| [管理员运维手册](./ADMIN_MANUAL.md) | 运营 / 管理员 | 后台操作、活动配置与 AI 运维 |
| [产品术语表](./GLOSSARY.md) | 全员 | 课程、微学位、实践项目、授权账本与黑客松统一术语 |
| [生产部署手册](../deploy/README.md) · [AI 上线指南](../deploy/AI_GO_LIVE.md) | 运维 / SRE | 容器部署、迁移、备份回滚与 AI 激活预检 |
