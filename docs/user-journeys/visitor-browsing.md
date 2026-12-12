# 游客浏览与转化 · Visitor Browsing & Conversion

> 角色：游客（未登录）· 入口：`/` · 目标：找到课程、开源资源或可报名的活动

---

## 旅程概览

游客可以浏览公开内容。站内报名和学习需要登录，付费课可联系顾问。

| 阶段 | 界面入口 | 后端动作 |
| --- | --- | --- |
| 1. 落地首页 | `/` | 读取公开站点设置和黑客松，无精选项目时查询热门课程 |
| 2. 浏览课程列表 | `/courses`（`apps/web/src/router.tsx:102`） | `GET /api/v1/courses?search=&sort=`（`apps/web/src/features/courses/CourseListPage.tsx:178`） |
| 3. 打开课程详情 | `/courses/:id`（`apps/web/src/router.tsx:103`，`apps/web/src/features/courses/CourseDetailPage.tsx:472`） | `GET /api/v1/courses/:id`（`apps/api/src/modules/courses/courses.controller.ts:51`） |
| 4. 全站搜索 | `/search?q=`（`apps/web/src/router.tsx:113`，`apps/web/src/routes/SearchPage.tsx:85`） | 4 个端点并行 `Promise.allSettled`（`apps/web/src/lib/searchApi.ts:165`） |
| 5. 付费课 CTA | `PurchaseModal`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`） | `POST /api/v1/enterprise/inquiries`（`apps/api/src/modules/enterprise/enterprise.controller.ts:25`） |
| 6. 登录后回跳 | `/auth/login?from=`（`apps/web/src/features/auth/LoginPage.tsx:44`） | `POST /api/v1/auth/login`（`apps/api/src/modules/auth/auth.controller.ts:112`） |

## 1. 首页落地

1. 在发现页输入关键词，回车查看课程、学习路径、黑客松、讲师与公开社区资源。点击「更多」可按类型浏览榜单、导师、联盟、基金和企业。
2. 从「黑客松」进入赛事，登录回跳后继续填表。已报名用户直接查看参赛进度，站外报名从详情页前往主办方渠道。「更多 → 近期活动」单独列出已发布的分享会、工作坊等。
3. 登录后，首页优先显示 72 小时内截止且尚未提交的作品，其次是最近未完成的课程和有效报名。无记录时可以从搜索或精选开始。点击「问 AI 助手」将关键词带入草稿，确认发送后才发起问答。
4. 通过「我的」进入 `/dashboard` 查看个人学习、报名及作品。账户资料在「个人资料」中。个人进度加载失败时可单独重试，仍可浏览公开内容。

## 2. 课程列表与筛选

**用户目标**：按价格、难度、时长、标签缩小范围。

**操作步骤**：1) 进 `/courses`，顶栏输入关键词，300ms 防抖后同步到 URL `?search=`（`apps/web/src/features/courses/CourseListPage.tsx:160`）。2) 多选筛选（收费类型 / 难度 / 时长 / 标签 / 讲师 / 评分）在浏览器端对已拉结果二次过滤（`apps/web/src/features/courses/CourseListPage.tsx:184`）。3) 排序交给后端（`apps/web/src/features/courses/CourseListPage.tsx:176`）。4) 每页 24 条客户端分页（`apps/web/src/features/courses/CourseListPage.tsx:209`）。

**用户看到什么**：空态「没找到「{query}」相关课程」/「没有匹配的课程」，副文案「试试调整筛选条件,或清空后重新搜索」+「清除筛选」（`apps/web/src/features/courses/CourseListPage.tsx:531`）。

**背后发生**：一次 `GET /api/v1/courses` 返回全部匹配项，筛选不再发请求。后端公开列表强制叠加 `PUBLIC_COURSE_WHERE`（published + public），草稿与归档课程不会被漏出（`apps/api/src/modules/courses/courses.service.ts:134`）。搜索命中标题、描述、讲师（`apps/api/src/modules/courses/courses.service.ts:137`）。

**失败/降级态**：接口异常走 `QueryErrorState` + 重试按钮（`apps/web/src/features/courses/CourseListPage.tsx:517`）；筛选摘要区显示「课程服务暂时不可用，请稍后重试」（`apps/web/src/features/courses/CourseListPage.tsx:260`）。

## 3. 课程详情：只读边界

**用户目标**：判断这门课值不值得学，能免费试看多少。

**操作步骤**：1) 进 `/courses/:id`。2) 首屏主按钮按登录态分三种（`apps/web/src/features/courses/CourseDetailPage.tsx:500`）：已报名 → 「已报名，立即学习」；`courseType=third_party` 且有 `externalUrl` → 「前往学习」开新标签（`apps/web/src/features/courses/CourseDetailPage.tsx:509`）；已登录未报名 → 「免费加入学习」/「立即购买 ¥N」打开 `PurchaseModal`（`apps/web/src/features/courses/CourseDetailPage.tsx:518`）；**未登录 → 「登录后加入课程」**（`apps/web/src/features/courses/CourseDetailPage.tsx:526`）。3) 视频区非预览课时对未解锁用户显示锁屏「报名后解锁完整课程」（`apps/web/src/features/courses/CourseDetailPage.tsx:650-654`），按钮为「登录后解锁」（`apps/web/src/features/courses/CourseDetailPage.tsx:669`）。4) 资源列表与实践项目区同样锁住（`apps/web/src/features/courses/CourseDetailPage.tsx:915`、`apps/web/src/features/courses/CourseDetailPage.tsx:963-967`）。

**用户看到什么**：锁屏文案「加入课程后即可观看全部视频与配套资源」；未登录 CTA 是「登录后加入课程」「登录后解锁」，不是价格按钮。

**背后发生**：详情接口对无访问权用户把非预览课时的 `videoUrl` 置空、锁定资源的 `url` 置空（`apps/api/src/modules/courses/courses.service.ts:359`）；`isUnlocked` 由 `costType` 与报名记录合成（`apps/web/src/features/courses/CourseDetailPage.tsx:185`）。评价与相似课程走公开接口（`apps/web/src/features/courses/CourseDetailPage.tsx:255`、`apps/web/src/features/courses/CourseDetailPage.tsx:264`）。

**失败/降级态**：课程不存在或未发布 → 404 `Course not found`（`apps/api/src/modules/courses/courses.service.ts:347`）。

## 4. 全站搜索

**用户目标**：一次搜到课、学位、黑客松、讲师。

**操作步骤**：1) 按 `⌘K` / `Ctrl+K` 调出 `CommandPalette`（`apps/web/src/components/Layout.tsx:135`），或访问 `/search?q=`（`apps/web/src/router.tsx:113`）。2) 结果按 `type` 分 tab，`all` 时合并（`apps/web/src/routes/SearchPage.tsx:93`）。3) 空态点「浏览全部课程」（`apps/web/src/routes/SearchPage.tsx:211`）。

**用户看到什么**：标题「搜索「{q}」」或「全站搜索」，结果数「共找到 N 条结果」；任一端点失败追加「(部分服务暂不可用)」（`apps/web/src/routes/SearchPage.tsx:127`）；零结果时「没找到相关内容」+ 建议关键词「LangChain」「RAG」「Agent」（`apps/web/src/routes/SearchPage.tsx:201`）。

**背后发生**：`searchAll` 用 `Promise.allSettled` 并行打 `/api/v1/courses`、`/api/v1/degrees`、`/api/v1/hackathons`、`/api/v1/instructors`，单端点失败降级为空数组且**不回退到 mock**（`apps/web/src/lib/searchApi.ts:165`）。

**失败/降级态**：失败端点静默变空数组，只有顶部一行提示（`apps/web/src/lib/searchApi.ts:187`）；空查询不发请求（`apps/web/src/routes/SearchPage.tsx:85`）。

## 5. 公开证书验证

**用户目标**：第三方核验一张证书的真伪。

**操作步骤**：1) 访问 `/verify/:serial`——这条路由在 `Layout` 之外、不套 `AuthGuard`，匿名可进（`apps/web/src/router.tsx:177`）。2) 页面用证书上的编号直接查询。

**用户看到什么**：标题「证书有效」或「证书无效」；无效原因分三种「该证书已被撤销, 不再有效」/「未找到该证书编号对应的记录」/「验证失败, 请检查证书编号」（`apps/web/src/features/dashboard/certificates/VerifyCertificatePage.tsx:89`）；有效时列出证书标题、持证人、类型、编号、颁发日期、完成日期。

**背后发生**：`GET /api/v1/certificates/verify/:serial`，该路由在 controller 里必须排在 `:id` 之前否则会被动态段先匹配（`apps/api/src/modules/certificates/certificates.controller.ts:47`）。

**失败/降级态**：`retry: 0`，不自动重试（`apps/web/src/features/dashboard/certificates/VerifyCertificatePage.tsx:29`）。

## 6. 付费课的转化落点

**用户目标**：买这堂课。

**操作步骤**：1) 游客点「登录后加入课程」→ 跳 `/auth/login?from=%2Fcourses%2F{id}`（`apps/web/src/features/courses/CourseDetailPage.tsx:499`），登录后回到原课程页。2) 已登录用户点「立即购买 ¥N」打开 `PurchaseModal`。3) 付费内容在生产显示提示条「在线支付尚未开放，但可以提交购买咨询，由平台顾问协助办理。」（`apps/web/src/features/degrees/PurchaseModal.tsx:217`），主按钮是「联系顾问购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:238`）。4) 点「联系顾问购买」→ 跳 `/enterprise?topic=购买咨询：{标题}&description=...#inquiry`（`apps/web/src/features/degrees/PurchaseModal.tsx:146`）。5) 在企业页 `#inquiry` 提交（`apps/web/src/features/enterprise/EnterprisePage.tsx:412`）。

**用户看到什么**：弹窗内「请先登录后再购买」（`apps/web/src/features/degrees/PurchaseModal.tsx:213`）；企业页必填校验「请填写咨询主题」「请填写工作邮箱」「请填写公司名称」（`apps/web/src/features/enterprise/EnterprisePage.tsx:218`）；成功 toast「已收到您的咨询,我们会尽快联系您」（`apps/web/src/features/enterprise/EnterprisePage.tsx:227`）。

**背后发生**：`POST /api/v1/enterprise/inquiries`，公开但限流 3 次/分钟（`apps/api/src/modules/enterprise/enterprise.controller.ts:24`），咨询进入管理员的企业咨询待办（`apps/api/src/modules/enterprise/enterprise.controller.ts:31`）。

**失败/降级态**：提交失败 toast 显示服务端 message，兜底「提交失败，请稍后再试」（`apps/web/src/features/enterprise/EnterprisePage.tsx:231`）；超限流时返回 429。

## 7. 登录后回跳

**用户目标**：登录完回到刚才那堂课，而不是从头找。

**操作步骤**：1) 受保护路由被 `AuthGuard` 拦下时跳 `/auth/login?from={pathname+search+hash}`（`apps/web/src/lib/auth/AuthProvider.tsx:299`）。2) 登录页读 `location.state.from` 优先、URL `?from=` 回退，只接受以 `/` 开头且不以 `//` 开头的同源路径，否则回落 `/`（`apps/web/src/features/auth/LoginPage.tsx:44`）。3) 登录后按 `from` 跳回；`from` 为 `/` 且是 admin 时改跳 `/admin`（`apps/web/src/features/auth/LoginPage.tsx:93`）。

**用户看到什么**：登录成功 toast「登录成功」（`apps/web/src/features/auth/LoginPage.tsx:88`）。

**背后发生**：`POST /api/v1/auth/login` 下发 httpOnly refresh cookie，access token 在内存（`apps/api/src/modules/auth/auth.controller.ts:237`）。

**失败/降级态**：密码错误统一「Invalid credentials」；`passwordResetRequired` 的账号登录后被导到改密页（`apps/web/src/lib/auth/AuthProvider.tsx:302`）。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 付费课 CTA 名为「购买」，但生产没有支付通道 | 能力落差 | `apps/web/src/lib/runtimeFeatures.ts:6` | 弹窗顶部提示「在线支付尚未开放」，主按钮是「联系顾问购买」，成交靠企业咨询表单 |
| 游客在详情页看不到价格按钮 | 入口断层 | `apps/web/src/features/courses/CourseDetailPage.tsx:499` | 游客无法在详情页直接触发购买咨询，必须先注册登录 |
| 搜索结果「部分服务暂不可用」只给一行提示 | 降级不透明 | `apps/web/src/lib/searchApi.ts:187` | 失败端点静默返回空数组，用户无法区分「没有结果」与「服务挂了」 |
| 课程列表筛选在浏览器端做 | 数据一致性 | `apps/web/src/features/courses/CourseListPage.tsx:184` | 筛选只是已拉数据的子集 |
| 未报名游客的「课程解锁」文案与实际不一致 | 文案漂移 | `apps/web/src/features/courses/CourseDetailPage.tsx:631` | 锁屏写「报名后解锁完整课程」，但免费课无需付费 |
| 证书下载物是 `.svg` 而非 PDF | 交付物格式 | `apps/web/src/features/dashboard/certificates/CertificatesPage.tsx:98` | 文件名是 `{serial}.svg`，对外发证常被要求 PDF |
| 公开课程列表无服务端分页 | 规模瓶颈 | `apps/api/src/modules/courses/courses.service.ts:120` | 接口一次性返回全部，前端再分页 |

## 相关文档

- 功能域：[课程与内容](../features/README.md)
- 功能域：[学位与访问](../features/degrees-and-access.md)
- 功能域：[订单与支付](../features/payments-and-orders.md)
- 功能域：[身份与单点登录](../features/identity-and-sso.md)
- 旅程：[选课报名与付费](./student-enrollment-and-payment.md)
