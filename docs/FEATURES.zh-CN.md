# OpenGravity — 产品功能书

> **版本**：v1.12.0 · 2026-11-29
> **定位**：AI 原生学习与知识探索平台 —— 平台课程 / AI 自建课程 / 学位 / 黑客松 / 实践项目 / 证书 / AI 助教，端到端可上线。
> **这是什么**：系统性、按产品域的功能清单。每个功能以「功能名 · 面向角色 · 用途 · 功能点 · 业务规则 · 入口」形式描述，供产品、研发、QA、销售、客户查阅。
> **英文版**：[FEATURES.md](./FEATURES.md) ｜ 中文版：[本文](./FEATURES.zh-CN.md)
> **功能域规格**：[docs/features/README.md](./features/README.md)（10 篇）｜ **用户旅程**：[docs/user-journeys/README.md](./user-journeys/README.md)（10 篇）

---

## 0. 角色总览

| 角色 | 权限定位 | 主要场景 |
| --- | --- | --- |
| **访客 (visitor)** | 未登录，只读 | 浏览课程 / 学位 / 黑客松 / 讲师，搜索，公开证书验证 |
| **学员 (student)** | 登录用户 | 报名 / 下单 / 学习 / 笔记 / 评价 / 积分 / 证书 / 通知 |
| **讲师 (instructor)** | 学员 + 公开讲师墙 | 以讲师身份亮相（后台自动回填 + admin 可编辑） |
| **管理员 (admin)** | 全部 + 后台 | 看板 / 内容治理 / 用户 / 审计 / CMS / AI 配置 |

---

## 1. 身份与账号

> 规格：[`docs/features/identity-and-sso.md`](./features/identity-and-sso.md) · 旅程：[`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **邮箱注册** | 访客→学员 | 邮箱 + 密码 + 昵称注册 | 密码 12–128 位，必须包含大写字母 + 小写字母 + 数字 + 特殊符号 | `/auth/register` · `POST /api/v1/auth/register` |
| **邮箱登录** | 学员 | 邮箱密码登录 | Access Token 15 分钟 / Refresh Token 7 天(httpOnly Cookie) | `/auth/login` · `POST /api/v1/auth/login` |
| **OAuth 登录** | 学员 | Google / GitHub 第三方登录 | 由 `AUTH_PROVIDERS` 配置，email + OAuth 可组合（SAML 已交付但默认关闭，见下一行） | `/auth/oauth/callback` · `/api/v1/auth/:providerId/{start,callback}` |
| **SAML 单点登录** | 学员(企业) | 对接 IdP | **已交付，默认关闭**：`AUTH_SSO_SAML_*` 四项（entry point / issuer / cert / callback URL）缺任一项则 provider 根本不装载；配齐后 `GET /auth/sso.saml/start` 返回 IdP 授权地址，IdP 把断言 POST 到 `POST /api/v1/auth/sso/saml/acs` | `/auth/sso/saml/complete` · `/api/v1/auth/sso/saml/{acs,complete}` |
| **JWT 自动续期** | 学员 | Access 过期前端自动用 Refresh 续 | refresh rotation，防重放 | 前端拦截器自动 |
| **登出** | 学员 | 清内存 token + 销毁 refresh session | 多设备踢下线处理 | `/api/v1/auth/logout` |
| **找回 / 重置密码** | 学员 | 邮箱发重置链接 | 链接 30 分钟有效 | `/auth/forgot` · `/auth/reset` |
| **改密与账号绑定** | 学员 | 绑定/解绑 OAuth，设置或修改本地密码（12–128 位，含大小写+数字+符号） | 至少保留一种登录方式 | `/dashboard/settings/bindings` |
| **账号软删与恢复** | 学员 / admin | 用户走软删(`deletedAt`)不物理删除 | 删除会吊销会话；admin 可恢复 | `/api/v1/users/:id` · `/admin/users` |
| **角色管理** | admin | 更改 `student` / `instructor` / `admin` 角色 | 权限边界后台隔离（`RolesGuard`） | `/admin/users` |

---

## 2. 公开浏览与首页

> 规格：[`docs/features/white-label-cms.md`](./features/white-label-cms.md) · 旅程：[`docs/user-journeys/visitor-browsing.md`](./user-journeys/visitor-browsing.md) · [`docs/user-journeys/instructor-publishing.md`](./user-journeys/instructor-publishing.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **首页 8 段位** | 访客 | Hero+数据点 / 热门课程 / 学位 / 黑客松倒计时 / AI 助教 CTA / 讲师墙 / Footer / FAB | 讲师墙按 `orderIndex` 排序；API 出错不静默降级，显示错误态+重试；全站固定亮色模式（`themeStore.ts`） | `/` |
| **课程列表** | 访客 | 左侧多条件筛选 + 右侧排序 | 4 种排序（newest/recent/rating/popular）与筛选全部 URL 同步可分享 | `/courses` |
| **课程详情** | 访客 | 封面 / 学习要点 / 价格卡 / 章节大纲 / 试看 / 相关评价 / 相似推荐 | 免费/付费/公益三态；付费 CTA 跳 `/enterprise` | `/courses/:id` |
| **公开讲师墙** | 访客 | 讲师目录与个人详情页 | 仅展示 published 讲师；专长 chip 筛选；讲师暂无独立自助后台 | `/instructors` · `/instructors/:slug` |
| **全局搜索 (⌘K)** | 访客 | 命令面板弹出搜索，按类型分组（课程/学位/黑客松/讲师） | 200ms debounce；键盘导航 ↑↓/Enter/⌘Enter/Esc | 顶部搜索图标 · `/search` |

---

## 3. 课程学习核心

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · 旅程：[`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **课程内容层级** | 全体 | `Course → Chapter(模块) → Lesson(课时) → Resource(资源)` | 层级固定；NanoDegree 统计课程数+课时数 | `/api/v1/courses` |
| **报名** | 学员 | 免费/公益课直接报名；付费课走企业咨询或开发模拟订单 | `EnrollmentGrant` 账本支持 `order` / `degree` / `direct` 多来源并存 | `/api/v1/enrollments` |
| **三栏学习中心** | 学员 | 左章节大纲 / 中视频+笔记+字幕+资源 / 右 AI 助教 | 三层响应式断点 | `/dashboard/learning/:courseId/lessons/:lessonId` |
| **课时完成** | 学员 | 「完成本节」标记课时完成 | 全部可见课时 100% 完成自动触发课程证书（并检查学位完成） | `POST /api/v1/progress/lessons/:lessonId/complete` |
| **跨设备进度同步** | 学员 | 进度后端持久化多设备一致 | — | `/api/v1/progress` |
| **AI 助教(RAG)** | 学员 | 基于当前课程的 LLM 问答，回答带引用（引用=标题+链接，**不含视频时间戳**） | AI 回答可点开引用来源（`TYPE:ID:TITLE:URL`）；无配置时回"暂不可用" | 学习中心右栏 / 右下 FAB |

---

## 4. 评估与证书

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · [`docs/features/degrees-and-access.md`](./features/degrees-and-access.md) · 旅程：[`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **单元测评 / 评估** | 学员 | 课时级测评；进度挂钩 | 评估结果驱动分数 / 完成条件 | 学习中心 |
| **证书签发** | 学员 | 课程 / 学位 / 黑客松三类证书 | 仅由：课程可见课时 100% 完成 / 有效学位下全部课程完成 / 黑客松作品判为 `winner` 触发（**支付永不签发证书**）；按 `(userId, type, refId)` 幂等 | `/dashboard/certificates` |
| **公开证书验证** | 访客 | 任何人凭序列号验证证书真伪 | 持有者脱敏；撤销后仍可审计并保留唯一占位 | `/verify/:serial` |
| **证书下载** | 学员 | 下载证书图 / 复制验证链接 | 列表页下载的是 **.svg**；详情页走浏览器打印对话框「另存为 PDF」（不会直接生成 PDF 文件） | `/dashboard/certificates` · `/dashboard/certificates/:id` |

---

## 5. 笔记与评价

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · 旅程：[`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **课时笔记** | 学员 | lesson 级 markdown 笔记 | 本人编辑；可选 `positionSec`(视频时间点) 锚定 | `/api/v1/notes` |
| **课程评分与评价** | 学员 | 打分 + 文字评价 | 评价防重（一学员一课一次）；helpful 投票去重 | `/api/v1/reviews` · `/admin/reviews` |

---

## 6. 订单与支付

> 规格：[`docs/features/payments-and-orders.md`](./features/payments-and-orders.md) · 旅程：[`docs/user-journeys/student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **下单** | 学员 | 课程 / 学位创建订单（`free`/`charity` 直接开通；`paid` 建 `pending` 单） | 订单状态机 `pending → paid → (refunded)` / `expired`；`pendingKey` 防止并发重复建待付单 | `/dashboard/orders` |
| **支付（开发模拟）** | 学员 | 开发环境模拟支付（需 `NODE_ENV !== production && ENABLE_MOCK_PAYMENTS=true`）；生产环境直接返回 503「支付通道尚未开放」 | **未接任何真实网关**：生产购买转企业咨询（前端按钮是「联系顾问购买」→ `/enterprise`）；并发 pay 走 `updateMany + status guard` 原子化；支付只授予报名资格，不签发证书 | `POST /api/v1/orders/:id/pay` |
| **取消订单** | 学员 | 待支付订单取消 | 状态置为 `expired` 并释放 `pendingKey` | `/dashboard/orders` |
| **退款（开发模拟）** | 学员 | 按退款规则返回 `refundAmount`(仅开发环境可用；生产返回 503) | `course`：未开始全退 / 开始<7天且进度<20%退95%(扣5%手续费) / 否则不退；`degree`：任一关联课已开始即不退；仅撤回本订单的 `EnrollmentGrant` | `POST /api/v1/orders/:id/refund` |
| **订单审计落点** | admin | `order.create` / `order.pay` / `order.cancel` / `order.refund` 审计流水 | — | `/admin/audit` |

---

## 7. 学位路径 (NanoDegree)

> 规格：[`docs/features/degrees-and-access.md`](./features/degrees-and-access.md) · 旅程：[`docs/user-journeys/student-enrollment-and-payment.md`](./user-journeys/student-enrollment-and-payment.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **学位管理** | admin / 访客 | 4-8 门课系统化学习路径，独立 SKU | 有效学位下全部关联课程所有可见课时完成后签发学位证书 | `/degrees` · `/api/v1/degrees` |
| **学位-课程关联** | admin | 关联课程并自动统计课程数 / 课时数 / 预估学时 | 可单独购买其中一门课但拿不到学位 | `/admin/degrees` |
| **学位进度** | 学员 | 学习路径 stage 化展示 + 进度跟踪 | — | `/degrees/:id` |

---

## 8. 黑客松 (Hackathon)

> 规格：[`docs/features/hackathon-lifecycle.md`](./features/hackathon-lifecycle.md) · 旅程：[`docs/user-journeys/hackathon-participant.md`](./user-journeys/hackathon-participant.md) · [`docs/user-journeys/admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **赛程浏览** | 访客 | 2 个 tab：正在报名（upcoming + active）/ 往期活动（judging + finished，对外归一展示为已结束） | 状态机流转 `upcoming→active→judging→finished` / `cancelled` | `/hackathons` |
| **站内报名与微信邀请** | 学员 / admin | 自定义站内表单、微信邀请文案与选填推荐码 | 提交成功即生效；首次归因；有效报名、取消和已发积分可分别核对 | `/hackathons/:id` · `/admin/hackathons/:id/people` |
| **个人作品提交** | 学员 | 保存草稿或正式提交；按活动要求提供演示、仓库、视频和网盘链接 | 材料必填项在正式提交时校验；评审阶段锁定编辑 | `/hackathons/:id` |
| **作品评审与获奖证书** | admin | 「活动管理 → 参赛作品」查看材料、记录评分和结果 | 获奖后自动发证，现无公开排行榜和领奖页 | `/admin/hackathons/:id/people?tab=submissions` |
| **公告 / 赞助商** | admin | 组委会公告与赞助商分级展示 | — | `/api/v1/hackathons` · `/admin/hackathons` |

---

## 9. 实践项目

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · 旅程：[`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **实践项目 CRUD** | admin | 配置实践项目 | — | `/admin/courses`(practices tab) |
| **学员完成与评测** | 学员 | 开始 + 完成实践项目、评测结果 | 与课程完成 / 就业挂钩 | `/api/v1/practices` |

---

## 10. 积分与徽章

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · 旅程：[`docs/user-journeys/student-learning-and-certificate.md`](./user-journeys/student-learning-and-certificate.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **积分体系** | 学员 | 完成课时/课程/学位/黑客松获奖与邀请累加积分（本人积分流水，当前只读不消耗） | 本人积分 `GET /api/v1/points/me`（积分流水） | `/api/v1/points` |
| **徽章体系** | 学员 / admin | 课程/学位/黑客松/成就徽章；admin CRUD；**积分排行榜**（含用户排名） | 解锁条件走嵌套规则 DSL（`and`/`or`/`not`）；排行榜由 badges 服务聚合返回 | `/admin/badges` · `/api/v1/badges` |

---

## 11. 通知

> 规格：[`docs/features/identity-and-sso.md`](./features/identity-and-sso.md) · 旅程：[`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **站内信** | 学员 | 系统 / 互动通知，未读计数 | 4 类 enum；30s 轮询未读 badge；跳转链接限定真实后台/学员端路由 | `/dashboard/notifications` |
| **通知管理** | 学员 | 标记已读 / 删除 | 单人 / 全部 | `/api/v1/notifications` |

---

## 12. 搜索

> 规格：[`docs/features/white-label-cms.md`](./features/white-label-cms.md) · 旅程：[`docs/user-journeys/visitor-browsing.md`](./user-journeys/visitor-browsing.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **命令面板搜索** | 访客 | ⌘K 弹层跨类型搜索，键盘导航 | 200ms debounce；结果分组 | 顶部搜索图标 |
| **搜索结果页** | 访客 | 全功能搜索页（分页/全部结果/筛选） | URL `?q=` 可分享 | `/search?q=` |

---

## 13. AI 助手与 RAG（WebAssistant）

> 规格：[`docs/features/learning-workspace.md`](./features/learning-workspace.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **AI 会话** | 学员 | WebAssistant 会话与消息 | 按会话存取 | `/api/v1/chat/sessions` |
| **RAG 检索** | 学员 | 基于当前课程的问答，带引用（引用=标题+链接，**不含视频时间戳**） | Prisma `contains` 兜底检索；平台无 Verified+Active 配置时回"AI 服务暂不可用" | 学习中心右栏 / FAB |

---

## 14. AI 内容生成（课程/学位草稿）

> 规格：[`docs/features/ai-operations.md`](./features/ai-operations.md) · 旅程：[`docs/user-journeys/student-account-and-preferences.md`](./user-journeys/student-account-and-preferences.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **草稿生成** | 学员/admin | 从课程/学位大纲生成内容草稿 | 由管理员配置的 Provider 驱动 | `/api/v1/ai/*` |
| **管理员 AI Provider 配置** | admin | 配置 OpenAI-compatible / Anthropic / Gemini / Ollama Provider | 保存+Verify 后启用；Key 服务端加密 | `/admin/ai` |
| **用户级 Provider (BYOK)** | 学员 | 用自己的 Key 覆盖平台配置 | key 加密存储 | `/dashboard/settings/ai` |

---

## 15. AI 自建课程（v1.7.0 主推）

> 规格：[`docs/features/ai-course-generation.md`](./features/ai-course-generation.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md) · 旅程：[`docs/user-journeys/student-ai-self-course.md`](./user-journeys/student-ai-self-course.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **从任意问题建课** | 学员 | 输入问题/关键词/主题/书名 + 目标水平/时长/语言/数学代码偏好/讲解深度 | 异步任务（`202`）；`AI_PERSONAL_COURSES_ENABLED` + DB 开关共同控制 | `/ai-courses/new` |
| **蓝图审校** | 学员 | AI 生成章节/课时/概念关系/时长预览 | 可改标题、排序、隐藏课时后再确认 | `/ai-courses/:projectId/plan` |
| **结构化讲义** | 学员 | 讲义稳定深链、阅读位置恢复、按需生成下一课、安全重生成 | 重生成保留旧版本 | `/ai-courses/:projectId/learn/:lessonId` |
| **三种解释动作** | 学员 | 简单一点 / 深入一点 / 换个例子 | 生成为当前内容版本对应变体并持久保存 | 讲义内操作 |
| **课程级 AI Tutor** | 学员 | 按项目保存会话，自动理解当前课时 | 可跨课时延续学习上下文 | `/ai-courses/:projectId/learn` |
| **严格私有隔离** | 学员 | 仅创建者与管理员可访问 | 不进搜索/推荐/Sitemap/学位/公开证书/积分/徽章 | — |
| **成本与可靠性保护** | 系统 | DB Outbox + 独立 Worker + 幂等重试 + Provider checkpoint + 并发信号量 + 预算预留/结算 + BYOK + 管理员 kill switch | 失败给稳定错误码（`CONTENT_RESTRICTED` / `AI_BUDGET_EXCEEDED`）并允许重试 | `/admin/ai`（指标/DLQ/告警页签） · `/api/v1/admin/ai-course-metrics` · `/api/v1/admin/ai-operations/dlq` |
| **理解测评** | 学员 | 每次固定 3 题，逐题反馈 + 误区 + 掌握度证据 + 唯一下一步建议 | **不向客户端泄露答案键** | 讲义内测评 |

### 15.1 生产上线 checklist（运维 / 平台团队）

[deploy/AI_GO_LIVE.md](../deploy/AI_GO_LIVE.md) 是完整 runbook；以下为对外讲的两道闸 + 三个 kill switch：

**两道闸（任一关闭即对用户不可见）**
1. **代码闸**：`AI_PERSONAL_COURSES_ENABLED=true`（生产硬校验：必须同时配 HTTPS 的 `AI_OPS_ALERT_WEBHOOK`）
2. **DB 闸**：`ai_runtime_controls.personal_courses_disabled = false`（默认即 false；被 admin 显式开过才需要恢复）

**三个 Kill Switch（按作用面由小到大）**
1. admin UI `/admin/ai` → 「运行开关」页签 → Kill switch（留 audit log，最快）
2. SQL `UPDATE ai_runtime_controls SET personal_courses_disabled=1 WHERE id=1`（绕开审计，秒级）
3. env 撤回 `AI_PERSONAL_COURSES_ENABLED=false` + 重启（关 Worker 入队，30-90s）

**Dry-run**：生产主机上跑 `deploy/ai-preflight.sh`，7 步全 OK 才进重启。脚本**只读**，不会改任何东西；幂等 SQL 见 `deploy/ai-runtime-control.sql`。

---

## 16. 企业功能

> 规格：[`docs/features/payments-and-orders.md`](./features/payments-and-orders.md) · 旅程：[`docs/user-journeys/enterprise-procurement.md`](./user-journeys/enterprise-procurement.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **企业培训与购买咨询** | 访客 | 联系人/公司/规模/主题/时长/需求表单（付费课「联系顾问购买」也跳此页） | 落库 + 邮件通知（配 `RESEND_API_KEY` 才发）；限流 3 次/分钟/IP；无独立企业用户角色 | `/enterprise` |
| **询价工单** | admin | 咨询工单列表 + 状态流转（`pending`→`contacted`→`qualified`→`closed`/`archived`） | — | `/admin/enterprise` |

---

## 17. 管理后台

> 规格：[`docs/features/admin-console.md`](./features/admin-console.md) · 旅程：[`docs/user-journeys/admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md) · [`docs/user-journeys/admin-hackathon-operations.md`](./user-journeys/admin-hackathon-operations.md)

全部 **12 个** 管理后台页面（`AdminLayout.tsx` 与 `router.tsx` 一一对应；旧路由 `/admin/audit-logs` 重定向至 `/admin/audit`，`/admin/cms` 重定向至 `/admin/settings`）：

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **1. 数据看板** | admin | 4 KPI 卡 + 4 图表 + 待办 + 系统状态 | 60s 自动刷新；走 `GET /api/v1/admin/stats` | `/admin/dashboard` |
| **2. 课程管理** | admin | 6 tab：`info` / `instructors` / `chapters` / `practices` / `pricing` / `publish`；从 URL 导入 | 发布流程化；物理删除（已有报名/订单禁止删除） | `/admin/courses` |
| **3. 讲师管理** | admin | 讲师 CRUD、专长管理、课程-讲师关联 | 仅 published 讲师展示在公开讲师墙 | `/admin/instructors` |
| **4. 学位管理** | admin | 学位 CRUD + 关联课程 | — | `/admin/degrees` |
| **5. 用户管理** | admin | 7-section Drawer：基本/学习/订单/证书/积分/授权课程与学位（`grant-course` & `grant-degree`）/活动日志；改角色/重置密码/软删恢复 | 软删(`deletedAt`)同时吊销会话 | `/admin/users` |
| **6. 黑客松管理** | admin | 7 tab：`basic` / `registration` / `registrations` / `invitations` / `sponsors` / `judges` / `submissions` | 已含评委管理与作品评审面板；公开结果公布与排名页尚无入口 | `/admin/hackathons` |
| **7. 企业咨询** | admin | 咨询工单列表、状态流转、删除 | — | `/admin/enterprise` |
| **8. 徽章管理** | admin | 徽章 CRUD + 嵌套解锁规则 DSL | — | `/admin/badges` |
| **9. 评价管理** | admin | 评价列表 + helpful 统计 + 软删合规 | — | `/admin/reviews` |
| **10. 审计日志** | admin | 谁在什么时间操作了什么（按 entity/action/userId 过滤） | IP/UA 脱敏；管理操作全记录 | `/admin/audit` · `GET /api/v1/audit-logs` |
| **11. AI 配置与运维** | admin | 5 tab：配置 / 运行开关 / 指标 / DLQ / 告警 | Key 加密（仅展示末 4 位）；Verify 后启用；CAS kill switch | `/admin/ai` |
| **12. 系统设置（白标 CMS）** | admin | 13 tab CMS 配置台，直连 16 张配置表 | 源码零硬编码 | `/admin/settings` |

---

## 18. CMS 白标

> 规格：[`docs/features/white-label-cms.md`](./features/white-label-cms.md) · 旅程：[`docs/user-journeys/admin-content-and-cms.md`](./user-journeys/admin-content-and-cms.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **配置驱动白标** | admin | 16 张配置表：枚举翻译 / 站点设置 / 页面设置 / 行业 / 证言 / 导航… | **源码零硬编码**，改名/换色/换文案不改代码；显式 DTO→Prisma 字段映射 | `/api/v1/cms` |
| **配置 CRUD** | admin | 在 13 tab 后台设置页可改文案/枚举/导航/品牌色 | — | `/admin/settings` · `/api/v1/admin/cms` |

---

## 19. 通用设施

> 规格：[`docs/features/uploads-and-imports.md`](./features/uploads-and-imports.md) · [`docs/features/ai-operations.md`](./features/ai-operations.md)

| 功能 | 角色 | 用途 / 功能点 | 业务规则 | 入口 |
| --- | --- | --- | --- | --- |
| **对象存储上传** | 学员 | 预签名上传到 S3/MinIO 与私有桶访问校验 | 按 scope 配额与对象核验 | `/api/v1/uploads` |
| **URL 内容导入** | admin | 解析 URL 用于课程内容导入 | YouTube / Bilibili 白名单 host（SSRF 防护） | `/admin/courses`(import) · `/api/v1/url-import` |
| **学习事件上报** | 学员 | 客户端学习行为上报（分析） | 事件体不含讲义/答案/prompt/密钥 | `/api/v1/learning-events` |
| **健康检查** | 运维 | liveness + readiness（mysql/redis/minio 三件套）+ Worker 心跳 | `health` 简单活着；`health/ready` 探三方件；`/health/ai-worker` 查 Redis 心跳 | `/api/v1/health` · `/api/v1/health/ready` · `/api/v1/health/ai-worker` |

---

## 附录 A：各角色功能矩阵速查

| 功能域 | 访客 | 学员 | 讲师 | 管理员 |
| --- | :-: | :-: | :-: | :-: |
| 浏览课程/学位/黑客松 | ✅ | ✅ | ✅ | ✅ |
| 注册 / 登录 / 找回密码 | ✅ | ✅ | ✅ | ✅ |
| 免费报名 / 下单 / 开发模拟支付与退款（生产 503 → 企业咨询） | | ✅ | ✅ | ✅ |
| 学习 / 进度 / 笔记 / 评价 | | ✅ | ✅ | ✅ |
| AI 助教 / AI 自建课程 | | ✅ | ✅ | ✅ |
| 积分 / 徽章 / 证书 / 通知 | | ✅ | ✅ | ✅ |
| 公开证书验证 `/verify/:serial` | ✅ | ✅ | ✅ | ✅ |
| 企业培训咨询表单 | ✅ | ✅ | ✅ | ✅ |
| 讲师墙展示 | 看 | 看 | ✅(后台回填+可编辑) | 看 |
| 后台 12 页管理台（内容/讲师/用户/审计/徽章/黑客松/AI/CMS） | | | | ✅ |

*(✅ 可用；空白为不可用。讲师墙的展示与编辑权见第 2 / 17 节。)*

---

## 附录 B：功能域 ↔ 数据模型（PRISMA 72 models 分组）

| 功能域 | 核心模型 |
| --- | --- |
| 身份与账号 | `User` / `UserProviderAccount` / `RefreshToken` / `PasswordResetToken` / `UserAiProviderConfig` |
| 课程学习 | `Course` / `Chapter` / `Lesson` / `Resource` / `Enrollment` / `EnrollmentGrant` / `ProgressRecord` / `Order` |
| 评估与证书 | `Certificate`(含课程/学位/黑客松 subtype) |
| 互动 | `Note` / `Review` / `ReviewHelpful` |
| 学位与讲师 | `NanoDegree` / `DegreeCourse` / `Instructor` / `InstructorExpertise` / `CourseInstructorLink` |
| 黑客松 | `Hackathon` / `HackathonRegistration` / `HackathonInvitation` / `Submission` / `Judge` / `Sponsor` / `Announcement` |
| 实践项目 | `PracticeProject` / `PracticeCompletion` |
| 积分徽章 | `PointTransaction` / `Badge` / `UserBadge` |
| 通知与企业 | `Notification` / `EnterpriseInquiry` |
| AI 助手/生成/自建课程 | `ChatSession` / `ChatMessage` / `LearningProject` / `AiGenerationJob` / `AiBudgetReservation` / `AiRuntimeControl` / `AiConfig` |
| CMS 白标 | 16 张配置表（`AppSetting` / `EnumTranslation` / `DateFormatTemplate` / `SiteSetting` / `PageSetting` / `Industry` / `EnterpriseMethod` / `Testimonial` / `QuickPrompt` / `CourseCategory` / `PopularSearch` / `HotKeyword` / `AuthProvider` / `TopNavItem` / `FooterColumn` / `I18nMessage`） |
| 基础设施 | `AuditLog` / `LearningEvent` |

> 完整定义见 [prisma/schema.prisma](../prisma/schema.prisma)（72 models / 149 个索引与唯一约束（`@@index` 127 + `@@unique` 22）/ 30 条迁移）。

---

**文档版本**：v1.12.0 · 2026-11-29
**来源**：[README.zh-CN](../README.zh-CN.md) / [README](../README.md) / [用户手册](USER_MANUAL.md) / [管理员手册](ADMIN_MANUAL.md)
