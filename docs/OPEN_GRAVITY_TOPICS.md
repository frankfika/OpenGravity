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

以 `/api/v1/site/topics/:key` 为前缀。请求字段见 `packages/shared-types/src/topics.ts`。

| 操作 | 权限与行为 |
| --- | --- |
| GET /works | 只读当前可播放的发布版本，含署名与改编来源 |
| GET /works/mine | 登录后读取自己的最新回执，包括退回原因 |
| POST /works | 登录作者明确确认公开内容。新作使用新 UUID 和基线 0，修订沿用作品 ID、改编来源和最新版本号 |
| GET /works/review | 仅管理员，返回最新待审或校验失败版本 |
| POST /works/:id/review | 仅管理员审核他人作品，指定精确版本。退回需要说明原因 |
| GET /works/help | 仅本人可读的帮助反馈，按作品 ID 和版本区分 |
| POST /works/:id/help | 对当前发布版本标记或取消帮助反馈，不影响审核、采纳或问题状态 |

一次投稿使用一个请求 ID。网络中断后重试原文和原编号。更改内容需生成新编号。重复编号换内容或基线过期会返回 409，应先保留本地内容，再与本人最新版本核对。草稿保留在当前页面，刷新或退出前请自行保存。独立分享不需要问题编号。关联问题时从当前话题最近 50 条公开记录中选择，已结束讨论同样可选。不同作者可同时投稿，独立审核。

只有发布过且明确允许改编的同话题作品可以作为来源。投稿引用来源的精确版本及署名。管理员从话题页进入审核台，退回或新版本校验失败时旧发布版本仍可见。发布、版本指针更新和站内通知在同一事务完成。相同审核重放时返回原结果。审核记录和通知不更改 Scion 的问题状态。

## 私人讲解和知识更新草稿

默认禁用。仅在运营方已获模型调用与预算授权、核实 AI 网关配置后设置 `TOPIC_AI_PREVIEW_ENABLED=true`。登录用户可 POST 到 `/api/v1/chat/topics/:key/preview`，管理员可 POST 到 `/api/v1/chat/topics/:key/knowledge-draft`。请求仅含 `workId`、`version`。服务端仅向已配置模型提供公开作品标题与正文，并校验返回引文是否来自指定场景。来源失效、预算关闭、响应无有效引文时不返回草稿。结果供本人审阅，接口不读取私人会话，不写入公开仓库或标准知识库。

## 本地回归

在仓库根目录按锁文件安装依赖并构建共享类型。运行 `pnpm --dir apps/api exec jest --runInBand src/modules/site/topic src/modules/chat/topic-preview` 和 `pnpm --dir apps/web exec vitest run src/features/topics`。MySQL 用例仅在设置 `TOPIC_TEST_DATABASE_URL` 后启用，目标必须为本机 127.0.0.1 的独立 topic_test 数据库，已应用上述迁移。合成用户和作品在测试结束时清理。

`apps/web/e2e/topics.spec.ts` 使用 Playwright 模拟浏览器 API。服务端集成用例使用真实 MySQL、模拟 Scion 身份与问题列表，HTTP 用例替换登录凭据验证，保留角色守卫。AI 用例使用内存传输。上述结果不能证明真实 Scion 发帖、跨客户端同步或付费 Provider 已经可用。
