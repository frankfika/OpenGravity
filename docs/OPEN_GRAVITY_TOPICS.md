# OpenGravity 话题实验

官网跟踪 #21，Studio 跟踪 OnmiPuppy #23。课件与问题放在单独的知识仓库。禁止把研发仓库及其服务身份当成话题配置。

## 初始接口

- 官网入口为 `/labs/topics` 和 `/labs/topics/:key`。仅配置的公开话题可用，不改常规导航。登录后回跳到当前话题。
- `GET /api/v1/site/topics` 返回操作员明确配置为公开的目录。每个话题有不可复用的 key、名称、唯一 Scion 路径和 allowQuestions。路径变更先停写，核对仓库身份后更新映射。禁止将已有 key 改绑另一仓库。
- `GET /api/v1/site/topics/:key/questions` 读取专门用于社区提问的公开知识仓库最近 50 条 Issue（含已关闭），仅返回题目、状态、原号和话题键。搜索限定于这批结果。Issue 关闭不表示内容已发布或用户已理解。
- `POST /api/v1/site/topics/:key/questions` 需要用户登录、话题单独开写，严格接受 `{title, confirmPublic: true, requestId}`。只把确认后的单行题目与固定代理说明发往 Scion。公开身份是专用服务账号。禁止传入本地路径、聊天、密钥和任意仓库地址。客户端对同一次确认重试沿用 UUID。服务端使用用户、仓库和请求键生成幂等键，超时不推断成败。跨刷新或超过上游幂等窗口时先查列表。
- 客户端入口和服务凭据分离。Puppy 使用个人平台身份，只传选中的公开字段。草稿离线可编辑，不持有执行租约。客户端不能自己选择服务端执行的命令。

## 本地配置与隔离验证

默认目录为空。API 进程通过配置读取 SCION_TOPICS_JSON，示例如下。部署前先以 scn repo info 核对完整路径和 created_at_ms，示例值不连接真实项目。

```json
[{"key":"scion","name":"Scion","repository":"user/example/scion-knowledge","createdAtMs":1700000000000,"allowQuestions":false,"allowWorks":false}]
```

另设 SCION_TOPICS_BIN 为 scn 的绝对路径，SCION_TOPICS_HOME 为专用隔离账号已初始化的绝对目录。仅使用 Scion 官方站点和专用账号。限制其写权限为批准的知识仓库，不复用开发者凭据，不把 API 进程环境传给 CLI。首轮部署只读，核对权限和重试后再开写。目录只放公开信息。服务端读写前核验仓库名称、创建时间和公开性，无法核实时拒绝操作。创建时间只是路径复用保护，迁移时须人工核对。CLI 需要独立安装，不随应用镜像分发。

首期以模拟 CLI 的 Jest、Vitest 及浏览器测试验证。真实联调需另用隔离知识仓库，覆盖并发、撤权、同号、超时重放和身份审计。不要在研发仓库创建演示问题。

## 作品与版本

`allowWorks` 与 `allowQuestions` 独立，缺省都关闭。启用作品前，先在隔离库验证迁移 `20261215090000_topic_works`。迁移只新增四张表，不回填存量数据。停用时关闭对应开关，保留历史表和索引。第一篇作品提交时记录话题与仓库的绑定。绑定变化后停止提供该话题的作品，运营人员核对身份后才能恢复。

当前官网把作品及审核数据存入 MySQL，Scion 提供仓库身份和问题原号。作品的发布形式是可翻页的纯文本场景。官网不执行作者代码，不生成视频，不向 Scion 推送作品文件，也不自动采纳到知识库。外部客户端应通过同一套 API 访问版本和回执。

下表为网页接口，前缀为 `/api/v1/site/topics/:key`。设备另走 `/api/v1/studio/topics/:key/works` 下的投稿、本人作品和精确回执三条路由。设备能力只取自注入的适配器，不影响网页 JWT 鉴权与投稿。[作品类型](../packages/shared-types/src/topics.ts) · [设备接口](./STUDIO_DEVICE_AUTH.md)

| 操作 | 权限与行为 |
| --- | --- |
| GET /works | 只读当前可播放的发布版本，含署名与改编来源 |
| GET /works/mine | 登录后读取自己的最新作品视图，包括退回原因 |
| GET /works/receipts/:requestId | 网页作者持 JWT 查本人在该话题的精确历史版本。200 返回不可变回执，即使作品已修订或重新审核；有效话题内他人、错话题或未知编号均为 404。[回执字段](./STUDIO_DEVICE_AUTH.md#精确回执与中断恢复) |
| POST /works | 登录作者明确确认公开内容。新作使用新 UUID 和基线 0，修订沿用作品 ID、改编来源和最新版本号 |
| GET /works/review | 仅管理员，返回最新待审或校验失败版本 |
| POST /works/:id/review | 仅管理员审核他人作品，指定精确版本。退回需要说明原因 |
| GET /works/help | 仅本人可读的帮助反馈，按作品 ID 和版本区分 |
| POST /works/:id/help | 对当前发布版本标记或取消帮助反馈，不影响审核、采纳或问题状态 |

一次投稿使用一个请求 ID。网络中断后先用原编号查精确回执。404 表示送达仍待核对；用户重新确认发送原稿时沿用原文和原编号。更改内容需生成新编号。重复编号换内容或基线过期会返回 409，应先保留本地内容，再与本人最新版本核对。草稿保留在当前页面，刷新或退出前请自行保存。独立分享不需要问题编号。关联问题时从当前话题最近 50 条公开记录中选择，已结束讨论同样可选。不同作者可同时投稿，独立审核。

只有发布过且明确允许改编的同话题作品可以作为来源。投稿引用来源的精确版本及署名。管理员从话题页进入审核台，退回或新版本校验失败时旧发布版本仍可见。发布、版本指针更新和站内通知在同一事务完成。相同审核重放时返回原结果。审核记录和通知不更改 Scion 的问题状态。

### 按话题暂停和恢复投稿

以下为 `SCION_TOPICS_JSON` 中一个已开放作品的话题条目示例。暂停时仅修改目标条目的 `workSubmissionsPaused`，保留原绑定和其他话题配置。

```json
{"key":"studio","name":"Studio","repository":"user/example/studio-knowledge","createdAtMs":1700000000000,"allowQuestions":false,"allowWorks":true,"workSubmissionsPaused":true}
```

配置生效后，新建和修订返回 403（`WORK_SUBMISSIONS_PAUSED`）。已受理的同编号同载荷仍返回原版本，同编号异文仍返回 409。公开作品、我的投稿、精确回执和审核继续可用。恢复时将该字段改为 `false` 或移除（默认 `false`），配置生效后用新请求号验证可投稿。其他话题按各自配置处理。

### M5 · 管理员下架指定发布版本（T29）

T28 迁移 `20261220020000_topic_work_takedown` 为历史版本增加可空的 `takenDownAt`。管理员下架入口和接口已实现。接口为 `POST /api/v1/site/topics/:key/works/:id/takedown`，仅 admin 可提交 `{version, reason}`，成功返回 HTTP 204 空响应。

管理员进入话题页审核台，展开「已发布作品下架」，按标题、署名和版本点击「选择」。填写去除首尾空白后 1–500 字的原因，再点击「确认下架 v…」。取消不会发送请求。成功后核对该版本已从公开列表移除；403 表示权限不足，404 或 409 时刷新列表并重新选择。[WorkTakedown.tsx](../apps/web/src/features/topics/WorkTakedown.tsx)

验收时，只标记指定的已发布版本，并在同一事务追加下架审计（操作者、作品、版本、原因）。保留原审核记录和作者不可变回执。若命中当前发布指针则清空，不回退旧版；若命中历史发布版本则保留当前指针。其他版本不受影响。公开读取、帮助反馈、私人预览、知识草稿及新改编均须拒绝已下架原版；已发布的改编可继续展示，但须隐藏指向下架版本的引用和原作者署名，保留改编作者本人的署名。

生产前须经真实网关检查成功与拒绝响应的缓存头，并验证 CDN 和浏览器缓存。先访问原版及改编，再下架并重访，确认取不到下架原版，改编页也不再展示其来源。设备能力、设备管理与精确回执的成功响应带 `Cache-Control: no-store`，私人预览和知识草稿带 `private, no-store`。这些源站响应头只约束对应响应的存储，无法清除既有缓存或已下载的副本。回退须保留下架标记与审计；旧代码若不能执行下架和停稿限制，须先阻断受影响的读写入口，再切换。

## M1 · 在网页送审 Studio 讲解

生产继续使用 M1 文件交接。设备 HTTPS 直投、丢响应后重启并查回执已在隔离环境通过，上游 Scion 话题使用夹具。本地复验结果与真实作者试点的待采项见[试点复盘](./STUDIO_PILOT_REVIEW.md)，开关、回退与网关缓存检查见[上线核验手册](../deploy/STUDIO_GO_LIVE.md)。

在 Studio 打开一份可见的交付稿，选择「导出讲解」。也可从项目的「投稿 → 本机草稿 → 复核分享范围」进入。编辑副本，删除不准备公开的内容，按需拆页，核对标题与逐页正文后保存 JSON 明文文件。取消导出不会创建文件，编辑副本不会改写本机旧稿。

登录 OpenGravity，进入已开放作品的话题，选择「投稿新作品 → 导入讲解」。先在浏览器中逐页核对。已有草稿时可展开对照，取消或解析失败保留原稿。导入只创建原创新稿，需重新填写署名、选择问题并核对改编许可，默认不允许改编。点击「预览投稿内容」后勾选公开确认再提交。只有管理员审核通过后公众才可阅读。退回时从「我的投稿」继续修改原版本，避免重复导入。网页修改不会写回 Studio。需要保留完整原创讲解时可下载副本，署名、关联问题和许可不会随文件保存。

### T01–T02 · 试点与格式

- 本地基线为 OpenGravity v1.15.0 之后的 `00965bd` 和 Studio `c1f622b6c1fa`。讲解交接独立于 Studio 原有提问的站点与身份。文件中没有目标地址。
- 测试只使用合成话题 `studio`、仓库替身 `user/example/studio-knowledge`、问题 #41 和三页原创示例 `packages/shared-types/fixtures/explainer-v1.json`。作者、非作者管理员和读者使用三个不同的合成身份。正式试点负责人、审核人、真实知识仓库及样本授权待项目方指定，不能把测试身份或映射用于上线。
- 文件为 UTF-8 JSON，最多 256 KiB。顶层只接受 `format`（固定为 `og-explainer/1`）、`title`（1–120）和 `scenes`（1–20 页）。每页只接受 `heading`（1–100）与 `text`（1–2000）。字符串按去除首尾空白后的 UTF-16 码元计数，超长请拆页。见[解析逻辑](../packages/shared-types/src/explainer.ts)和拒绝样本 `packages/shared-types/fixtures/explainer-invalid.json`，后者每项都是待解析的原始 JSON 字符串，用于保留重复键。
- 不接受身份、令牌、附件、路径、来源、请求号或授权等额外字段。标题和正文作为纯文本显示，作者需自行核对文字中的隐私信息。修订、改编及在线请求仍走原有作品协议。

### T03–T06 · 本地验证

Studio 在 `contracts/studio/assets/today.js` 实现导出，桌面聊天视图仅将当前可见交付稿正文传入。网页复用 WorkComposer、分场景阅读器和审核台。无需新增迁移、模型或外部服务。

在独立的本地测试环境按下方「本地回归」准备依赖。运行以下命令可跳过全站真实登录预热，仅测试模拟 API 的话题流程。若设置 `OG_STUDIO_ROOT` 为配套 Studio 检出目录，M1 用例会在浏览器中加载该目录的前端资源并使用实际下载的文件，未设置时使用三页示例。

```sh
OG_TOPICS_OFFLINE=1 pnpm --dir apps/web exec playwright test e2e/topics.spec.ts --workers=3
```

隔离联调时只启用测试话题的 `allowWorks`，关闭 `allowQuestions` 与 AI 预览。测试库先应用 `20261215090000_topic_works`，确认作者可送审、匿名看不到新稿、其他管理员可退回、作者基于 v1 修订、v2 发布后另一读者可反馈。关闭 `allowWorks` 会同时停用作品读取和投稿，不能当作只停新稿的开关。回退时保留表和话题绑定，恢复前端后仍须由服务端执行停稿及下架限制。

M1 网页验收时，隔离 MySQL 8.4.13 已应用 39 项迁移。当时使用临时 NestJS 测试应用运行浏览器送审流程，话题控制器、角色守卫、作品服务与数据库为真实实现，登录凭据、Scion 和 Studio 本机草稿读取使用替身。数据库核对 v1 已退回、v2 已发布、读者反馈一条。未验证实际站点、真实知识仓库、签名安装包或系统保存面板。后续含合成旧用户、作品和反馈的 39 → 41 项升级记录见[试点复盘](./STUDIO_PILOT_REVIEW.md#本地验收记录)。

## 私人讲解和知识更新草稿

默认禁用。仅在运营方已获模型调用与预算授权、核实 AI 网关配置后设置 `TOPIC_AI_PREVIEW_ENABLED=true`。登录用户可 POST 到 `/api/v1/chat/topics/:key/preview`，管理员可 POST 到 `/api/v1/chat/topics/:key/knowledge-draft`。请求仅含 `workId`、`version`。服务端仅向已配置模型提供公开作品标题与正文，并校验返回引文是否来自指定场景。来源失效、预算关闭、响应无有效引文时不返回草稿。结果供本人审阅，接口不读取私人会话，不写入公开仓库或标准知识库。

## 本地回归

在仓库根目录按锁文件安装依赖并构建共享类型。运行 `pnpm --dir apps/api exec jest --runInBand src/modules/site/topic src/modules/chat/topic-preview` 和 `pnpm --dir apps/web exec vitest run src/features/topics`。MySQL 用例仅在设置 `TOPIC_TEST_DATABASE_URL` 后启用，目标必须为本机 127.0.0.1 的独立 topic_test 数据库，已应用与当前 Prisma 模型匹配的迁移。合成用户和作品在测试结束时清理。

`apps/web/e2e/topics.spec.ts` 使用 Playwright 模拟浏览器 API。服务端集成用例使用真实 MySQL、模拟 Scion 身份与问题列表，HTTP 用例替换登录凭据验证，保留角色守卫。AI 用例使用内存传输。上述结果不能证明真实 Scion 发帖、跨客户端同步或付费 Provider 已经可用。

在依赖已就绪的完整隔离副本中，可从仓库根目录运行以下 Jest 用例。设备用例使用临时回环 HTTP 服务和 Prisma 替身，回执使用仓库与版本数据替身，预览使用内存模型传输。

```sh
pnpm --dir apps/api exec jest --runInBand --runTestsByPath src/modules/auth/studio-devices.spec.ts src/modules/site/topic-works.spec.ts src/modules/chat/topic-preview.spec.ts
```

M5 的[离线评测脚本](../scripts/ai-course/evaluate-topic-evidence.mjs)按同一组原文分别统计「仅题目」和「带证据提纲」的逐字引文命中、错引和待补项。费用与耗时取自输入；合成样本不能用于估算试点人均费用。

### 2026-12-15 隔离验收记录

使用本机独立 MySQL 8、Redis 和 NestJS API，通过 HTTP 分别登录两位作者和一位管理员。用本地命令行替身提供专用知识仓库及一条已关闭的问题，两位作者并发投稿成功。重复提交只产生一份待审记录，普通作者审核返回 403。管理员发布第一份、退回第二份后，第二位作者可看到退回原因并提交新版。审核旧版返回 409，发布新版后两份作品均可读，公开列表没有作者账号 ID。另一位作者无法读取本人的帮助反馈。无关联问题的独立投稿也通过。

本轮没有向外部仓库发帖。公开问题的创建回执来自替身，未使用真实服务账号或付费模型。上线前仍需在获准的独立知识仓库核对写入和跨客户端同步。
