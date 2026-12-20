# Studio 设备会话与投稿回执（M3 · T13）

**生产使用 M1 文件交接。** Studio 导出用户复核过的 `og-explainer/1`，用户在系统浏览器登录 OpenGravity，导入、预览、确认公开范围后送审。文件只携带标题和场景。网页作者可查历史回执，也可在「账号与安全 → Studio 设备」列出本人的有效会话，选中目标后点击「撤销授权 → 确认撤销」。网页调用下表的真实管理接口。生产未接身份源，也没有配置开关可启用设备登录、回执或直投。隔离联调使用本地 HTTPS 授权服务器（AS）。[M1 操作说明](./OPEN_GRAVITY_TOPICS.md)

## 当前设备接口

| 方法与路径 | 当前行为 |
| --- | --- |
| `GET /api/v1/studio/capabilities` | 未注入适配器时公开返回 `protocolVersion: 1`、`deviceLoginEnabled: false`、`exactReceiptsEnabled: false`、`newSubmissionsEnabled: false`。三项仅描述设备能力。 |
| `GET /api/v1/studio/me` | StudioMeGuard 先检查凭据。缺失或格式错误、网页 JWT、Cookie、重复或混合凭据返回 401。单一格式正确的 opaque Bearer 通过格式检查后，未配置可信 AS introspection 适配器时返回 503。已配置时还须验证令牌和本地会话，有效会话缺 `studio:self:read` 返回 403。 |
| `GET /api/v1/auth/studio-devices` | 网页 JWT 鉴权，仅列本人未过期、未撤销的本地会话。 |
| `DELETE /api/v1/auth/studio-devices/:id` | 网页 JWT 鉴权，仅标记本人有效会话。成功、重复撤销、他人会话、未知或格式错误的 ID 均返回 HTTP 204，响应体为空。 |

以上接口的成功响应均设置 `Cache-Control: no-store`。撤销标记保存在 `StudioDeviceSession.revokedAt` 和 `revokedReason`，本地联调已验证撤销后设备访问被拦截，生产 AS 的刷新和撤销传播仍待验证。

## 现有代码给出的边界

| 入口 | 核对结果 | M3 决策 |
| --- | --- | --- |
| [OAuthProvider](../apps/api/src/modules/auth/providers/oauth.provider.ts)、[AuthModule](../apps/api/src/modules/auth/auth.module.ts)、[API 依赖](../apps/api/package.json) | Google/GitHub 是上游授权方。Nest 使用自己的 client ID、secret 和注册的 redirect URI 换取上游 token、查询用户身份。Passport 和 JwtModule 提供认证策略与签名。 | 这些客户端不能作为 Studio 的授权服务器（AS）。现有认证模块尚未集成满足原生授权要求的受维护 AS，原生流程保持禁用。不得把上游 secret 打包进桌面端，或扩写现有 callback、SAML ticket、自签 JWT 来实现授权码服务器。 |
| [AuthService](../apps/api/src/modules/auth/auth.service.ts)、[AuthController](../apps/api/src/modules/auth/auth.controller.ts)、[JwtStrategy](../apps/api/src/modules/auth/jwt.strategy.ts) | 网页登录返回含 sub/email/role 的 access JWT，refresh_token 走限定 auth 路径的 HttpOnly cookie。普通 JWT 策略验签、验过期，再查未软删用户的当前角色。 | 复用此签名密钥再加一个 scope 字段不能隔离路由。网页令牌、网页 refresh 表、OAuth 登录 state 均只用于已有流程。 |
| [作品服务](../apps/api/src/modules/site/topic-works.service.ts)、[控制器](../apps/api/src/modules/site/topic-works.controller.ts)、[Prisma](../prisma/schema.prisma) | POST 按校验后的话题与载荷计算指纹，事务写版本，条件更新作者、话题及基线。`mine` 取 latestVersion，公开列表取 publishedVersion。审核会更新该版本的 status、reviewNote。 | 复用投稿事务。按历史版本表查回执，回执本体仅含不可变字段。审核进度仍由作品视图提供。 |
| [话题服务](../apps/api/src/modules/site/topics.service.ts) | `forWorks` 同时约束作品读写，并核验仓库身份。作品服务还核对已持久化的仓库绑定。 | 保留总开关及绑定检查，在写入入口单设停新稿开关。 |

生产开启原生流程前，负责人须选定并验证一个持续维护的 AS 及原生 OAuth 客户端库。记录产品、版本、维护来源、固定 issuer、客户端注册、资源 audience、账号映射策略和隔离测试结果。组件须支持以下回环端口规则、S256 强制校验、一次性码、refresh 家族与及时撤销，并能让 API 验证会话是否仍有效。任一条件未满足，能力保持关闭，保留 M1。T14 在本地设备会话表中记录 User.id 和撤销信息。外部 AS 负责授权码的签发与消费、令牌签发、刷新轮换及家族撤销。OpenGravity 不自行实现授权、换码或刷新端点。

## T13 规划 · 原生登录与回调

本地 HTTPS `oidc-provider` 9.16.2 通过 `devInteractions` 提供合成身份，已用真实 Chromium 授权，并由原生 Swift 回环监听接收回调、以 PKCE S256 换码。原生交互确认由测试回调代替。SQLite 旧稿仍须由用户选择并复制到目标账号，原稿保留。

按 RFC 8252 §§6、7.3、8 和 RFC 9700 §§2.1、2.2、4.1、4.13、4.14 使用外部用户代理和 authorization code flow。以下是 Studio v1 选择的单一 IPv4 回环配置。

1. 仅对用户选择且受信配置固定的 HTTPS 站点开始登录。AS、token endpoint、API origin、public client_id 和 audience 来自受信注册，禁止由工程文件、导入 JSON、回调参数或任意 returnTo 指定。浏览器沿用站点的登录页，明确显示账号、应用和申请的作品权限，用户可拒绝或换号。禁止内嵌 WebView、隐式流、密码代填。
2. 每次尝试先独占绑定 `127.0.0.1:0`，由 OS 分配临时端口并一直持有监听，再构造 `http://127.0.0.1:<实际端口>/oauth/callback`。注册时仅端口可变，scheme、IPv4 字面量、路径精确相同。禁止 localhost、通配地址、固定端口、额外跳转或探测后释放端口再绑定。绑定失败即取消。
3. 由库生成每次独立的高熵 state 和 PKCE verifier（各至少 32 随机字节）。challenge 为 verifier 的 SHA-256 摘要的无填充 base64url，方法仅 S256。内存保存本次 state、verifier、issuer、client_id、完整 redirect_uri 和截止时间，尝试最多 5 分钟。系统浏览器打开 HTTPS 授权请求，含 response_type=code、注册客户端、redirect_uri、scope、state、code_challenge 和 code_challenge_method=S256。授权服务器拒绝缺失或降级的 challenge。
4. 监听器只处理本机对端的 GET、精确 Host（含端口）与精确原始路径。只接受一个 state 和互斥的单一 code 或 error。拒绝重复键、大小写/编码路径别名、附加回跳地址及携带 token 的回调。按受信 AS 的固定响应参数白名单解析；若使用 iss，精确核对 issuer。state 必须与仍在等待的尝试匹配。无关请求只返回静态错误，不消费合法尝试。合法响应原子消费一次；拒绝、超时、取消、应用退出及完成均关闭监听并清除临时状态。响应使用静态文本、no-store，无外链、无凭据回显。
5. 成功时仅由原生进程通过 TLS 向固定 AS 换码，提交 code、client_id、同一完整 redirect_uri 与原 verifier。AS 绑定客户端、实际端口、码与 challenge，短时一次性消费；重复码、错端口、错 verifier、过期均拒绝。只给注册的 Studio API audience 发 access token；取消、access_denied、换码失败一律无新会话，不重试旧码。并发登录仅最后一个仍有效的尝试可安装凭据。

OpenGravity 身份只标识当前站点的本人。服务端通过受信 issuer + subject 的已验证绑定解析内部 User.id。邮箱、显示名、设备名、文件署名、本地路径和旧站点用户号均不能建立所有权。无绑定或有歧义先回到网页处理。登录只显示当前账号，旧项目保持本地原归属。用户须主动选择稿件、核对内容与目标账号并确认公开。换号时隔离原账号的草稿关联、待核对投稿与回执，禁止后台认领、搬运或重发。

## T13 规划 · 会话与资源权限

已实现的公开能力端点 `GET /api/v1/studio/capabilities` 返回 [StudioDeviceCapabilitiesV1](../packages/shared-types/src/studio-device.ts)。先验证 protocolVersion，再判断布尔能力。新客户端遇到旧服务 404、协议版本未知、字段缺失或类型错误时关闭原生操作，保留本地草稿和 M1 入口。旧客户端继续使用既有网页接口。v1 允许新增可忽略的响应字段，变更必填字段或语义需新版本。deviceLoginEnabled 控制 AS 是否允许为该客户端建立新授权，exactReceiptsEnabled 表示设备可精确查历史回执，newSubmissionsEnabled 表示站点接受设备新稿。后二者均为 true 且当前账号拥有读写 scope 时，客户端才可直投。单独停用新授权后，已有有效会话仍可按能力访问。能力响应只指导 UI，服务端逐次执行鉴权与开关检查。

签发前再次核对当前登录账号、有效绑定、明确同意和设备登录开关。对已删除账号、被解除的身份绑定、强制重设密码未完成或未同意的请求，拒绝授权，不能建立会话。

隔离环境通过 Nest 的 `StudioIntrospection` 注入 `HttpsStudioIntrospectionAdapter`。API 用机密资源服务器的 Basic 凭据向固定 HTTPS 内省端点 POST，校验证书，不跟随重定向。适配器先核对 active、令牌用途、issuer、audience、原生 client ID 与有效期，再按 issuer 和 subject 解析本站 User.id。能力值来自适配器注册，逐项显式为 true 才开放。生产模块未注册该适配器。[HTTPS 内省适配器](../apps/api/src/modules/auth/studio-introspection.adapter.ts)

设备身份与作品端点只接受请求头中的单一 opaque Bearer。guard 按 issuer、subject、sid 查本地设备会话，核对账号映射、会话有效期、撤销状态及令牌与会话的 scope 交集。网页 JWT 或混合凭据返回 401，有效会话缺所需 scope 或作品能力关闭返回 403，内省或会话状态无法核实返回 503。三个设备作品路由都由 StudioWorksGuard 设置 `Cache-Control: no-store`，从已验证会话取作者，拒绝请求指定 authorId，再调用同一 TopicWorksService。[设备 guard](../apps/api/src/modules/auth/studio-access.ts) · [设备作品控制器](../apps/api/src/modules/site/studio-works.controller.ts)

| v1 设备资源（完整方法和路径） | 最低 scope | 服务端约束 |
| --- | --- | --- |
| GET /api/v1/studio/me | studio:self:read | 路由已实现；鉴权成功仅返回 protocolVersion、userId、sessionId、scopes 和 sessionExpiresAt；时间为 UTC RFC 3339。 |
| GET /api/v1/studio/topics/:key/works/mine | studio:works:read | 要求 exactReceiptsEnabled。调用 mine 读取本人最新作品视图。 |
| GET /api/v1/studio/topics/:key/works/receipts/:requestId | studio:works:read | 要求 exactReceiptsEnabled。调用 exactReceipt 读取本人在该话题的历史版本回执。 |
| POST /api/v1/studio/topics/:key/works | studio:works:read 和 studio:works:submit | 服务端检查 newSubmissionsEnabled。调用 submit 校验已确认的投稿并写入，成功返回 201 和 TopicWork。 |

设备 principal 只含服务端派生的 userId、sessionId、已授 scope，不透传站点角色。所有资源都拒绝从请求指定 authorId；每次读取或写入前重新检查账号存在、未软删、可登录、无待强制重设密码，以及会话未撤销。admin 的设备令牌也不能审核、管理、提问、访问普通 JWT 路由、聊天、模型网关、上传或 Scion。对照测试须覆盖设备 token 调普通 GET /api/v1/auth/identities、作品审核，以及普通 JWT 调设备专用端点时均被拒绝。浏览器原有作品 POST 仍由 JwtAuthGuard 处理。原生 POST 不依赖浏览器 cookie；若部署启用 Origin/Referer 写保护，仅对明确的设备专用方法和路径采用无 cookie 的设备鉴权，保留原网页 CSRF 检查。

- **生命周期**：建议验收配置为 access 最长 10 分钟、设备会话绝对期限 30 天，刷新不能越过绝对期限。AS 负责 refresh token rotation，每次原子消费旧 token 并签发同家族的替代品。客户端串行刷新并原子替换本地凭据；旧 token 重用则撤销整个家族，所有关联 access 随即失效。刷新结果不确定时停止刷新并重新授权。
- **撤销与拒绝**：用户可在网页列出并撤销自己的设备；桌面退出调用组件的撤销机制并清理本机凭据。服务端按主体与 sessionId 撤销整个家族，重复撤销幂等。离线退出只保证本机清除，界面提示可在网页撤销。取消授权、账号失效、撤销或过期后，下一次资源访问及刷新均不得成功。停用账号后再启用不能复活原会话。撤销状态不可核实时拒绝服务，禁止缓存旧的 active 放行。撤销 A 不影响 B 或网页会话。
- **存储**：access token 仅存原生进程内存，refresh token 在操作系统安全凭据库按站点、账号、会话分项保存。安全存储不可用则不开持久会话。浏览器 cookie 留在浏览器；模型/BYOK 凭据沿用独立存储与调用方。渲染器只获窄操作及脱敏结果；凭据不可进网页 JS、草稿、导出、剪贴板、URL、遥测或崩溃报告。
- **拒绝语义**：OAuth 拒绝显示取消，资源端凭据无效、账号停用或会话撤销返回 401，清理失效的设备会话；缺 scope 返回 403，无自动提权。授权状态服务不可用返回 503，保留草稿，只允许人工恢复。设备登录开关只控制新授权，安全事件需要停用现有会话时执行撤销；两者与投稿开关独立。

## 精确回执与中断恢复

网页回执走 `GET /api/v1/site/topics/:key/works/receipts/:requestId`，由 JwtAuthGuard 验证网页 JWT，从 req.user.userId 取作者。设备回执走上表独立的 Studio 路由，从 req.studioSession.userId 取作者。两个控制器复用 exactReceipt。鉴权后验证 key 与 UUID，执行现有 binding(key) 检查，并在同一次历史版本查询中限定作者、话题和请求号。服务端再与存储的标识逐项精确比对，避免数据库排序规则将大小写别名判作命中。

现有唯一键 (authorId, requestId) 与版本主键 (workId, version) 足够。保持同一作者跨话题复用请求号的现有 POST 冲突规则。命中返回 200、Cache-Control: no-store 和下列 JSON。submittedAt 来自对应版本的 createdAt；requestId 取存储值。协议版本与作品版本是不同字段。

```json
{
  "protocolVersion": 1,
  "topicKey": "studio",
  "requestId": "89a2553e-8e60-4feb-b66a-e39875e84129",
  "workId": "78711a93-47fa-4ddf-8da9-aef26eb6c258",
  "version": 1,
  "submittedAt": "2026-12-20T00:00:00.000Z"
}
```

v1 被退回、v2 成为最新或已发布后，按 v1 请求号仍返回完全相同的六个字段。不得选 latestVersion/publishedVersion、遍历 mine、按作品标题或指纹猜测，也不返回作者账号、正文、审核人或可变状态。历史网页投稿只要版本行和请求号存在即可查询，无需回填。读请求不得写库、发通知或代发 POST。

| 结果 | 服务端行为 | Studio 对账行为（T13 规划） |
| --- | --- | --- |
| 200 | 仅返回满足三个条件的版本 | 比对本地绑定账号、站点、话题、请求号、workId、version=baseVersion+1；全匹配才标记已送达。 |
| 404 | 有效话题内他人编号、其他话题的编号、无此记录均返回相同状态及通用消息 | 显示“未查到，本次送达仍待核对”。保留原文、原编号和确认记录，允许再次查询。 |
| 400 / 401 / 403 | 分别对应格式无效、身份失效、scope 或话题策略禁止 | 修复输入或重新授权到原账号后再查。 |
| 409 / 503、限流、离线或响应不兼容 | 仓库绑定变化、依赖不可用等均不能推断收件结果 | 保留待核对状态。回执不匹配同样停止处理。 |

Studio 直投内核在第一次发送前原子保存站点、userId、topicKey、workId、baseVersion、requestId 及已确认的完整投稿快照。断网、超时、应用重启或丢失响应后只发 GET；404 也不能触发自动重发、自动改号或自动转网页送审。若用户在原账号下主动复核并再次确认发送原稿，沿用原编号与原载荷；已保存的同指纹 POST 重放只返回原版本。改文或改基线须重新确认并生成新编号。重复编号异文、过期基线均按既有服务返回 409，保留本机修改。

**停新稿**分两层检查。设备直投能力缺省关闭，仅限制原生 POST。当前网页投稿已支持在 `SCION_TOPICS_JSON` 的每个话题条目中设置可选布尔字段 `workSubmissionsPaused`，默认 `false`。设备能力字段 newSubmissionsEnabled 表示站点是否开放设备新稿，服务端还须按目标话题检查 allowWorks 和停写配置。共享投稿服务先核验身份与仓库绑定，再按原规则处理历史请求：同编号同指纹返回原版本，异文返回 409。对需要创建版本的请求，在写入前检查该话题的开关；为 `true` 时网页新建、修订均返回 403 / WORK_SUBMISSIONS_PAUSED。通过设备 guard 的投稿同样执行此检查。其他话题沿用各自配置。已提交的事务保留，已发布作品、mine、本人精确回执及既有审核读取继续可用。allowWorks=false 仍按现状关闭整个作品功能，不能用它演示只停写。

**日志边界**覆盖桌面、代理/CDN、API 入口、异常过滤器、数据库查询追踪、APM 和崩溃上报。按路由模板记录方法、结果码、耗时及独立生成的 trace ID；在首次采集之前屏蔽实际路径、query、请求/响应体、头、SQL 绑定值与原始异常。包括 404 未匹配路由、限流、代理错误及断链。禁止记录 requestId、其派生标签或带编号的完整 URL；也禁止记录 code、state、verifier、token、cookie 或投稿内容。无法控制的访问日志先关闭相应采集，验证后才开放端点。

## T13 任务依赖与验收条件

M3 先落兼容存储，再接服务端、网页与原生客户端，最后验收。M4 的网页回执和话题停写已独立实现。下表保留 T13 的跨阶段验收要求。

| 阶段 / 任务 | 仓库 / lane | 文件范围与前置依赖 | 失败行为与验收条件 |
| --- | --- | --- | --- |
| M3 T14 设备会话存储与撤销 | OpenGravity / database | `prisma/schema.prisma`、`prisma/migrations/**`，依赖 T13 | 同一张表记录会话到用户的映射及撤销信息。旧网页读写和历史版本查询继续可用，未迁移时设备能力关闭。 |
| M3 T15 授权交换、撤销和权限限制 | OpenGravity / backend | API 的 auth 模块、设备资源控制器与专用 guard，依赖 T14；原生启用前须通过 AS 选型验证 | 接入外部 AS，验证错 audience、缺 scope、凭据互投均被拒绝；撤销后下一次访问和刷新失败，其他设备及网页会话仍有效。缺合适 AS 时保持 M1。 |
| M3 T16 网页确认连接和管理设备 | OpenGravity / frontend | `apps/web/src/features/auth/**` 及对应 API 客户端，依赖 T15 的确认与撤销接口 | 网页展示当前账号、应用与权限，拒绝时不建立会话；用户只能列出和撤销自己的设备。 |
| M3 T17 原生登录和归属选择 | OpenGravityStudio / leader | 原生登录、回环监听、系统凭据存储和稿件归属选择，依赖授权交换与网页确认流程 | 用系统浏览器验证登录、拒绝、错 state/Host/path/端口、重复回调、超时、刷新竞争及离线退出；换号须重新选择归属，设备凭据不进入渲染器。 |
| M3 T18 双账号与跨版本测试 | OpenGravity / qa | `tests/**`、`apps/web/e2e/**`、`review/qa/**`，验收 T14–T17 | 两账号、两设备验证归属与撤销隔离，覆盖管理员设备越权、刷新重用和旧客户端访问新站。新客户端遇旧站或未知协议走 M1。记录真实 AS 与替身覆盖，权限或撤销失败时保持原生流程关闭。 |
| M4 T19 本人精确回执和独立停写 | OpenGravity / backend | `apps/api/src/modules/site/topic-works*`、同目录 `topics.service.ts` 及模块接线，仅依赖 T13 | 设备关闭时，用两个网页作者的同一 UUID 各查本人版本，v2 出现后仍可查 v1，错话题或他人记录返回 404。只暂停一个话题，新稿被拒、同指纹重放成功、异文冲突，回执和已发布读取可用，另一话题仍能投稿。 |
| M4 T20 不可变发送记录与审核状态分离 | OpenGravityStudio / data | 本地发送记录、持久化及审核状态模型，遵循 T13 回执字段 | 首次发送前原子保存确认快照，保存失败则不发送。重启可恢复原编号和版本，后续审核或修订不覆盖原记录。 |
| M4 T21 直接投稿对账 | OpenGravityStudio / core | 原生投稿与回执查询，依赖 T18、T19、T20 | POST 已落库但响应丢失时，重启后仅 GET；匹配原快照才确认送达。404、版本不符或停写均不触发自动重发。 |
| M4 T22 预览与退回编辑 | OpenGravityStudio / leader | Studio 投稿预览与退回编辑界面，使用 T20 的记录及 T21 的发送结果 | 预览时核对目标账号、话题、内容与公开范围；退回后保留原稿与回执，编辑后的新版本须重新确认并使用新编号。 |
| M4 T23 按原问题展示作品 | OpenGravity / frontend | `apps/web/src/features/topics/**`，使用已有公开作品的 questionNumbers 与发布版本 | 同一话题按原问题展示已发布作品；两个话题的同号问题不串联，未关联问题的作品仍可独立展示。 |
| M4 T24 投稿全流程验收 | OpenGravityStudio / qa | Studio 投稿集成与端到端测试，验收 T19–T23 | 用两作者、两话题覆盖确认、断线对账、退回编辑、按问题展示及停写后的回放与读取。用合成编号核对代理、API、客户端和异常日志零泄露；失败则保持直投关闭。 |

回退时按话题停止新投稿，保留读和历史行；必要时另停设备登录及撤销会话。负责人在完整工作区构建共享包，核对源文件、生成声明与包入口，并编译消费者验证兼容性。生产 AS 的撤销传播、目标系统浏览器兼容性及全链路日志仍需验收。合入、试点与部署由负责人决定。
