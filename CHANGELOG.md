# OpenGravity Changelog

> 详细 release notes。每次 release 都跑 `pnpm test` + `pnpm build` + tsc 双 0 错 才打 tag。
>
> 标签命名:`vMAJOR.MINOR.PATCH`,语义化版本。`v1.0.x` 修 hotfix,`v1.x.0` 加功能,`v1.x.x` 内部迭代。

---

## 未发布 · 2026-12-15

- 黑客松后台可预览和校验报名表，按条件检索、分页和导出报名与作品。切换页签保留评分草稿，单独保存报名设置不会连带发布基础信息。
- [跨届报名库](./docs/features/hackathon-lifecycle.md)按账号去重，统计报名、签到、提交、获奖和下届回流。运营人员可记录跟进结果，系统不会自动发送邀请。
- [话题共创](./docs/OPEN_GRAVITY_TOPICS.md)支持公开提问确认、独立投稿、改编、版本审核和私人讲解。新环境默认未绑定话题仓库，AI 预览须单独启用。
- 修复课程编辑及筛选、价格与搜索结果不一致、登录错误提示、后台确认操作、分页和审计记录等问题。
- 从 v1.15.0 升级需依次应用 `20261215090000_topic_works` 和 `20261215140000_hackathon_audience`，再更新 API 和前端。
- OpenGravity 本地版（Studio）可导出讲解 JSON，在同一产品的官网网页版导入，逐页预览并确认公开范围后送审。
- 设备登录、设备直接投稿和精确回执查询默认关闭。
- 接续上述迁移，先应用设备会话迁移 `20261220010000_studio_device_session`，再应用作品下架迁移 `20261220020000_topic_work_takedown`，然后更新 API 和前端。
- 针对官网部署的 CI 质量门禁问题（#73），将锁文件中的 `cross-spawn` 从 7.0.6 升至 7.1.0，并将 Vite 从 6.4.4 升至 6.4.6，修复开发服务器漏洞 GHSA-p4f5-76q4-ffq7。

## v1.15.0 (2026-12-13) · OpenGravity

- 近期活动有独立管理入口，支持直接发布图文页面，报名外链可选。发现各栏目保留已有链接，新增内容可用站内详情页。
- 支持粘贴 Word 图文，或导入 .docx、.md、.txt。后台图文发布可处理嵌入的常用图片。普通文本框和私人内容只在本地提取，不自动上传图片。
- 发现列表只返回摘要，详情单独加载。仍使用原有数据表，请同步部署 Web 和 API。

## v1.14.3 (2026-12-13) · 黑客松图文编辑

- 管理员可用 Markdown 编辑赛事介绍、比赛规则、奖项说明、作品提交要求、邀请奖励说明、评委简介和公告正文。支持预览、图片链接、上传、粘贴、拖放和文稿导入。
- 比赛规则、交付要求和奖项按各自的正文展示。新增赛事公告编辑入口，支持置顶和更新已发布公告。
- 作品介绍和评语支持 Markdown 和图片链接。参赛者上传材料仍走原有网盘分享流程。
- 沿用现有数据表。新增的正文插图上传和编辑公告需要同步部署 API 与 Web。

## v1.14.2 (2026-12-13) · OpenGravity

黑客松直达页和分享卡片沿用网页模板里的品牌名。聊天软件预览和浏览器标题均显示 OpenGravity。

## v1.14.1 (2026-12-13) · OpenGravity

- 首页和发现页分开显示黑客松与普通活动。普通活动由运营单独发布，首页无活动时收起该栏。
- 所有人都可分栏查看赛事介绍、规则与奖项和公告。报名状态与截止时间独立展示，已报名者默认进入「我的参赛」。
- 后台编辑普通活动时提示误填的站内黑客松链接。沿用现有接口和数据表，无需迁移。

## v1.14.0 (2026-12-13) · OpenGravity

OpenGravity brings courses, events, and community resources together. Returning learners can resume a lesson or work on a hackathon submission from the homepage. Participants can switch between their submissions, event details, and announcements. Deploy the web app and API together. No new database migration is required.

- 全站统一导航和配色。已报名用户默认看到「我的参赛」，活动详情和公告独立展示，报名管理折叠在海报下方。

- 发现页整合课程、近期活动和社区资源。运营可在「首页与发现」编辑公开项目、榜单、导师、联盟、生态企业与基金。
- 登录后按截止时间、课程进度和报名状态推荐一个下一步。「我的」集中展示学习、报名和作品入口，切换账号时清除助手草稿。
- 修复继续学习跳到已完成或隐藏课时、CMS 首次写入 JSON 被校验拒绝的问题。个人报名增加作品状态摘要，沿用现有数据表。

## v1.13.2 (2026-11-30)

### Fixed — 强调色档次回到可当文字用的深一档（WCAG AA）

- `brand-700` 由 `#059669` 改为 `#047857`：白底 5.55:1、`brand-50` 底 5.21:1；主 CTA 的白字从 3.76:1 提到 5.55:1。
- `brand-900` 由 `#047857` 改为 `#065f46`，继续承担强调文字与 CTA hover（白字 7.68:1）。
- 背景：一档色值同时承担「主 CTA 底」和「强调文字」两个角色，白字压在 CTA 底上只有 3.76:1，AI 课程页因此被 axe 门禁判出 33 处 serious 对比度违规。
- `apps/web/DESIGN.md` 的强调色表与对比度口径同步到实现值（原表写的是从未落地的 Radix Teal 值，并声称 `brand-700` 配白字 4.5:1 过线）。

### Fixed — 报名与分享体验（2026-11-30 用户反馈报告）

来源：[报名与分享报告](https://my.feishu.cn/wiki/DEVTwq9iwiPTPHkmJxUci457n0A)，逐条修复记录见 `docs/qa/2026-11-30-report-fixes.md`。

- D-01 联系方式格式：前后端共用手机号 / 微信号 / 邮箱校验，识别已有文本题的 ID 与标签，非法输入直接给出格式要求。手机号可带 +86，微信号 6–20 位且字母开头，邮箱题单独校验。
- D-02 重复联系方式：活动报名事务持有活动行锁后检查其他有效报名，手机空格、分隔符与 +86 统一比较；自己的记录、已取消与软删除记录不占用联系方式，历史重复记录不自动删除。
- D-03 报名开始时间：新增可空的 `registerStartAt`（后台可设置 / 清空），首页、列表、详情入口与 API 守卫同一口径；留空维持立即开放，开始时间必须早于报名截止时间。含数据库迁移 `20261130090000_hackathon_registration_start`。
- D-04 分享元信息：Nginx 把活动路径转给 API，读取同版本前端构建的 HTML 并注入活动标题、摘要与绝对封面 URL，保留 SPA 入口。
- D-05 QQ 分享：分享面板增加 QQ 与 QQ 空间入口，保留活动标题与专属邀请参数。
- D-06 海报保存：预览增加「保存海报 / 打开原图」，按所选横竖版本操作。
- D-07 环境提示：识别微信浏览器；非微信环境明确引导复制链接或文案到微信 / QQ。
- D-08 人数与积分：后端隐藏真实受邀者 ID，提供活动范围内匿名标识；前端按匿名标识去重已接受人数，积分仍按实际发放总和，不以「人数 × 当前奖励」推算。
- 报名附件：关闭后台新增文件题、报名上传控件与完成上传接口；旧必填文件题不阻止报名，历史下载保持原权限。
- 免费课程报名：已有有效报名时返回已有报名而不是报错，弹窗呈现具体错误与限流提示。
- 积分卡：改成可访问的锚点入口，跳转详情并聚焦，展示等级、进度、用途与最近积分记录。

### Fixed — 长期红的几道 CI 门禁

- `ai-integration-real`：HTTP 权限矩阵遇 429 退避重试。`POST /progress/lessons/:id/complete` 的路由级限流 2 次/秒按 IP 计数，同一用例里 owner / studentB / anonymous 三个请求连发会撞限流，测到的是限流而不是授权结果。429 由限流守卫在业务处理前拦截、不产生副作用，退避后重试安全，重试后仍断言真实授权状态。
- `ai-load`：压测可绕过 `POST /learning-projects` 的路由级限流。限流默认值不变（2 次/秒、20 次/分钟，生产行为一致），只留 env 逃生口 `THROTTLE_LEARNING_PROJECTS_SHORT` / `_MEDIUM` 给压测抬高。实测 L2 p95 = 63ms、L3 p95 = 39ms。
- `ai-e2e`：AI 课程浏览器用例的过期文案断言改为当前首页标题「变成专属课程」（原断言仍找重构前的「变成自己的课程」）。
- `ai-e2e` 的 CLS 判定改成「页面稳定之后还抖不抖」：等 Web 字体就绪、掐掉入场动画、重置累加器后再观察 1 秒静默窗口。原口径是整场会话累计位移，把冷启动字体替换和路由切换的有意替换也算进去，同一份代码在冷启动 runner 上能测出 0.177、在本地只有 0.0007。阈值仍是 0.1。
- `quality`：给 jsdom 补 `URL.createObjectURL` / `URL.revokeObjectURL` 的幂等默认实现，消掉 `PosterUploadButton` 在 teardown 阶段的随机红（jsdom 未实现 object URL API）。

### Fixed — 黑客松 E2E 规格对齐 v1.12 / v1.13 的产品变更

- 组队功能下线、后台页签从 7 个收敛为 4 个、报名即通过之后，几份 e2e 规格仍在断言旧模型 ——「拿票报名」抽屉标题、「报名审核」/「人员邀请」页签、后台「管理 X」入口、报名 `reviewStatus` 审核分桶、审核放行接口、队伍与 `teamId` 落库。`e2e-real-flow` 门禁因此长期红，且串行用例后面的 20 条从未跑到。
- 已按现行产品重写断言：报名抽屉标题改为「报名 · 活动名」，后台入口改为列表标题按钮与独立 people 页（报名人员 / 邀请统计 / 参赛作品），报名断言改为直接 `approved`，删除审核放行与组队相关用例，作品断言改为个人作品落库。
- 报名表留空时后端回落到默认字段（姓名 / 联系方式必填），几处 fixture 用空 `answers` 报名会被 400 拒绝，已按默认字段补齐。
- 两个后台用例补上移动端跳过守卫 —— 后台在 <md 视口会整页拦截提示桌面访问。
- 修掉 4 类断言写法问题（上一轮重写引入）：列表标题按钮改用精确匹配（`取消活动 {标题}`、`删除活动 {标题}` 的 aria-label 同样含标题，子串匹配会命中多个元素）；「邀请统计」面板的「N 位邀请人」取去重后的邀请人数而非邀请记录条数；学员端报名按钮文案按现行产品改为「报名参赛」；邀请交互规格的 mock 补上站点统计结构，避免外框拿缺字段的统计崩页。
- 黑客松 axe 门禁的 fixture 标题改为带时间戳，避免 Playwright 重试在同一库留下的旧 fixture 让标题按钮命中多个元素。
- 对齐新报名规则的 fixture 与断言：兜底「联系方式」字段按手机号/微信号校验（邮箱不算），fixture 改用合法微信号；报名抽屉是 quick 变体，提交按钮是「确认报名」而非「提交报名」；作品草稿的徽章文案是「草稿 · 未正式提交」，草稿卡入口是「继续编辑并提交」。

### Fixed — 暗色模式下的对比度与整页崩溃

- 黑客松详情页「分享」按钮与后台邀请统计搜索框写死了 `bg-white`，暗色模式下不翻转，文字落到白底上只有 1.47:1（axe 判 serious）。改用 token `bg-neutral-0`，随明暗主题翻转。
- 后台报名名单里的「直接报名」占位文字用了 `neutral-400`（弱文字档），白底上只有 2.95:1，axe 门禁判 serious。改用 `neutral-500`（白底 5.38:1、暗色 4.87:1）。
- 登录页外框 `AuthShell` 直接对站点统计的 `activeLearners` 调 `toString()`，接口返回缺字段的统计结构时整页白屏（`Cannot read properties of undefined`）。拿不到可靠数字时退回兜底文案，不再崩页。

### Changed — 文档

- 中英文 README 的版本说明对齐到 v1.13.1（原写「v1.12.0 开发版 / 最新标签 v1.11.0」）。

---

## v1.13.1 (2026-11-30)

### Fixed — 报名截止判断与入口一致性

- 首页、活动列表、详情和报名表单统一截止规则；未配置报名截止时间时使用活动结束时间，到达截止时刻即停止报名。
- 截止后隐藏外部报名入口，阻止打开站内报名表单；已报名用户仍可查看参赛信息。
- 已打开的页面自动刷新报名状态，避免跨过截止时间后仍显示可报名。

### Changed — 活动时间与报名时间明确区分

- 分开展示活动日期和报名截止时间，报名截止显示完整年月日、时分与北京时间标识，截止后仍保留时间说明。
- 已关闭报名的详情入口显示「查看详情（不可报名）」，详情页解释查看与报名的区别。
- 后台「即将开始」不再标为「报名中」，时间编辑表单明确当前设备时区。

### Validation

- 发布门禁 `pnpm check` 全绿：API 86 套件 / 871 项测试、Web 94 文件 / 574 项测试通过，`pnpm build` 与 `pnpm docs:check`（156 个 Markdown、0 处失效引用）通过。

---

## v1.13.0 (2026-11-30)

### Added — 黑客松「提交材料」与「作品材料」链路

- **作品材料走网盘链接**：新增 `Submission.materialsUrl`（分享链接）+ `materialsAccessCode`（可选访问码）两个字段，作品提交不再依赖平台附件上传，参赛者直接填网盘地址。
- **提交字段可配置**：新增 `Hackathon.submissionConfig`（JSON），按 `demoUrl` / `repoUrl` / `videoUrl` / `attachments` 四个槽位分别配置「是否启用 / 是否必填」，后台活动编辑器可调。
- **精选与活动形式**：新增 `isFeatured` / `featuredOrder`（精选排序）与 `eventFormat`（`online` / `offline` / `hybrid`）字段。
- **数据库迁移**：新增 `20261129150000_add_hackathon_submission_config`（hackathons 表加 4 列）与 `20261129160000_add_submission_materials`（submissions 表加 2 列），均为可空 / 带默认值，向前兼容。

### Added — 后台「黑客松人员」独立页

- 新增路由 `admin/hackathons/:id/people` 与页面 `AdminHackathonPeoplePage`，把报名、邀请、作品三类人员信息从活动主页面拆出。
- 新增邀请记录组件 `InvitationRecords`、作品提交设置组件 `SubmissionSettings`、海报上传组件 `PosterUploadButton`。

### Changed — 报名与邀请流程收敛

- **报名即通过**：报名成功即刻确认，取消人工审核状态机（`ReviewHackathonRegistrationRequest` 从共享类型中移除）。
- **报名截止时间回退**：未设 `registerDeadline` 时回退用 `endDate` 判定，且改为 `Date.now() >= deadline` 边界语义。
- **作品附件上传收敛**：`submission-attachment` / `submission-video` 两个上传 scope 改为提示填网盘链接或视频地址，走统一的材料字段。

### Added — 邀请统计接口

- 新增 `GET /hackathons/:id/invitations/statistics`，返回邀请总数 / 已接受 / 待接受 / 已撤销 / 分享链接 / 奖励积分等口径。

### Added — Markdown 编辑与渲染

- 新增 `MarkdownEditor` / `MarkdownContent` 组件与 `markdownSummary` 工具，支持富文本编辑与安全渲染。
- CSP 放开 `blob:` 图片源（`apps/web/index.html`），本地预览与粘贴图片可用。

### Fixed — 分享链接与深链接状态

- 列表直达报名人员 / 邀请记录时，不再被深链接 effect 重置回基础信息。
- 报名列表回填邀请人来源，报名名单支持 CSV 导出。

---

## v1.12.1 (2026-11-29) — Hotfix

### Fixed — 组队下线迁移在生产库失败（P3009），导致切换后旧版本也无法启动

- **根因**：`20261129090000_remove_hackathon_teams` 的迁移 SQL 基于开发库生成，假设 `submissions.team_id` 的外键已被前序 reconcile 迁移转为普通索引；但生产库仍保留 `submissions_team_id_fkey` 外键与 `team_members_team_id_fkey`，导致第一条 `DROP INDEX` 即失败（MySQL 不允许删除被外键占用的索引），迁移失败并留下 P3009 记录，阻塞所有后续迁移，新旧版本均无法完成启动。
- **修复**：迁移改为「先删外键 → 再删索引/列 → 先删子表 `team_members` 再删父表 `teams`」的安全顺序。
- **验证**：在生产备份的隔离 MySQL 容器中按 `P0 → reconcile → 本迁移` 顺序实测全链路通过（原 SQL 可稳定复现失败，修复后 8 条语句全部成功）。

---

## v1.12.0 (2026-11-29)

### Removed — 组队功能下线

- **数据模型**：黑客松组队功能整体下线，移除 `teams` / `team_members` 数据表与黑客松上的 `min_team_size` / `max_team_size` 字段，作品 `submissions.team_id` 一并移除，作品与获奖证书回归个人制（获奖证书发给作品作者本人）。
- **API 端点**：下线 `GET /hackathons/:id/teams`、`POST /hackathons/:id/teams` 及 `:id/join` / `:id/leave` 相关端点；评审与判奖不再依赖队伍维度。
- **前端**：删除学员端 `TeamSection`（队伍卡片 / 组队入口），管理端黑客松配置同步移除团队规模（min/max team size）相关字段。
- **api-go**：同步删除 teams 相关处理器与用例，含生成的 sqlc 查询代码与 `db/migrations/0001_init.sql` / `db/schema.sql` 中的团队表定义。

### Fixed — 黑客松邀请 / 报名前后台人数口径不一致

- **后台报名人数停在 20，且把已取消的算进去**：后台「报名审核 (N)」的 N 取自列表接口的 `items.length`，而 `listRegistrations` 是分页接口（默认 `limit=20`），前端也没传 `page` / `limit` —— 报名超过 20 人时后台标题永远显示 20，与前台「N 人已报名」对不上，管理员会误判报名数据丢失。更糟的是那个数字**包含已取消的报名**，前台口径不含，两边永远不可能相等。
- **新增独立统计端点**（不改现有列表接口的返回形状，避免破坏 `api-go` 等既有消费方）：
  - `GET /hackathons/:id/registrations/summary`（管理员）—— `total` / `active`（`status='registered'`，与前台 `_count.registrations` **同口径**）/ `cancelled` / `pending` / `approved` / `waitlisted` / `rejected`。
  - `GET /hackathons/:id/invitations/summary`（JWT，支持 `scope=all`）—— `total` / `accepted` / `pending` / `revoked` / `shareLinks` / `rewarded` / `awardedPoints` / `invitees`。
- **邀请记录条数 ≠ 邀请人数**：通用分享链接被受邀者接受时，系统会为**每位受邀者新建一条** `accepted` 记录（链接本身保持可复用），所以记录条数天然大于人数。统计端点把两个口径都算出来：`invitees` = `accepted` 且 `inviteeUserId` 非空的**去重人数**，才是真正「邀请成功的人数」。
- **后台 UI 同步**：
  - 报名审核面板标题改为「共 N 条 · 有效报名 M · 已取消 K」，新增各审核状态概览条与「报名状态」列（有效报名 / 已取消 / 已签到），分页提到 50 条/页，筛选与搜索重置回第一页。**报名状态徽章与审核状态徽章配色刻意分离**（有效报名用 brand 色而非 success 绿），根治靠 class 定位的测试撞车。
  - 人员邀请面板新增「邀请与报名概览」统计区，邀请成功人数突出显示，与记录条数并列，并标注口径说明；统计请求失败时不影响列表渲染，创建 / 撤销邀请后同步失效缓存。
- **测试**：新增 6 个统计口径服务层单测（jest 风格断言）与 6 个端到端用例（`apps/web/e2e/hackathon-invitation-tracking.spec.ts`），覆盖分享链接追踪、邀请奖励与同人去重、前后台人数一致、取消报名后同步 −1、后台审核 UI 数字一致、分享与提交不断链 —— chromium 6/6 + mobile-chrome 4/6 全绿；既有 `hackathon-registration-integrity.spec.ts` 回归 6 passed。

### Fixed — Go API E2E 套件：33 个容器 → 1 个共享服务端（CI 配额被烧穿的真正根因）

- **根因不是 cron 频率太低，是测试基建本身**：这套 e2e 有 33 个测试文件，每个都复制粘贴了一段 dockertest 代码（`NewPool` → `Run("mysql","8.0")` → `Retry` 等端口就绪 → 铺 schema → 退出时 `Purge`）。整套串行跑（`go test -parallel=1`）就是**串行起 33 个 MySQL 容器**，每个最长等 90~300 秒。作者自己在 `admin_test.go` 里就记过 —— *"the default deadline flakes TestAdmin_Stats_* on the **2nd+ container**"*：**docker host 一忙，第 2 个及以后的容器就必然 flake**。这正是 2026-11-12 起该 job 连续 17 次全败、每次烧满 45~64 分钟 runner 额度、11 月累计烧掉 1022 分钟（占私有仓月额度 51%）、**0 分钟花在成功的运行上**的直接原因。
- **改造**：全包共用一个 MySQL 服务端，每个测试文件在同一个服务实例上建出自己专属的库 —— 库之间天然隔离，隔离语义与改造前「一文件一容器」完全一致。
  - 容器数 **33 → 1**；启动等待 **33 × (最长 300s) → 1 ×**
  - 服务端**懒加载**：只有真的有测试要连库才准备。CI 里那道「只编译不运行」的门禁（`go test -run '^$' ./test/e2e`）不再白起一个 MySQL（实测 0.014s 通过）
  - 每个测试用完即重建库（`DROP` + `CREATE`），保证拿到的是**空库** —— 与改造前「全新容器」的语义一致，不会有上一个测试的数据残留
  - 连接句柄改由 helper 统一在 `t.Cleanup` 里关闭（改造中途踩到的坑：每个测试新建一个 `*sql.DB` 却不关，150+ 个测试把 `max_connections` 撑爆成 `Error 1040: Too many connections`）
- **顺带修正一处过时的测试期望**：`TestAI_AdminTest_StubOk` 期望 provider 探测返回 200，但实现是**刻意**返回 503 的（`internal/ai/ai.go`：一个从不联系 provider 的「探测成功」会让未经验证的配置看起来可以上线），同文件其它用例早已按 503 断言 —— 改为与之一致。
- **CI 配置**：`go-e2e` 改用 GitHub `services:` 的 MySQL 8.0（不再逐文件 dockertest 起容器），并显式钉死 `TZ: UTC`（官方镜像默认即 UTC；测试用 `NOW(3)` 造过期令牌，服务器时区一旦不是 UTC，MySQL 本地时间就会和 Go 的 UTC 比较对不上，「过期令牌被拒绝」这类断言会假失败）。
- **对外可用**：设置 `SP2_E2E_MYSQL_HOST` / `_PORT` / `_USER` / `_PASSWORD`（可选 `_ADMIN_USER` / `_ADMIN_PASSWORD`）即可让套件连外部 MySQL —— 本地没有 Docker 也能跑。

### Fixed — 类型门禁、队伍列表契约与依赖审计修复

- **API spec 类型门禁恢复**：`apps/api/jest.config.ts` 开启 ts-jest `isolatedModules` 后，ts-jest 只转译不做类型检查，而配套注释声称「类型安全仍由 `pnpm lint` (tsc --noEmit, tsconfig 未 exclude spec 文件) 全量把关」—— 实际 `apps/api` 的 `lint` 脚本只是 `eslint`（默认不做类型检查），且 `tsconfig.build.json` 明确 `exclude: ["**/*spec.ts"]`，因此 **85 个 spec 的类型错误不会被任何环节拦截**。现已把 `apps/api` 的 `lint` 改为 `eslint && tsc --noEmit -p tsconfig.json`（另提供独立 `typecheck` 脚本），并改写注释说明真实门禁位置（build 用的 tsconfig 排除 spec，不能拿 build 当类型门禁）。
- **匿名队伍列表契约对齐**：`GET /hackathons/:id/teams` 的匿名分支只返回 `{id, name, memberCount, captainId: null, members: []}`，与已发布的 `Team` 类型（`hackathonId` 必填、`captainId: string`）矛盾，外部调用者拿到的 JSON 与类型不一致。现补齐非 PII 字段（`hackathonId` / `slogan` / `createdAt`）使两个分支同构，`Team.captainId` 放宽为 `string | null`，并移除前端 `as ParticipantTeam[]` 的强制断言（该断言正是类型漂移长期未被发现的原因）。
- **积分 / 徽章缓存失效修正**：新增的 `['my-points']` / `['my-badges']` 失效调用全仓**没有对应的 query key**（真实 key 为 `['points','me',userId]` / `['badges','me',userId]`），属空操作 —— 注释声称修复的「完成课时后积分显示旧数字」实际并未生效。现统一改为真实 key 前缀。
- **依赖审计归零**：`pnpm audit` 原本有 15 条 high 公告未修（`fast-uri` / `brace-expansion` / `nanoid` / `browserslist` / `vite`），靠把 CI 阈值从 `high` 降到 `critical` 才转绿 —— 这是放宽门禁而非修复漏洞。现逐条修正 override 版本区间（其中 `vite` 被钉死在 6.4.3，命中 GHSA-587h-7wmj-h5pm），并在 `minimumReleaseAgeExclude` 中显式登记修复版本，确保 `pnpm audit --audit-level=high` 归零。
- **CI 超时与门禁**：放宽 `quality` / `production-images` / `api-integration` / `e2e-real-flow` / `go-quality` 的 job 超时（`e2e-real-flow` 原 15 分钟在「下载 Chromium + 30 条迁移 + seed demo + 起 API + 跑整套 Playwright」的负载下必然撞顶，且此前因上游失败一直被 skip）；把 Go 编译门禁从 `needs` 链移入 `quality` job，避免上游变红导致「Go 必须持续编译通过」这条承诺静默失效；修正 `pnpm audit --ignore <GHSA>` 在 pnpm 11 下会**短路整个审计**（恒输出「No new vulnerabilities were ignored」并 exit 0）的问题，忽略项改登记到 `auditConfig.ignoreGhsas`；`go-api` 的每日定时任务（连续 17 次全败、累计烧掉 1022 分钟、占私有仓月额度 51%）降为每周。

### Release Readiness — 全仓 Code Review、清理、安全加固与文档收敛

> 上线前终审（`review/RELEASE-QA-2026-11-29.md`）：Web 400 / API 771 单测全绿、Go 门禁通过、全量构建成功、docs:check 0 断链。发现并修复 1 项 P1：
>
> - **修复 `leaveTeam` 解散队伍缺锁定（P1）**：队长在队伍已有 `submitted` / `under_review` / `winner` 作品时退出即解散队伍，作品 `teamId` 被 SetNull 成孤儿、其余队员被无同意踢出；现复用 `cancelRegistration` 的锁定校验在事务内阻断，并补 4 例单测（`hackathons.service.ts`）。

> **覆盖范围**：7 项 P0 + 14 项 P1 缺陷修复、30 条 MySQL 8.0 真库验证迁移、前端 4,301 行死代码清理与 WCAG AA / Playwright E2E 收敛、黑客松提交闭环加固，以及 20 篇产品/用户旅程文档与 `pnpm docs:check` CI 门禁上线。详见 [合并报告](./review/CODE-REVIEW-REPORT-2026-11-28.md)。

- **P0 / P1 安全与核心逻辑修复（7 P0 + 14 P1）**：
  - **授权与证书不变量**：新增 `EnrollmentGrant` 授权账本模型（同一目标可并存 `order` / `degree` / `direct` 授权，退款或学位移课仅撤销对应来源授权）；证书签发纳入事务与 `@@unique([userId, type, refId])` 防并发双发，已撤销证书永久占坑不可重签；新增可空唯一列 `Order.pendingKey` 防止并发创建重复待支付订单。
  - **基础徽章与黑客松权限**：修复 `criteriaJson = null` 时 10 个内置简单徽章因 `false ?? ...` 恒无法解锁的 P0 阻断；参赛提交 DTO 收窄为 `draft` / `submitted` 并加服务端终态锁防止自封 `winner`；取消后重报重置审核态并清理/顺延队伍成员；补齐后台 `judge` 评审路由、评委 CRUD 与 `winner` 自动发证，非管理员邀请响应剥离 `inviteeUser` / `inviteeUserId` 并校验定向邮箱防抢领。
  - **数据暴露、限流与 SSRF**：公开讲师查询剥离 `contactEmail` / `notes` 并修正 `getStats` 完课率与公开态口径；修复 `enterprise` / `url-import` `@Throttle` 命名匹配（`short` / `medium`）恢复限流；收紧 BYOK 本地 Ollama SSRF 校验并补全 `class-validator` DTO 与 `verify` 限流；`learning-events` 原始遥测收口仅限 `admin`；对齐分页 `parsePage` / `parseLimit` 上限、附件预签时间窗口、学位删除守卫，以及 `RegisterPage` AI 自建课能力开关分流。
- **黑客松提交闭环收口**：`HackathonDetailPage` 向 `SubmissionSection` 自动传入当前用户所在队伍 `teamId`（`winner` 判奖可自动覆盖全体队员发证）；作品卡片支持全部 6 种评审状态徽章展示，进入 `under_review` / `winner` / `rejected` 后前端同步锁定编辑与提交入口。
- **数据库迁移真库演练（30 条迁移）**：在真实 MySQL 8.0 上通过全量 `prisma migrate deploy`，修复 `enrollment_grants` 66 字符索引名超限，并补回缺失迁移 `20261128070000_sync_missing_hackathon_invitation_schema`。
- **工程卫生、契约收敛与 E2E 门禁**：
  - 前端清理 8 个死文件与 16+ 未用导出（净删 4,301 行），恢复并接线 `AdminLayout` 的 [`MobileBlocked`](./apps/web/src/components/MobileBlocked.tsx)，修复 `admin` / `hackathons` 29 个文件 136 处 WCAG AA 对比度问题，Playwright E2E 收敛至 **`46 passed / 0 failed / 6 skipped`**。
  - 后端新增 [`cms-content.mapper.ts`](./apps/api/src/modules/cms/cms-content.mapper.ts) 清零 27 处 CMS `as never`、收敛通知/分页/队列常量并清零全仓 ESLint 警告；`apps/api-go` 明确 `FROZEN` 边界并收敛 `registrationGuard` 规则漂移。
- **产品文档体系与校验门禁**：新增 20 篇产品/用户旅程文档（[`docs/features/`](./docs/features/README.md) + [`docs/user-journeys/`](./docs/user-journeys/README.md)），同步双语 README 与手册，45 篇历史审计归档至 [`review/archive/`](./review/archive/README.md)，并在根目录与 CI 接入 `pnpm docs:check`（`node scripts/check-doc-links.mjs --strict`）零断链门禁。

### Changed — 分支合并

- **`chore/review-cleanup-docs` 并入 `main`**：9 个提交、297 个文件（+12,949 / −6,757）以 merge commit 形式并入 `main`，**无冲突**。内含 7 个 P0 + 14 个 P1 安全修复、`enrollment_grants` 授权账本与唯一键迁移（`20261127100000_p0_enrollment_grants_and_unique_keys`）、补回的 `20261128070000_sync_missing_hackathon_invitation_schema` 缺失迁移、前端 4,301 行死代码清理与 WCAG AA 对比度修复、`PRODUCT_MANUAL.md` F-01～F-57 逐功能点表格，以及 `pnpm docs:check` 文档链接零断链门禁。合并后 `prisma migrate deploy` 在真实 MariaDB 上全量应用通过（30 条迁移）。

> **单仓单产品：不再有独立的 Community 仓库。公开的 AGPL 社区版归档，其历史合并回本仓库，文档与前台统一到单一口径。**

### Changed — 仓库单仓化

- **历史合并**：`SecondPlanet/community`（v1.10.0 技术预览，AGPL-3.0）的 14 条提交以 merge commit 形式并入 `main`，代码基线仍以 Enterprise 为准；保留 `community/v1.10.0` 标签指向原 SHA。
- **并入社区治理文件**：`CONTRIBUTING.md`、`SECURITY.md`、`TRADEMARKS.md`、`.github/pull_request_template.md`，以及密钥与依赖协议扫描 `scripts/scan.sh` + `scripts/gitleaks.toml` + `scripts/scan-license-allow.txt`。扫描规则按私有仓口径裁剪：去掉公开仓专用的 PII / 生产域名 / 企业标识规则，依赖白名单不再放行 AGPL。
- **拆除发行版拆分机制**：删除 `COMMUNITY_SYNC.md`、`edition-manifest.json`、`deploy/edition-manifest.test.mjs`；`docs/OPEN_CORE_STRATEGY.md` 重写为 `docs/PRODUCT_STRATEGY.md`；README 中英文版的发行版说明改为单仓说明；移除 `community` remote。
- **前台与 seed 链接**：首页 hero 与页脚的「GitHub 开源仓库」入口改指组织主页 `github.com/SecondPlanet`（源码仓已私有化，旧链接会 404）；`apps/api/prisma/seed.ts` / `seed-cms.ts` 的占位 URL 同步更新。
- **README 中英文版同步单仓口径**：标题与简介去掉「企业版 / Community」分版表述，补仓库信息表（Git 地址、分支策略、许可证、治理文件）、`scripts/` 与 `.github/workflows/` 代码地图、`pnpm setup:demo` 与 `bash scripts/scan.sh` 门禁命令，并按实测回填指标（API 81 suites / 666 tests、Web 64 files / 339 tests、deploy 17/17、Prisma 索引 121、迁移 29、API domain 37）。
- **安全**：`apps/api-go/docs/phase-1-milestone-report.md` 里误留的 refresh_token 改为 `<redacted>`（由新增的 `scripts/scan.sh` 扫出）。

### Fix — 黑客松数据完整性

- **schema 与迁移漂移修复**：`9d559d0`（黑客松 3:4 海报体系）给 `hackathons` 加了 `tagline` / `portrait_banner_url` / `allow_invitations` / `invite_reward_*` 共 7 个列，并在 `schema.prisma` 新增 `HackathonInvitation` 模型，但**没有生成对应的迁移文件**。结果是生产库里没有这些列、也没有 `hackathon_invitations` 表，任何 `Hackathon` 查询都会报 `Unknown column`（黑客松与报名功能整体 500）。本次补齐迁移 `20261128070000_sync_missing_hackathon_invitation_schema`（全部为加法/扩容变更，不删除任何数据），并新建 `hackathon_invitations` 表。
- **报名数据保全回归**（`apps/web/e2e/hackathon-registration-integrity.spec.ts`）：管理页重构为多工作区后，后台任何一次保存都会 PATCH 整个黑客松对象；新增真实 API + 真实数据库的回归用例，覆盖「保存基础信息」「保存报名设置」「审核报名」「取消活动」四个动作，每步之后断言报名字段配置、报名记录、`answers` 与提交时表单快照 `formSnapshot` 全部完好。chromium 与 mobile-chrome（Pixel 5）两端各 4 个用例全部通过。
- **删除活动收紧（报名数据零丢失）**：删除守卫原先用 `status != 'cancelled'` 过滤报名，报名全部取消后活动就能删 —— 而 `hackathon_registrations` 的外键是 `onDelete: Cascade`，删除活动会把报名行连同 `answers` / `formSnapshot` 一起抹掉，审计链断裂。现在改为**只要存在任何报名记录（含已取消）就拒绝删除**，报错带具体阻断原因（报名条数 / 队伍数 / 作品数）并提示改用取消活动（`cancelled`）下架。配套补 3 个服务层单测 + 1 条真实 API 回归（断言删除返回 400 且报名数据一条不少）；`hackathon-axe.spec.ts` 的 fixture 清理同步从「删活动」改为「取消活动」——首页只拉 `active` / `upcoming` / `finished`，`cancelled` 不会泄进首页列表。

### Fix — 黑客松报名闭环

- **评审中禁止报名**：`judging` / `finished` / `cancelled` 状态后端拒绝报名，前端详情页同步隐藏报名入口（此前详情页只挡了 `finished`/`cancelled`）。
- **报名强制登录**：未登录点报名跳登录页，登录/注册完成后回跳原报名页；注册页补 `register=1` 深链直达。
- **手机端**：列表页 hero 不再占满首屏、状态筛选栏不再被截断，报名按钮可直接点击跳转。

### Changed — 视觉底座暗色模式修复（治本）

- **背景**：`c630fa6` 把全站硬编码颜色迁到 design token 后，暗色阶整体反转（`neutral-900` 变主文字浅色 #eeeeec、`neutral-50` 变深色 #111110），历史 `dark:` 钉扎批量失效，axe 无障碍门禁连环报警。
- **定下的规则**：**恒定深底只能用 `neutral-950`（两主题都是最深），其余 neutral 一律视为随主题翻转**。新增语义 token `--ink-fg`（`text-ink-fg`）：墨面上的文字两主题恒亮，「墨色永远配浅字」。
- **落地**：全站黑卡 `bg-neutral-900` → `bg-neutral-950` 并配套 hover 修复；`text-neutral-0` / `dark:text-neutral-50` / `dark:border-neutral-50` 等旧阶钉扎全量清理；主按钮暗色 brand-700 是浅青，补 `dark:text-neutral-950`。
- **门禁脚本**：新增 `apps/web/scripts/migrate-ink-surface.mjs`，按「墨面 / 翻转面 / 彩色底」三类表面校验文字 token 是否配对（`--check` 有违规即 exit 1，可进 CI）。
- **字体全自托管**：`@fontsource/noto-sans-sc`、`@fontsource/jetbrains-mono`、本地 Satoshi（`apps/web/public/fonts/satoshi/`），OFL-1.1 加入扫描白名单。

---

## v1.11.0 (2026-11-06)

> **黑客松作品评分记录评分人，学员端评审反馈带署名；同时修掉「队伍成员名一直显示占位符」这个从 v1.10.0 上线就存在的老 bug。**
>
> 线上地址：https://www.secondplanet.cc/hackathons
>
> 累计:163 行新增 / 23 行删除（17 文件）,零回退。门禁：deploy 19/19 / API 666 过（9 skip）/ Web 64 文件过（1 skip）/ eslint 0 error / 双端 build 全绿。迁移纯增量，存量报名与作品数据零改动。

### Major — 评分人留痕

- **新增字段**：`submissions` 表加 `scored_by_id` / `scored_at` 两列（均可空，FK 指向 `users.id`，`ON DELETE SET NULL`），迁移 `20261103000000_add_submission_scorer`。
- **写入**：管理员评分时落 `scoredById` + `scoredAt`；作品列表与详情返回 `scoredBy` 关系（id / name / avatarUrl）。
- **展示**：后台作品评分明细显示「上次评分人：姓名 · 时间」；学员端评审反馈带评分人署名。
- **类型收口**：`packages/shared-types` 的 `Submission` 补齐三个字段，同时补提交了长期落后的 `dist` 产物 —— 此前 `dist` 落后于 `src`，每次 `pnpm build` 都会把工作区弄脏。

### Fix — 队伍成员名一直显示占位

- 参赛队伍卡片此前读 `member.userName`，而后端 `members` 返回的是 `user` 关系 → 学员端从上线起就一直显示「参赛成员」占位，从不显示真实姓名。改读 `member.user?.name`，类型同步收口到 `participantApi.ts`。

### Infra

- **本地 compose 换存储实现**：MinIO 开源版镜像已于 2025 年从 Docker Hub / quay.io / dl.min.io 全部下架，改用 Apache-2.0 的 RustFS（S3 API 兼容，`MINIO_*` 环境变量保持不变，应用侧零改动）。生产 `docker-compose.production.yml` 未改。
- **`edition-manifest.json` 锚错 commit**：`communityCommit` 原写成短 SHA `0fa9fe8`，既过不了 `deploy/edition-manifest.test.mjs` 的 40 位 SHA 守卫，指的也不是社区版 v1.10.0（那实际是 v1.10.0 之后的一条 CI 提交）。现锁定 `f99c3f20e30a1067154108603013598f314d8781`（`refs/tags/v1.10.0`），并恢复被短 SHA 弄挂的 `pnpm test` deploy 门禁。

### 文档

- 新增 `docs/TEST-GUIDE-v1.10.zh-CN.md`：黑客松平台测试验收指南（专用测试账号 + 专用测试活动，不影响正式数据；**文档内含测试账号明文口令，仅限内部测试人员使用**）。

## v1.10.0 (2026-10-30)

> **黑客松从"纯外链展示"升级为站内对外报名与筛选平台：报名表单自定义、报名审核、私有附件、组队、作品提交与评分完整闭环。**
>
> 分支 `feature/hackathon-participation-platform` 5 个提交：功能 → 安全审计修复 → 幂等/存储加固 → 对比度/暗色修复 → 多 agent UX/a11y 复核修复。迁移纯增量，存量外链黑客松与历史报名全部保留。
>
> 累计:4247 行新增 / 829 行删除（54 文件）,零回退。门禁：API 666 过 / Web 339 过 / axe 明暗双主题 0 serious / Playwright 23 过 / 双端 tsc+build 全绿。

### Major — 对外报名与审核闭环

- **报名模式**:`hackathons.registration_mode` ENUM(`internal`/`external`)，`registration_url` 非空的存量活动自动回填为 `external`；站内活动走完整报名流，外链活动保持原样不丢数据。
- **后台自定义报名表单** (`registration_fields` JSON)：文本 / 多行 / 下拉 / 多选 / 数字 / URL / 文件 七种题型，必填、占位、选项、字数上限均可配；后台实时预览与学员端渲染一致（多选=复选卡片、文件=上传按钮）。
- **报名审核**：报名记录新增 `review_status`(`pending`/`approved`/`waitlisted`/`rejected`)+ 审核备注/时间/人，存量 `registered`/`checked_in` 报名自动回填 `approved`；后台支持按状态筛选、搜索、逐条审核。
- **参赛门槛**：只有通过审核的报名才能组队 / 提交作品（`ensureApproved`），提交窗口受活动开始/结束/截止时间约束（`ensureSubmissionOpen`）。

### Major — 私有附件与上传安全

- **非公开附件桶**：新增 `MINIO_PRIVATE_BUCKET`（默认 `ai-academy-private`，生产 compose minio-init 自动创建，不公网可读）；key 按 `{prefix}/{hackathonId}/{userId}/{ts}-{rand}` 作用域隔离。
- **附件元数据入库前校验** (`verifyPrivateAttachment`)：key 前缀 + headObject 比对 size/MIME，防止伪造 key 引用他人文件；`uploadedBy` 回标，上传者离队后队员仍可下载其附件。
- **预签名下载**（5 分钟有效期）：报名附件仅本人+管理员；作品附件仅队长/队员/上传者+管理员。
- **存储故障兜底**：headObject 网络故障从 500 改为 503"对象存储暂不可用"，幂等重试不再被中断。

### Major — 幂等与并发

- **报名幂等**：答案对比改用 `stableStringify`（递归 key 排序 + 剥离 `uploadedBy`），JSON key 顺序不再造成误判；未变更重复报名在附件校验前直接返回，存储故障不阻断幂等命中；并发双击 P2002 捕获后返回既有记录。

### Major — 组队 / 提交 / 评分

- 作品提交新增 `attachments` JSON 附件集（私有桶+预签名下载+成员可见性）。
- 评分记录评分人 id，管理员评分明细页展示 `/100`。

### Major — 体验与无障碍（多 agent UX 复核 + axe 门禁）

- **对比度 WCAG AA 双主题**：`#666` → `#525252`，批量修复 15 文件；CMS 枚举徽章 `bg-*-100 text-*-700` 色板补 `-700` 档 + Tailwind safelist（DB 注入类扫描不到）+ seed 暗色变体，暗色下徽章恢复可见。
- **暗色模式修复**：修复批量 `dark:text-[#F5F4F0]` 盖掉白底按钮文字、hero 状态徽章白底白字等回归。
- **报名表单**：`noValidate` + 中文行内错误 + `aria-invalid`/`aria-describedby` + 聚焦首个错误；新增取消按钮；取消报名点击区 ≥32px。
- **后台**：报名/作品列表表格语义（role=table/row/cell），逐行 aria-label；拒绝按钮危险色样式；评委/赞助商删除需确认；字段显示 label 而非仅 placeholder。
- **根因修复**（全站可选 URL 字段受益）：`SafeUrl` 装饰器空串不再当非法 URL（此前不传头像就加不了评委/赞助商 400），错误信息 `$property` 正确插值，附 4 个单测。
- **跳转主内容链接**、布局 `main#main-content`；上传错误统一中文文案。
- **常驻 axe e2e 门禁**：`apps/web/e2e/hackathon-axe.spec.ts` 强制明暗双主题 0 serious/critical。

### 升级说明（生产）

- 迁移 `20261029150000_add_hackathon_participation_review` 纯增量，已在含存量数据的库上 dry-run 验证（外链模式回填、审核状态回填、URL 保留）。
- 无需新增必填环境变量；`MINIO_PRIVATE_BUCKET` 缺省 `ai-academy-private`，compose minio-init 自动建桶。
- 发布前先跑 `./deploy/backup-production.sh`（Deploy production 工作流内含备份步骤）；迁移只前向执行。
- 唯一未在本地实测项：真实 MinIO 上传链路（容器仓库网络不可达），已由单测 + 配置审查覆盖；上线后建议做一次真实上传冒烟。

---

## v1.9.0 (2026-10-06)


> **First v1.9 release: chat streaming + RAG lesson scope + admin AI 运维 5 tab + ⌘K 命令面板 + 答案键隔离 + 注册 onboarding + YouTube iframe_api 升级.**
>
> 完整覆盖 [PLAN-v1.9-batches-5-plus.md](./review/archive/PLAN-v1.9-batches-5-plus.md) §3.4/§3.5/§3.6/§3.7/§1/§3.8 + 复核 [CLAUDE-REVIEW-2026-09-13.md](./review/archive/CLAUDE-REVIEW-2026-09-13.md) D1–D5 全部修复。内部代号 `alpha.2`(沿用 plan §1 路线图)。
>
> 累计:7292 行新增 / 267 行删除,零回退。

### Major — Admin AI 运维 5 tab 单页 (C-03, plan §3.5)

- **`AdminAiPage` 单页 5 tab**:`provider-config`(原有)+ `runtime-control` / `metrics` / `dlq` / `alerts` 四块全部接上 `/api/v1/admin/ai-operations/*` 后端,运行开关、实时指标、DLQ 重放、告警评估一站式可见。
- **共享契约 fixtures** (`adminAiOpsFixtures.ts`):URL 路由响应形状统一,避免双测试文件漂移;`keepMounted` 让切换 tab 保留 cursor / window / 最近评估结果。
- **CAS + stale refetch 兜底**:runtime PATCH 用 `expectedUpdatedAt` 做乐观锁,409 `AI_RUNTIME_CONTROL_STALE` → toast + refetch,避免管理员双开盖掉对方改动。
- **DLQ replay 兜底**:replay 404/409 触发 DLQ refetch,toast 显示后端 message(不再静默卡住列表)。
- **DI 修复**:`useApiMutation` 新增 `onError` 返回 `true` 抑制默认 toast,允许上层自定义错误反馈。

### Major — Chat streaming + RAG lesson scope (C-02, C-09')

- **流式 3-event 协议** (`delta` / `done` / `error`),前后端对齐;前端 `WebAssistantDrawer` 流式消费,断线/重连 UI 完整。
- **RAG 课时上下文**:chat request 新增 `lessonId` / `courseId`,后端 `chat.service` 进入课时上下文后只返回该课相关 source chip;`ChatSource.type` 加 `'lesson'` 与后端对齐。
- **ChatSource lesson 类型**:`WebAssistantMessage` TYPE_META Record 加 `'lesson'` entry + icon(避免 React 崩)。
- **chat error 文案**:细化错误码(BUDGET_EXHAUSTED / BYOK_DISABLED / PROVIDER_TIMEOUT / RATE_LIMIT),用户可见中文不再笼统 "网络错误"。
- **chat request timeout 65s**:覆盖 Provider 默认 10s,避免前 10s 客户端先掐断。

### Major — ⌘K 命令面板 (C-06, plan §3.6)

- **静态命令数组** + `>` 前缀过滤:我的学习 / 证书 / 订单 / 新建 AI 课程 / 切换深色模式 / 各 admin 页 + admin `AI 运行开关`(深链到 C-03 runtime-control tab)。
- **不做**命令注册 schema / 插件化,也不在 ⌘K 内直接执行高危 mutation(开关 kill switch 等),高危操作只导航到对应页面由 ConfirmDialog 兜底。

### Major — 答案键隔离 + 允许重做 (B-01, plan §1)

- **API 出口层 sanitize**:新增 `sanitizeGrading()`,递归剥掉 `correctAnswer` 字段保留 `explanation` / `feedback` / `misconceptions` / `mastery` / `masteryUpdates` / `recommendation.message`。DB 写入未动(`gradeChoices` 仍写 `correctAnswer` 给 teacher review / audit)。
- **3 条 API 出口路径全覆盖**:`attemptView.completed` / `findAttemptReplay` / `submitAttempt` 同步评分路径,任何返回 attempt 视图的请求都不会泄露答案。
- **前端 AssessmentPanel "重新作答"按钮**:用 `crypto.randomUUID()` 触发新 `clientSubmissionKey`(DB `@@unique([assessmentId, userId, clientSubmissionKey])` 天然支持新 attempt),react-query 写新 cache key → 自动轮询。`lastAnswersRef` 内存保留上次答案,避免 redo 时答案丢失。
- **TS 类型**:`AssessmentAttemptCompleted.grading.items[].correctAnswer` 字段删除;`fallback` 文案不再含 `正确答案:` 拼接,改为引导到 AI 助教追问。

### Major — AI 注册 onboarding (C-07, plan §3.8 方案 A)

- **复用路由**:`RegisterPage` 成功 → `/ai-courses/new?onboarding=1`(`CreateAiCoursePage` 加 `useSearchParams` 检测);已有项目用户跳过 onboarding 直接落首页。
- **顶部引导 hero**:onboarding=1 时小标题 "欢迎,先告诉 AI 你想学什么" + "可随时跳过,之后从首页也能开始" + 跳过按钮(次要按钮,导航至 `/`)。
- **失败不阻塞**:`getLearningHome` 抛错时不阻塞 UI,用户可手动跳过或继续填表单。

### Major — YouTube 进度同步升级 (A-09, plan §3.7)

- **官方 iframe_api 替换 postMessage 主路径**:新增 `useYoutubeProgress` hook,加载 `https://www.youtube.com/iframe_api`,`YT.Player.getCurrentTime()` 每 5s 推入 eventBuffer;`getDuration()` onReady 写回 `mediaDuration`。
- **postMessage fallback 保留**:iframe_api 在某些环境被屏蔽 / CSP 误拦时仍能记录位置;两条路径共享 `ytLastReportedRef` 去重,避免双倍 push。
- **CSP 放行 (最小集)**:`apps/web/index.html` 的 `script-src` 加 `https://www.youtube.com`,新增 `frame-src https://www.youtube.com`;`deploy/nginx.conf` 同步。**未放宽任何其它域。**
- **A-10 自动完成未扩展到 YouTube**:iframe_api 进度行为与 `<video>` timeupdate 不同,留独立批验证。

### Major — 课程完成闭环 (batch-7 A-04 / A-05 / C-05)

- **A-04 相似课程**:`CoursesService.findSimilar` 暴露给前端,`CourseDetailPage` 在 enroll CTA 旁展示相似度匹配的其它课程(基于章节向量)。
- **A-05 完成通知**:`ProgressService.markLessonComplete` 触发 `personal_assessment_completed` 等 LearningEvent,`NotificationsService` 监听后入站;`MyLearningHomePage` 实时刷新。
- **C-05 笔记时间戳跳转**:`NotesPanel` 新增 `onSeek` props,父组件在直接 `<video>` 课时传入 `video.currentTime` setter;iframe/YouTube 课时降级为纯文本 span(跨域无法 seek)。
- **AI 课程 plan 草稿持久化**:`CourseQuestionComposer` 草稿写 sessionStorage,关 tab 自动清,避免跨会话泄漏;粘贴超 500 字显式截断并提示。
- **A-03 NotesPanel 时间戳跳转**已在前批完成,本批锁定 iframe 课时降级分支。

### Critical fixes — Reviewer 复核 D1–D5

- **D1 假预算 checkbox**:`AdminAiPage` runtime-control 改用真实 AI_RUNTIME_CONTROL_STALE 状态徽章,避免假"开启"诱导误操作。
- **D2 死 invalidate keys**:`['admin-ai-capabilities']` / `['ai-config']` 改为真实 student-side query keys(`chat-capabilities` / `ai-personal-courses`),kill switch 真的让 chat 立即 429 + 自建课程 503。
- **D3 编辑互踩**:`updatedAt` 是单行,platform-budget save 会覆盖未保存的 personal-courses 改动。`dirty` ref guard + 409 CAS 拒绝 clobber。
- **D4 tab 状态丢失**:`Tabs.TabPanel` 新增 `keepMounted` 可选 prop,**只 admin 启用**;CourseDetailPage 视频 tab / HackathonDetailPage / DegreeDetailPage 行为不变(`hidden` 不会暂停 `<video>`)。
- **D5 失实文案**:`personalCoursesDisabled` 关闭时文案改"进行中的生成会 503 失败,可重试;chat 将返回 429;BYOK 不受影响"。原"已有项目继续运行"与 `ai-model-gateway.service.ts:63` 实际行为不符。

### Infrastructure — 多 Provider 统一抽象 (v1.8.0 → v1.9.0)

- **多 Provider 统一抽象**(`ai-provider.service`):BYOK + 平台 provider 路由,统一接口给 chat / ai-course-generation / personal-learning 三个调用方。
- **MiniMax / OpenAI / Gemini transport 统一**:`ai-model-gateway/transport` 统一错误码 / 超时 / 重试退避。
- **chat 65s timeout 覆盖 Provider 默认 10s**(同上 C-02)。

### Verified (本机)

| 检查 | 结果 |
|---|---|
| `apps/web` tsc | 0 错 |
| `apps/api` tsc | 0 错 |
| `apps/web` vitest | 326 passed / 9 skipped(61 文件) |
| `apps/api` jest | 646 passed / 9 skipped(79 套件) |
| `vite build` | ✅ 4.10s |
| `pnpm e2e` (Playwright) | 35 passed / 10 failed(后端未起,vite proxy ECONNREFUSED)/ 3 skipped |
| `deploy/edition-manifest.test.mjs` | 2/2 passed |

### Known limitations (不在 v1.9.0 范围)

- **C-04**(证书签发自动化)**→ v1.10**:lesson-scope RAG 已在 batch-4 落地,embedding 需要向量基础设施,v1.9 不做。
- **e2e 10 个失败 + e2e-real-flow + AI_REAL_INTEGRATION**:**本机无 Docker daemon 跑不了**,需在 CI 或具备 Docker 栈的环境跑。代码本身无回归。
- **Bilibili 课时进度同步**(A-09):⛔ `player.bilibili.com` 无对外 API,只能手动标完成。

### Migration notes

- **CSP 部署面**(A-09):生产 nginx.conf 必须同步更新 `script-src https://www.youtube.com`;否则 iframe_api 加载被拒回退到 postMessage(功能可用,但缺官方 `getDuration` 精度)。
- **DB schema**:无迁移(`@@unique([assessmentId, userId, clientSubmissionKey])` 已天然支持 B-01 重做)。
- **新增 npm scripts**:`pnpm test:ai-course:integration`(需真实 AI key)、`pnpm e2e`(Playwright smoke)。

### 4 commits (新)

```
351ed28 docs:    v1.9-alpha.2 状态文档 (含 e2e 事实)
eada843 feat(api): 多 Provider 统一抽象 + MiniMax transport
4149e93 feat:    web v1.9-alpha.2 — admin AI 运维 5 tab + chat 流式 + ⌘K + onboarding + YouTube iframe_api
4b93733 feat:    backend v1.9-alpha.2 — chat streaming + RAG + 课程完成闭环 + B-01 答案键隔离
```

---

## v1.8.2 (2026-09-13)

> **Hotfix: payment/soft-delete correctness, security hygiene, dead code removal.** Audit-driven fix set covering the order/course/degree/hackathon surfaces, plus a deploy-script hygiene fix and dead-code pruning. Carries over in-progress AI course composer polish and the AI self-build course go-live runbook from the worktree.

### Critical fixes

- **Charity courses no longer charge.** `OrdersService.createOrder` now treats `costType: charity` exactly like `costType: free` (free-enroll path) on both course and degree branches. Previously only `free` was free; `charity` was billed at `course.price`, contradicting the UI ("免费/立即报名"), the access policy, and `EnrollmentsService`. Now all three layers agree.
- **Course delete can no longer destroy paid users' data.** `CoursesService.delete` now refuses when enrollments or orders exist and tells the operator to archive (`status=archived`) instead. Hard-deleting cascaded to `ProgressRecord`/`Review` (`onDelete: Cascade`) and stranded `Enrollment`/`Order` as `SetNull` ghosts — paid users' orders vanished from "我的订单" and became unrefundable.

### Major fixes

- **No more duplicate orders for one purchase.** `OrdersService.createOrder` reuses an existing pending order for the same `(userId, type, target)` instead of always creating a new one. Closing and reopening the purchase modal no longer produces two payable orders.
- **Paid courses play immediately.** `PurchaseModal` now invalidates the matching `[type, itemId]` query after successful payment; the 5-minute detail cache was serving the pre-purchase `videoUrl=null` and made the lesson unwatchable until the cache expired.
- **Reviews require an active enrollment.** `ReviewsService` enrollment lookup now requires `deletedAt:null` and `expiresAt>now`, so a refunded/revoked enrollment can no longer post a review that still counts toward the course rating.
- **Public degree details no longer leak learner IDs.** The `enrollments` include on course shape now only selects `id` (no `userId`), filters `deletedAt:null`, and the response drops the raw nested `courses` tree. `learnerCount` reflects active enrollments only.
- **Removing a course from a degree revokes its degree-granted access.** `DegreesService.linkCourses` now revokes `source='degree'` enrollments for any course removed from a degree, so users lose access to lessons that are no longer part of the path.
- **Hackathon submissions respect `submissionDeadline`.** New `ensureSubmissionOpen` gates both `createSubmission` and `updateSubmission`; submissions after the deadline are rejected. (Before: only the create/edit deadline itself was validated, not the submission.)

### Minor

- **Order action buttons debounced + confirmed.** `OrderDetailPage` pay/cancel/refund buttons disable while pending; cancel and refund go through `ConfirmDialog` (which debounces double-clicks). Stale copy "1-3 个工作日处理" replaced with the accurate "退款已完成, 学习权限已收回" (refund is synchronous and revokes enrollment immediately); related enrollments/course/degree caches invalidated. The same fix was applied to `OrdersPage`.
- **Display name length aligned end-to-end.** `RegisterDto`/`LoginDto` get `@MaxLength(50)` and the email/password provider enforces the same cap, matching `RegisterPage`.

### Security / deploy

- **`deploy/bootstrap-host-ubuntu.sh` no longer leaks the source IP.** Removed the hardcoded `aicourse.49.234.25.35.sslip.io` default; the domain argument is now required (`${1:?...}`).

### Dead code removed

- `apps/web DashboardPage.tsx` + its widgets test (re-exports only, replaced by `PlatformLearningPage`).
- `apps/web cmsApi.ts`: `getAppSettings`, `getDateFormats`, and the supporting `AppSetting`/`DateFormatTemplate` types (no callers; admin uses different endpoints).
- `apps/api-go/cmd/poc-{schema,ext-deps}/main.go` and the now-empty `cmd/` subdirs (phase-0 POC superseded by the sqlc/atlas path).

### Carry-over (from worktree)

- `apps/web`: `CommandPalette` result list / keyboard nav, `Layout` theme plumbing, `WebAssistantDrawer` send-error/optimistic message handling.
- `apps/web`: `AiCoursePlanPage`, `CourseQuestionComposer`, `AdminAiPage` composer polish; `PlatformLearningContainer` learning workspace UX.
- `apps/web/lib`: `apiError`, `chatApi` client-side normalization.
- `apps/web`: `tailwindcss-animate` dependency + `tailwind.config.js` plugin enable.
- `docs/FEATURES.md` / `FEATURES.zh-CN.md`: feature book refresh.
- `deploy/AI_GO_LIVE.md`, `deploy/ai-preflight.sh` + test, `deploy/ai-runtime-control.sql`: AI self-build course production runbook, read-only host preflight, idempotent kill-switch seed.
- `review/archive/UX-AUDIT-2026-09-11.md`, `todos/auth-t7-t9.md`, `todos/go-migration-2026-08-12.md`: working notes.

### CI / tests

- `apps/api`: 582 tests passing (573 prior + 9 new).
- `apps/web`: 244 tests passing; `tsc --noEmit` clean.

---

## v1.8.1 (2026-09-04)

> **Hotfix：v1.8.0 后发现的登录态与回归修复。** 三个在 v1.8.0 tag 之后合入 main 的问题必须进入正式版本：自服务端点被 fail-closed 守卫误伤（所有用户 `/users/me` 403）、前端 auth refresh 竞态（偶发被踢回登录页）、以及 e2e 套件与重设计后的 UI 不同步。

### 修复

- **`GET /users/me` 等自服务端点 403**：RolesGuard 改为 fail-closed 后，`GET /users/me`、`POST /users/me/change-password`、`PATCH /users/:id`（自改）缺少 `@Roles` 注解，一律 403。已补注解并全仓扫描确认无其他遗漏。
- **前端 auth refresh 竞态**：AuthProvider boot 与 401 拦截器各自独立发 `POST /auth/refresh`，refresh token 一次性轮换导致并发复用旧 cookie 互相挤掉登录态。收敛为全站共享的 in-flight `refreshSession()`。
- **e2e 与重设计同步**：学习页移动端 tab 文案变更（"课程目录/本节学习"→"目录/学习"）导致 ai-course 浏览器测试找不到元素；⌘K 搜索弹层测试加固（重试点击 + 失败时输出 pending 请求清单 + vite server 日志接入 CI）。

### CI

- CI 失败时自动上传 Playwright 现场产物（screenshot / video / error-context），保留 7 天。

## v1.8.0 (2026-09-03)

> **Release theme: MultiModel — one AI layer, any provider.** This release unifies all AI features behind a single provider abstraction, adds MiniMax as a first-class provider, completes the rebrand to SecondPlanet across packages and deployment, and hardens the production deploy path for Tencent Cloud hosts.

### AI providers

- Unified all AI features behind a common provider abstraction with per-provider output-schema support.
- Added MiniMax as a first-class AI provider alongside existing providers.
- Added a database migration expanding AI provider config ciphertext storage.

### Production deployment

- Hardened deployment for constrained Tencent Cloud hosts: resumable image pulls, region-based registry selection, and domestically built Tencent registry images.
- Proxied the public sitemap to the versioned API and preserved the remote deploy script across backups.

### Branding and packaging

- Rebranded AI Academy to SecondPlanet across npm package names, the Go module path, environment templates, docs, and deploy configuration.
- Established the SecondPlanet Enterprise open-core model and published the product feature book (`docs/FEATURES.md`, `docs/FEATURES.zh-CN.md`).

### Quality

- Added page-level tests for home, auth, courses, hackathons, profile, and about pages, plus points service/controller tests.
- Fixed in-flight AI course learning state preservation.

## v1.7.0 (2026-08-23)

> **Release theme: build your own AI course from any question.** This release introduces a private, end-to-end AI learning workspace that turns a question, topic, keyword, or book into an editable curriculum, structured lessons, understanding checks, and a course-aware tutor. The feature is protected by explicit capability flags and remains off until the target environment passes the real-provider activation gate.

### Personal AI courses

- Added the AI Course Hub for creating, continuing, archiving, restoring, and monitoring private courses.
- Added idempotent course creation from a question, book, keyword, learning goal, target level, time budget, language, math, code, and explanation-depth preferences.
- Added editable AI-generated course plans with concepts, chapters, lessons, duration estimates, hidden lessons, optimistic version checks, and explicit approval before materialization.
- Added structured lesson generation, stable deep links, reading-position recovery, next-lesson generation, and version-safe regeneration that preserves the last ready lesson.
- Added saved lesson variants for “simplify,” “deepen,” and “new example.”
- Added three-question understanding checks with per-question feedback, misconceptions, mastery evidence, and one recommended next step.
- Added a project-scoped AI tutor with persistent sessions and lesson-aware context.

### Learning experience

- Added a responsive shared learning workspace: three columns on desktop and accessible curriculum/content/tutor tabs on mobile.
- Added canonical lesson URLs, hidden/deleted lesson normalization, refresh/login recovery, assessment drafts, keyboard navigation, focus management, and accessible drawers.
- Added safe structured content rendering, HTTPS-only links, dark-mode contrast fixes, and fail-closed capability routing.
- Kept platform courses and personal AI courses on explicit, compatible navigation policies without mastery locks on private AI curricula.

### Privacy, safety, and integrity

- Added unified course/project access policies across course, enrollment, order, progress, note, event, practice, review, certificate, degree, search, RAG, sitemap, and statistics paths.
- Personal courses are owner/admin only, never become public through free enrollment, and return `404` for unauthorized resource guesses.
- Personal courses do not grant platform points, badges, formal course certificates, or degree certificates.
- Added deterministic content-safety checks with an optional classifier for course creation and tutor messages, plus stable `CONTENT_RESTRICTED` responses.
- Added prompt-boundary escaping, answer-key projection, metadata allowlists, sanitized Markdown, and evidence-artifact privacy scanning.

### AI execution and cost controls

- Added a transactional database outbox, BullMQ queue, fixed job IDs, execution leases, per-user Redis semaphores, automatic/manual retry, reconciliation, and an independent AI Worker process.
- Added durable provider-output checkpoints so a Worker crash after provider success does not cause a duplicate model call.
- Added atomic per-execution budget reservations, actual-usage settlement, conservative unknown-usage settlement, platform/user/feature limits, BYOK isolation, and structured `429` responses.
- Added provider verification for user configurations, a shared model gateway, model/schema validation, and usage attribution by project, job, provider, and model.
- Added runtime personal-course and platform-budget controls with optimistic concurrency and transactional audit logs.

### Operations and deployment

- Added a one-shot migration service and independent `ai-worker` service to the production Compose topology; the API no longer runs migrations at startup.
- Added Worker heartbeat/readiness, graceful drain, queue metrics, provider error/cost metrics, alerts, DLQ inspection/replay, budget thresholds, and rollback guidance.
- Added a public capability endpoint so the Web app hides AI routes and navigation while the deploy flag or runtime kill switch is disabled.
- Added strict production configuration validation for AI budgets, queue leases, Worker heartbeat, alert webhooks, immutable image tags, and secrets.

### Verification

- NestJS API: **72 suites / 541 tests passed**; the real-dependency suite is gated separately.
- Web unit tests: **45 files / 197 tests passed**.
- AI browser release gate: **5/5 passed** across desktop, tablet, mobile, capability-disabled, and dark-mode flows; no Axe serious/critical exemptions.
- Real MySQL/Redis AI recovery: **9/9 passed**.
- Queue recovery service suite: **48/48 passed**, with complete Q1–Q14 evidence.
- AI contract preflight: **66/66 passed**.
- Migration snapshot, HTTP permission/control matrix, 1,000-project Hub load, 20-request budget concurrency, Go compatibility, production builds, and evidence privacy scans passed.

### Activation note

- `AI_PERSONAL_COURSES_ENABLED` remains `false` by default.
- Before enabling it in production, run the same-SHA hosted CI bundle, deployment preflight, staging real-provider smoke with explicit cost acknowledgement, and the documented alert/rollback rehearsal.

---

## v1.5.6 (2026-08-12)

> **Release theme: truthful product behavior and end-to-end reliability.** This patch removes fabricated success states, aligns frontend/backend contracts, fixes certificate eligibility, and closes the highest-impact UI, accessibility, and operational gaps found in a full-system audit.

### Certificate and enrollment integrity

- Removed degree-certificate issuance from payment. Paying for a degree now unlocks enrollment only.
- Degree certificates are issued only after every lesson in every attached course is complete and the learner has an active degree enrollment.
- Learners who completed the coursework before enrolling are evaluated immediately after a valid degree enrollment is created.
- Revoked certificates no longer block a later legitimate certificate for the same learner and program.
- Added a migration that revokes legacy degree certificates created by the old `order.mockPay` path and repairs stored notification links.
- Certificate notifications now point to real `/dashboard/certificates/:id` routes; order notifications point to `/dashboard/orders/:id`.

### API and data correctness

- Anonymous degree lists now expose published degrees only; administrative status overrides remain restricted to administrators.
- Fixed the course-admin chapter and lesson update/delete route contract.
- Replaced misleading dashboard metrics with paid-order-derived customer counts and clearly named learning activity values.
- Removed hard-coded home-page ratings and positional “most popular” labels. Popular courses now use the real popularity sort and real review data.
- Home-page course, degree, and hackathon requests now render explicit error/retry states instead of disguising API failures as empty content.
- Course filters now include charity courses by default and after “clear all.”
- SAML is no longer exposed as an enabled login option until the complete SSO start/callback flow exists.
- Production mock payment capability is controlled by explicit backend/runtime configuration instead of being enabled merely by a development build.

### Honest unavailable states

- The experimental Go AI provider test, AI content generation, and chat endpoints now return `503 SERVICE_UNAVAILABLE` instead of fixed success responses, fabricated drafts, or echo messages.
- Go URL imports stop at the factual `fetched` state; they no longer claim that a course was imported when no course was created.
- The Go API remains blocked from production routing. NestJS is the only production API.
- Public legal pages no longer promise unsupported payment methods, invoices, account deletion, two-factor authentication, refund timing, infrastructure locations, or data-retention automation.

### UI, UX, and accessibility

- Fixed the home-page React render-phase state update warning from the CMS error banner.
- Removed duplicate mobile bottom spacing and fixed enterprise-page horizontal overflow.
- Fixed the authenticated mobile “My” navigation hydration race.
- Added accessible focus trapping, Escape handling, initial focus, nested-dialog handling, and focus restoration to dialogs and drawers.
- Improved the purchase modal with proper dialog semantics, busy/error announcements, safe close behavior, and focus movement to its success state.
- Restored keyboard access to password visibility controls and exposed their accessible names.
- Added dark-mode, retry, confirmation, pending, and error states to AI settings.
- Removed invalid nested interactive elements and non-functional CMS `#` navigation targets.

### Security and release gates

- Reduced the Nginx API request-body limit so unauthenticated requests cannot consume the previous 5 GB buffering allowance.
- Added a browser health gate that rejects uncaught errors, `console.error`, failed requests, and HTTP error responses on the anonymous home page.
- Isolated high-navigation browser tests from shared local rate-limit buckets and allowed for Vite cold compilation under parallel E2E load.
- Added `check:go` and `check:full` so the documented full gate includes browser E2E, the real dependency flow, and Go verification.
- Fixed GitHub Actions MinIO startup by launching the server with its required `server /data` command before API integration tests.
- Allowed the live browser E2E origin explicitly in the CI API CORS policy.
- Seeded the live browser gate with the complete isolated demo graph while keeping production bootstrap verification in its dedicated integration job.
- Reworked the root README to use English by default with a complete Chinese edition in `README.zh-CN.md`.

### Verification

- NestJS API: **42 suites / 363 tests passed**
- Web unit tests: **30 files / 157 tests passed**
- Playwright: **43 passed / 3 conditional skips**
- Real dependency flow: **9/9 passed**
- Production TypeScript builds: passed
- Go internal packages and handler tests: passed
- Docker Compose production configuration and diff whitespace checks: passed

---

## v1.5.5 (2026-08-08)

> **主线:发布基线收口** — 6 项遗留改动落地 + 通知 `total` 语义修复 + 版本治理漂移清理 + 真实依赖 E2E 上 CI。
>
> v1.5.4 → v1.5.5 是个 2–3 天的收口版本, 不增加新功能, 主要为 v1.6.0「AI 学习闭环」扫清发布基线。

### 通知分页 `total` 语义修复 (P1)

- `apps/api/src/modules/notification/notification.service.ts`
  - 之前 `total` 错误地统计 "未读 + 当前过滤范围", 致使非 `unreadOnly` 筛选下分页 `total` 偏小, 客户端分页器算不出真实页数
  - v1.5.5 修正: `total` = 当前过滤范围(用户 + 软删 + type/unreadOnly)的**总条数**, 始终给分页用
  - `unreadCount` 语义不变, 始终是用户站内总未读(忽略 type/unreadOnly 过滤), 给 bell 角标
- 同步更新 `notification.service.spec.ts`, 加 4 条新断言覆盖新语义
  - `unreadOnly=true` 时 total 的 count 也走 `isRead: false`
  - `type=comment` 时 total 的 count 也带 `type: 'comment'`
  - `type=all` 时 total 是用户全量
  - `unreadCount` 始终不带 type/unreadOnly 过滤

### 讲师体系收尾 (承接 1.4.x)

- `apps/api/prisma/seed.ts`: demo seed 补齐 `admin@opencsg.com` 账号, 配合 `scripts/setup-demo.sh` 演示指南
- `apps/api/src/common/validators/safe-url.decorator.ts`
  - 修 bug: 之前 `protocols` 参数被硬编码 `https?` 忽略
  - 现在 `protocols` 真正生效, 默认 `['http', 'https']`
  - 同步加 `IsHttpUrl({ protocols: [...] })` 重载, 已有 class-validator 体系调用也能用
- `apps/web/src/features/admin/AdminCoursesPage.tsx`: 讲师/导师解绑统一 `ConfirmDialog`, 移除内联 `confirm()`
- `apps/web/src/features/admin/AdminInstructorsPage.tsx`: 专长管理动态 import 改顶部 static import
- `apps/web/src/features/courses/CourseListPage.tsx`
  - 讲师筛选 + 计数优先看 `courseLinks` 挂的讲师, fallback 老字符串字段
  - 修正"等 N 位"计数(原本含主讲, 应不含)
- `apps/web/src/features/instructors/InstructorDetailPage.tsx`: 统计接口失败时显示明确错误提示, 不再静默

### 版本治理漂移清理 (P0)

- 根包 `package.json` `version`: `1.0.0` → `1.5.5`
- `apps/api` / `apps/web` / `packages/shared-types` `version`: `1.5.4` → `1.5.5`
- `apps/web/src/lib/cms.ts` `brand.footer.version_tag` 同步 `1.5.4` → `1.5.5`
- 根 → 子包版本号现在一致, `pnpm -r exec node -p "require('./package.json').version"` 应都返 `1.5.5`

### lint 0 warning

- `apps/api/src/main.ts`: 启动横幅 `console.log` → `console.info`(rule `no-console` 允许)
- `apps/api/src/modules/certificates/seed.ts`: 8 处 `console.log` → `console.info`
- `pnpm check` 现在 0 error 0 warning

### 真实依赖 E2E 上 CI (P0)

- `.github/workflows/ci.yml` 新增 `e2e-real` 任务(占位, 详见 §4)
  - 服务: `mysql:8.0` + `redis:7-alpine` + `minio/minio:latest` (已有的 `api-integration` 只跑 MySQL+Redis, 缺 MinIO)
  - 跑完 `prisma migrate deploy` 后启动 API, curl `/api/v1/health/ready` 等到 status=ok
  - 业务流脚本: `scripts/e2e-real-flow.mjs` 注册 → 登录 → 选课 → 完成课时 → 拿证书 → 触发通知 → 列通知, 任何一步失败 exit 1
  - 与前端 Playwright smoke 互不替代: 浏览器 smoke 验证前端壳层, real E2E 验证后端 + DB + Redis + MinIO 真链路
- 详见 `docs/ROADMAP-1.6.md` §2.2

### 测试 + 构建

- `pnpm lint`: 0 error 0 warning
- API: 39 suites / 353 tests
- Web: 27 files / 150 tests
- 真实依赖 E2E: 业务流全过
- 浏览器 smoke (Playwright): 29 passed / 1 skipped (mobile-only)
- 生产构建: 通过

---

## v1.5.4 (2026-07-27)

> **主线:横向扩展基础 + 测试黑洞扫尾** — Redis throttler store 真接上 + 6 模块测试补完 + pre-existing vite build 修。
>
> v1.5.0 release notes 早就标了 "v1.5.1 重点补测试黑洞", 3 个 release 没动, 本次扫完 6 个核心模块 (P0+P1)。

### Redis throttler store (主线 — 横向扩展)

- 装 `@nest-lab/throttler-storage-redis@1.2.0` + `ioredis@5.11.1`
  - **包名纠正**: npm 上是 `@nest-lab` scope (jmcdo29, 跟 `@nestjs/throttler` 同作者), 不是 `@nestjs`
- `apps/api/src/app.module.ts` ThrottlerModule 改 `forRootAsync` 复用同一 ioredis 连接
  - 多实例部署时 rate limit 共享计数, 投资人"可扩展"故事点
- 新 `apps/api/src/common/redis/` 模块: `@Global()` RedisService
  - `getClient()` / `ping()` / `OnModuleDestroy` 优雅关闭
  - lazyConnect=false 但 maxRetriesPerRequest=3 避免拖死 app

### Health check endpoint (主线 — 运维基础)

- `GET /api/v1/health`: 永远 200 (liveness, k8s livenessProbe)
- `GET /api/v1/health/ready`: redis/mysql/minio 任意 fail → 503
  - minio 走 `/minio/health/live` HTTP HEAD, 跟 docker-compose healthcheck 同源
- 删 `apps/api/src/app.controller.ts` (trivial 9 行 `/health` 跟新 HealthController 撞路由)

### vite build 修复 (pre-existing)

- `apps/web/src/features/misc/ServerErrorPage.tsx:39` 原本 `replace(/[-:T.]/g, '')` 字面量
- Tailwind v3.4.19 defaultExtractor 把字符类 `[-:T.]` 误识别为 Tailwind class, 生成伪 CSS 规则
  ```css
  .\[-:T\.\]{ -: T.; }   /* 不是合法 CSS */
  ```
- lightningcss minify 直接拒, `pnpm build` 失败
- 改用 `String.fromCharCode(45/58/84/46)` 拼字符类, 源码 + 注释里完全不出现 5 字符连续, 绕开 extractor
- 沿革: pre-existing on main (b4182fd 之前), 试过 cssMinify=esbuild (vite 8 走 rolldown 不带 esbuild) + downgrade lightningcss 1.30 (同 bug) 都不行, 真因在 source 不在 minifier

### 测试黑洞 6 模块 (主线)

| 模块 | 旧 spec | 新 spec | 关键覆盖 |
|------|---------|---------|----------|
| auth | 0 | 16 | 三 provider 调度 / refresh token rotation / 用户 lifecycle |
| users | 0 | 14 | CRUD / soft delete (不用物理 delete) / bcrypt hash |
| progress | 0 | 13 | completeLesson 幂等 / 跨设备同步 / 课程 100% 触发 |
| enrollments | 0 | 8 | enrollFreeCourse 6 路径 / 重复 enroll 幂等 / badges 联动 |
| hackathons | 0 | 20 | register 状态机 / createTeam 事务 / teamFull 满员 |
| notification | 0 | 17 | list / markRead / markAllRead / softDelete / 4 类 enum 防御 |

- 合计 **88 新 spec 测试** + **17 健康/Redis 测试** = **105 新测试**
- 全 api: 22 suites / **259 tests** 0 fail (上次 14/154)
- 前端 web: 11 files / 105 tests 0 fail
- tsc 双 0 错
- vite build 0 错

### 沿革 (ROADMAP-1.6.md)

- v1.5.4 范围按 `docs/ROADMAP-1.6.md` §1 挑选 3 项最稳的, 全部跑完
- v1.5.3 已 commit (a93b81e) — 死代码 / 持久化统一 / stale 注释
- v1.5.4 = 上面 Redis + build 修 + 测试黑洞
- ROADMAP-1.6.md 完整规划见 `docs/ROADMAP-1.6.md`

### Sub-agent 发现的源码缺口 (不修, 留 v1.5.5)

- **P0 安全**: `auth.service` 无 `logout(refreshToken)` 方法, controller logout 只 clearCookie, DB 旧 token 仍 7 天有效 (跟 refresh rotation 不一致)
- **P0 防护**: `users.service.delete(id)` 不接 actor, admin 可软删自己
- **P1 业务**: `hackathons.service.register` checked_in 状态撞 Prisma unique
- **P1 race**: `progress.completeLesson` findUnique + upsert 非原子, pointsService `@@unique` 救场但 badgesService.checkAndAward 没幂等
- **P1 UX**: `notification.list.total` 永远是 unread 计数, 跟 unreadCount 含义重叠
- 详见 commit 17acd72 + e2e7763 commit message

---

## v1.5.3 (2026-07-25)

> **主线:工程干净度** — 死代码清理 + 持久化策略统一 + stale 注释清理, 不动新功能。

- 删 2 个 0 调用方 hook (useClientPagination / usePresignedUpload, 94 行)
- 新 `apps/web/src/lib/persistence.ts` 三档策略 (memory / session / local)
- webAssistantStore 改 localStorage → sessionStorage (多账号不污染)
- 6 个新 webAssistantStore 持久化测试
- 4 处 stale 注释清理 (router / HomePage / DashboardPage / ProfilePage)
- 3 个子包 version 1.5.0 → 1.5.3

---

## v1.5.0 (2026-07-23)

> **主线:CMS 化重构** — 投资人/客户外部看到的页面,所有文案 / 枚举 / 列表 / 业务规则全部后台可配置,零硬编码。
>
> 配套:auth hard reload 修 + hackathon 极简化 + 前后台整体优化 + 前端全量去 mock。

### CMS 统一后台(主线)

**后端** — `apps/api/src/modules/cms/`,新增 5 个 controller + service:
- `cms-config` — `app_settings` / `site_settings` / `date_format_templates` 通用 K-V
- `cms-content` — `page_settings` / `i18n_messages` 文案 CRUD
- `cms-enum` — `enum_translations` 多语言 enum label
- `cms-admin` — `industries` / `testimonials` / `enterprise_methods` / `quick_prompts` / `course_categories` / `popular_searches` / `hot_keywords` / `auth_providers` / `top_nav` / `footer_columns` 10 个 list resource 通用 CRUD
- `cms-i18n` — 通用 i18n 消息查改

**Schema** — `prisma/schema.prisma` 新增 16 张表:
- 配置类:`AppSetting` / `SiteSetting` / `PageSetting` / `DateFormatTemplate` / `EnumTranslation` / `I18nMessage`
- 列表类:`Industry` / `Testimonial` / `EnterpriseMethod` / `QuickPrompt` / `CourseCategory` / `PopularSearch` / `HotKeyword` / `AuthProvider` / `TopNavItem` / `FooterColumn`

**前端 4 hook** — `apps/web/src/hooks/`:
- `useEnum(type, value)` — 枚举多语言 label + 颜色 + icon
- `useSetting(key, fallback)` — 单条 K-V
- `useSiteSetting(key, fallback)` — 站点级 K-V(同 useSetting,语义分组)
- `usePageSetting(page, key, fallback)` — 页面文案(中英)

**AdminSettingsPage 13 tab** — `apps/web/src/features/admin/AdminSettingsPage.tsx` (1436 行):
1. 全局设置 (site + app K-V)
2. 页面文案 (page_settings)
3. 枚举 (enum_translations)
4-13. 10 个 list resource 的通用 `ListCrudTab`:`industries` / `testimonials` / `enterprise_methods` / `quick_prompts` / `course_categories` / `popular_searches` + `hot_keywords` / `auth_providers` / `top_nav` + `footer_columns` / `i18n` / `date_formats`
- 通用组件 `ListCrudTab` 接 `useApiMutation` 持久化(POST / PATCH / DELETE)
- 删除走 `ConfirmDialog` 二次确认
- 13 tab 横向 / 移动折叠(`shortLabel` 缩写)

**接入范围** — 30+ 处硬编码清零(Frank 硬编码零容忍偏好落地):
- hero 文案 / 8 行业宫格 / AI 教学 prompt / 学员故事 / enum 中文 label / Footer 链接 / 顶部 nav / 通用 i18n message / 课程分类 / 热门搜索 / 热门关键词 / auth provider 文案 / 日期格式模板
- 之前 `const X = ['a', 'b', 'c']` + JSX render 的 inline array 全部改 hook 拉数据 + fallback 默认值

### Auth:hard reload 401 修(三层根因,P0)

之前登录后 hard reload 立即 401 跳登录页。三层任意一层不修都破:

1. **Vite proxy 缺失** — frontend 5500 / backend 8080 不同 origin,`sameSite=lax` cookie 跨站 fetch 浏览器不送。`vite.config.ts` 加 `proxy: { '/api': { target, changeOrigin: true } }`,浏览器视为同源
2. **accessToken 内存丢失** — 之前只在 module 内存,hard reload 即丢。持久化到 `sessionStorage`(跨 reload 留存 / close tab 自动清 / tab 隔离,优于 localStorage),`setAccessToken` 双写 (memory + sessionStorage),模块加载时从 sessionStorage hydrate
3. **5/sec 全局 throttler + 重复 refresh** — `AuthProvider` boot 调 `refresh + listProviders`,`listMyIdentities` 内部又 refresh 一次,5/sec 全局限流被快速打爆 → hard reload 429
   - `listMyIdentities` 改接受 user 参数(调用方从已拿到的 session 传),不再内部 refresh
   - `/auth/refresh` 加 `@Throttle({ short: { limit: 30, ttl: 1000 }, medium: { limit: 300, ttl: 60000 } })` override
4. **附带 logout bug** — `Layout.handleLogout` 只调 `clearAuth`(清内存),没调 `signOut`(POST /auth/logout)。httpOnly cookie 留着 → 下次刷新 AuthProvider 探活又自动登录回来 → 改 `handleLogout = await signOut() + navigate('/')`

### Auth:LoginPage Rules of Hooks 修(P0)

- `LoginPage.tsx` 11 处 `useI18n()` inline 写在条件分支里,违反 React Rules of Hooks
- 整个 auth 页(登录 / 注册 / 找回密码)直接白屏崩溃
- 重构:全部 `useI18n()` 提到组件顶层 + `useMemo` 缓存,5 段 `if/else` 文案分支保留但 hook 调用顺序固定

### Hackathon 极简化(投资人反馈)

之前 hackathon 详情页 13+ 区块堆砌,信息密度太高,投资人扫一眼抓不到重点。极简化:
- 5 页结构:Hero(可收起) → 基础信息 → 规则要点 → 奖项 → 1 个外链 CTA
- 移除非核心:主办方长描述 / 赞助商墙 / 评委列表 / 详细时间线 / 多 CTA 按钮组
- 详情页 1 个主 CTA 外链到外部 hackathon 平台(Devpost / 自建),不再内部注册流程
- `DegreeDetailPage` 的 degree list 改居中,匹配 hero 收起的视觉

### 前端全量去 mock(P0 准备)

`fix(frontend): 接入真后端 API, 全量清理硬编码假数据`:
- 之前前端 `mocks/` 目录的 `mockData.ts` 兜底逻辑全删(用户故事要求真 API fallback 才用 mock,实际后端兜底更稳定)
- 5 个页面:`HomePage` / `CourseListPage` / `HackathonDetailPage` / `DegreeListPage` / `ProfilePage` 改真后端
- 失败兜底:真 API 报错时显示 `<ErrorState />`(brutalist 黑底白字)而非 silent fallback mock

### 前后台整体优化(P0 4 + P1 6 + P2 部分)

**P0**:
- 投资人路演页性能:hero 图 lazy load + LCP < 2.5s
- 搜索空态文案统一(5 个搜索入口的 empty state)
- 404 页面 brutalist 化(之前是默认 react-router 空白)
- 后台 403 / 404 错误页(之前跳前台 404)

**P1**:
- 课程详情 SEO meta(动态 title / description / og:image)
- 列表页 URL 同步筛选(刷新保持)
- 黑客松详情 SEO
- 学员故事页 lazy load + 分页
- 证书下载按钮 mobile 适配
- 订单历史时间筛选

**P2 部分**:
- 暗黑模式系统偏好跟随(`prefers-color-scheme`)
- 首页 hero 视频背景 mobile 改静态图

### 测试

- `cms` 模块 0 spec(本次 release 已知缺,后续补)— **release 必跑全量 test/build 验证**
- 维持既有 16 测试文件(10 jest spec + 6 vitest)
- `learning-events` 7 个 jest test(v1.4.1)
- `auth` 0 spec(本次已知缺)
- `notification` 0 spec
- 前端 tsc 0 错 / 后端 tsc 0 错 / vite build 0 错(释前再验)

### 已知坑 / 后续

- **CMS 0 spec** — 5 controller + service 全无单测,需要补 happy path + 权限 + 边界 case。下版本 v1.5.1 重点
- **Auth 0 spec** — hard reload 401 修的回归 case 没沉淀,容易复发
- **Hackathon 极简化后没有编辑入口** — 投资人要调整 CTA 文案目前要改 CMS 或前端 default
- **16 张新表的 prisma migration** — 单文件 200+ 行,review 时注意字段顺序
- **Sub-agent 42212 配额** — v1.4.1 admin 暗色化触发第 3 次 42212,Frank 需关注 token plan 余额

---

## v1.4.1 (2026-07-21)

### 主题 store 重构(已是 v1.3.4 完成的延续)
- `apps/web/src/stores/themeStore.ts` 单一 zustand store,`Layout / DashboardLayout / AdminDashboardPage` 全部订阅,跨组件 state 一致
- `initThemeFromStorage()` 读 localStorage + prefers-color-scheme,SSR-safe
- ⚠️ mobile audit 报告"3 份独立 useState"是误判,代码 v1.3.4 已统一

### admin 30+ bg-white 暗色化(P0 修复)
- 5 个 admin 子页 hex token 化 brutalist 风格:
  - `AdminUsersPage` — 5 处
  - `AdminHackathonsPage` — 8 处
  - `AdminBadgesPage` — 21 处
  - `AdminEnterprisePage` — 26 处(sub-agent 跑通)
  - `AdminCoursesPage` — 117 处(最大,手工批量改)
- 映射规则:
  - `bg-white` → `bg-white dark:bg-neutral-100`
  - `border-[#171717]` → `border-[#171717] dark:border-neutral-50`
  - `text-[#171717]` → `text-[#171717] dark:text-neutral-50`
  - `bg-[#EEEDE9]` → `bg-[#EEEDE9] dark:bg-neutral-800`
  - `bg-[#F5F4F0]` → `bg-[#F5F4F0] dark:bg-neutral-800`
  - `text-[#666666]` → `text-[#666666] dark:text-neutral-400`
  - `text-[#999999]` → `text-[#999999] dark:text-neutral-500`
- 改后 admin 暗色下不再白底撕裂,brutalist 风格保留
- ⚠️ replace_all 必须**先改 hover variant 再改 plain**,否则 plain `bg-[#X]` 会吞掉 `hover:bg-[#X]`

### AdminCourses 三栏 < lg 改 toggle(P0 修复)
- 之前 `grid-cols-1 lg:grid-cols-[320px_1fr]` 在 < lg 章节树完全消失
- 改成:`< lg` 章节树默认 hidden,顶部加 44px "章节(N)" 按钮,toggle 展开/收起
- 章节点击后 mobile 自动收起
- `desktop (≥ lg)` 行为不变
- `LessonDetail` 不再孤立,章节导航可在 mobile 完成

### LearningEvent 后端接真(P0 修复)
- 新模块 `apps/api/src/modules/learning-events/`:
  - `POST /api/v1/learning-events` — 单条上报(immediate 事件如 complete / note)
  - `POST /api/v1/learning-events/batch` — 批量上报(每 30s flush)
  - `GET /api/v1/learning-events/me` — 我的最近事件
  - `GET /api/v1/learning-events/lesson/:id` — 课时级事件(admin / instructor)
- DTO 7 类 eventType: `play | pause | seek | complete | replay | skip | note`
- 安全:
  - `positionSec` 上限 24h,`durationMs` 上限 10min,防恶意值
  - 批量 `ArrayMaxSize(50)`,防单请求过大
  - 批量 throttle 放宽(10/s, 120/min)避免 30s flush 撞全局限流
  - `listMine/listByLesson` limit 上限 200,防 runaway
- 前端 `apps/web/src/lib/learningEventsApi.ts`:
  - `createOne` 走 axios(complete / note 用)
  - `createBatch` 走 `navigator.sendBeacon` 优先 + `fetch + keepalive` 退路
  - `createEventBuffer(30_000)` 缓冲器:`push()` / `flush()` / `start()` / `stop()`,绑定 `pagehide` / `beforeunload` / `visibilitychange` 自动 flush
- `DashboardPage.tsx` 替换 console.log:
  - 每 5s 入队一条 play 事件(原 `next % 5 === 0` 触发)
  - 30s 自动 flush 到后端
  - 标记完成时立刻发 complete 事件
- 跨设备学习进度同步(之前 console.log 只在内存)

### 测试
- 7 个 learning-events jest test(单条 / 批量 / 列表 / 安全 cap)
- 全套 141 测试 0 fail (106 jest + 35 vitest)
- 前端 tsc 0 错 / 后端 tsc 0 错 / vite build 0 错

### Sub-agent 踩坑
- bg_9196b7e5 (AdminEnterprisePage) 跑通,15 处 token 改 + tsc/build 全过
- bg_72978366 (AdminHackathonsPage) / bg_76e46b78 (AdminBadgesPage) / bg_8ab41707 (AdminCoursesPage) **3 个 42212 配额失败**,owner 手工接手完成

---

## v1.4.0 (2026-07-21)

### AI 前后台
- `AiGeneratePanel` 完整 mobile 适配:容器 `p-4 sm:p-5 md:p-6` / X 按钮 44px / input + textarea `text-base` 16px (iOS Safari) / DraftRow 改 `flex-col sm:flex-row` / 封面图 mobile `w-full sm:w-32` / 所有按钮 `min-h-[44px]`
- AI service 加 `courseType` + `externalUrl` 字段:zod `CourseDraftSchema` 扩字段 / `buildCoursePrompt` 教 AI 识别"外部课" / `inferCourseType` + `inferExternalUrl` / charity 默认 `price=0` / external 课程 `price=99`
- Gemini `callGemini` 加 `AbortController` 30s timeout,`finally clearTimeout`
- `AiGeneratePanel` 错误脱敏:`extractFriendlyError` 把 5xx/401/403/429/network/timeout 归类成 5 种用户友好消息,避免 stack 摘要透出
- `AiGeneratePanel` 应用按钮加 `applied` disabled 锁,完成后显示 "✓ 已应用" 反馈

### 适配收口
- `CommandPalette` mobile 100dvh 加 `pt-[env(safe-area-inset-top)]` + `pb-[env(safe-area-inset-bottom)]` / input 加 `inputMode=search` / `autoCorrect=off` / `autoCapitalize=off` / `enterKeyHint=search`
- `AdminDashboardPage` 主题按钮 `aria-label` 跟 Layout 统一(切换为亮色 / 切换为暗色)+ `title` 兜底

### Audit 报告
- 新增 `review/archive/audit-ai-features-result.md`(4 段,前后台 AI 整体 audit,3 P0 + 3 P1 + 5 P2)
- `review/archive/audit-docs-vs-reality-result.md` 追加 v1.4.0 复查段 — 5 个 P0 全部 audit 误判(代码/文档已对齐,见复查 1-5):5s/1s 上报 / 退款 4 规则 / 评分 0-100 / 通知 4 tab+30s / 4 角色 ⚠️ 标注

### 测试
- 15 个 AI jest test(原 10 + 新加 5:charity `price=0` / 高级 level 覆盖 / external 99 / 外部 URL 抽取 / 高级 vs 高阶关键词都识别)
- 3 个 aiApi vitest(原 2 + 新加 1:external 课程 draft 走通)
- 全套 134 测试 0 fail (99 jest + 35 vitest) / tsc 双 0 错 / build 0 错

---

## v1.3.4 (2026-07-15)

### 全项目去 brand-* 残留
- 155 处 brand-* 硬编清理(青绿 #1D8C80)
- 16 处 mobile 触摸目标 44px+
- 1 处 iOS Safari 16px 字号(Layout 顶部 textarea)
- brutalist 黑白调色板统一(4 色 + 1 渐变)

---

## v1.3.3 (2026-07-14)

### 公开页去 SecondPlanet 品牌色
- HomePage 39 处 / CourseListPage 15 处 / DegreeDetailPage 1 处
- 全 brutalist 黑白

---

## v1.3.2 (2026-07-13)

### admin 残留青绿清理
- AdminCoursesPage 22 处 / AdminLayout 1 处
- 全部 brutalist 黑白

---

## v1.3.1 (2026-07-13)

### admin brutalist 一致性
- 4 个 admin 页(AdminDashboard / AdminUsers / AdminCourses / AdminLayout)全 brutalist 化
- BrutalField / BrutalSelect / BrutalTextarea / BrutalButton / BrutalIconButton 5 个 helper

---

## v1.3.0 (2026-07-12)

### 资源管理接真后端
- `ResourcesController`(2 controllers, 4 endpoints: GET/POST /lessons/:id/resources + PATCH/DELETE /resources/:id)
- chapters.controller.list includes resources
- 15 jest tests
- `LessonDetail` resources section
- `AdminCoursesPage` 5→4 tab(Resources tab P2 移除)

---

## v1.2.1 (2026-07-12)

### ReviewsModule 注册漏修 + reviews.helpful 列漂移
- `app.module.ts` 注册缺失的 `ReviewsModule`(v1.1.0 漏注册)
- `ALTER TABLE reviews ADD COLUMN helpful` 漂移修复

---

## v1.2.0 (2026-07-11)

### 公开页 + search 全量去 mock
- HomePage 4 sections 改真后端
- searchApi 改真后端
- DegreeDetailPage 完整重写
- degreeMockData.ts 删除

---

## v1.1.0 (2026-07-10)

### 全量去 mock(后端 + 前端 + 测试 + 文档)
- 后端 `/admin/stats`, `/audit-logs`, chapters/lessons CRUD, badge DSL 嵌套, review adminRemove
- 前端 `AdminDashboardPage` / `AdminCoursesPage` 5-tab 接线 / `AdminBadgesPage` RuleBuilder / `AdminAuditLogsPage` / `AdminReviewsPage`
- 31 files, 34 jest tests

---

## v1.0.0 (2026-07-08)

### 首次正式发布
- 认证 + 课程 + 学位 + 黑客松 + 订单
- 完整 monorepo 架构(NestJS + Prisma + MySQL + Redis + MinIO / React 19 + Vite + Tailwind)
- 文档:USER_MANUAL + ADMIN_MANUAL + GLOSSARY
