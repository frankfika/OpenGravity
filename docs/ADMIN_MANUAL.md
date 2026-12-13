# OpenGravity 管理员手册

> 给 `admin` 角色使用的后台操作指南。覆盖全部 12 个后台管理页面（看板 / 课程 / 讲师 / 学位 / 用户 / 黑客松 / 企业咨询 / 徽章 / 评价 / 审计 / AI 运维 / 系统设置）。
>
> **适用版本**：v1.12.0 开发版 · 2026-11-29
> **角色要求**：`admin`（数据库里目前只有 `student` / `instructor` / `admin` 三个角色，**没有 `super_admin`**，见 §1）
> **功能域规格**：[`docs/features/README.md`](./features/README.md)（含 [`admin-console.md`](./features/admin-console.md)）｜ **用户旅程**：[`docs/user-journeys/README.md`](./user-journeys/README.md)

---

## 目录

1. [角色与权限](#1-角色与权限)
2. [进入后台](#2-进入后台)
3. [看板 (Dashboard)](#3-看板-dashboard)
4. [课程管理](#4-课程管理)
5. [学位管理](#5-学位管理)
6. [用户管理](#6-用户管理)
7. [黑客松管理](#7-黑客松管理)
8. [徽章管理](#8-徽章管理)
9. [企业咨询 (Enterprise Inquiries)](#9-企业咨询-enterprise-inquiries)
10. [评价管理 (Admin Reviews)](#10-评价管理admin-reviews-v110-新增)
11. [审计日志 (Audit Logs)](#11-审计日志audit-logs-v110-新增)
12. [系统设置](#12-系统设置)
13. [审核工作流](#13-审核工作流)
14. [数据导入 / 导出](#14-数据导入-导出)
15. [常见任务清单](#15-常见任务清单)

> 功能域规格总索引见 [`docs/features/README.md`](./features/README.md)（管理后台详见 [`docs/features/admin-console.md`](./features/admin-console.md)）；
> 按角色的端到端路径（含断点与缺口）见 [`docs/user-journeys/README.md`](./user-journeys/README.md)。

---

## 1. 角色与权限

| 角色 (enum) | 描述 | 权限范围 |
|------|------|----------|
| `student` | 默认角色 (DB 枚举值,前端展示为「学员」) | 前台全部功能,无后台 |
| `instructor` | 讲师 (DB 枚举值,展示在公开讲师墙) | 与 `student` 相同的前台权限（暂无讲师自助管理端） |
| `admin` | 平台管理员 | 后台全部 12 个页面（含 AI 配置与系统设置）与对应管理 API |

> ⚠️ **Schema 实际只有 3 个 role**:`student` / `instructor` / `admin`(`prisma/schema.prisma` `enum UserRole`)。
> 文档之前提到的 `super_admin` / `user` 是早期设计草稿,代码中**不存在**这两个角色。
> 当前所有 admin 都是同一权限级别,无 super_admin 区分(后续 P2+ 加 `super_admin` 角色区分)。
>
> **历史说明**:
> - `user` → 重命名为 `student`(更符合教育场景)
> - `super_admin` → 暂未实现,所有 admin 平等

### 1.1 创建 admin

**已有 UI**:进 `/admin/users` → 点目标用户行的 **「详情」** → 右侧抽屉「角色」下拉 → 选 `admin` → 保存(见 §6.3)。所有 admin 可见,没有 super_admin 区分。

如需脚本批量处理,仍可直接改 DB:

```sql
UPDATE users SET role = 'admin' WHERE email = '<email>';
```

### 1.2 权限边界

| 模块 | student | instructor | admin |
|------|:-------:|:----------:|:-----:|
| 前台学习 | ✓ | ✓ | ✓ |
| 讲师墙展示 | ✗ | ✓（由后台配置） | ✓ |
| 后台 `/admin/*`（12 页全部） | ✗ | ✗ | ✓ |
| 修改平台配置（`/admin/ai`、`/admin/settings`） | ✗ | ✗ | ✓ |

---

## 2. 进入后台

### 2.1 入口

- 直接访问:`/admin` → 自动跳 `/admin/dashboard`
- 顶部 nav:头像下拉 → 「管理后台」(需 admin+ 角色)

### 2.2 路由保护

未登录或角色不够:

- 未登录 → 重定向到 `/auth/login?from=...`
- 非 `admin` → 重定向到 `/403`（权限不足页面）
- 若账号标记 `passwordResetRequired=true` → 强制跳转到 `/dashboard/settings/bindings?change-password=required`

实现见 `apps/web/src/lib/auth/AuthProvider.tsx` 的 `AuthGuard` 组件（`requireAdmin` 参数）与 `apps/web/src/router.tsx`。API 层由 `JwtAuthGuard` + `RolesGuard`（fail-closed）独立校验 `@Roles(UserRole.admin)`。

### 2.3 侧栏导航

`AdminLayout` 侧栏 nav(实际配置见 `apps/web/src/features/admin/AdminLayout.tsx`):

```
📊  数据看板     /admin/dashboard
📚  课程管理     /admin/courses
🎤  讲师管理     /admin/instructors
🎓  学习路径     /admin/degrees
👥  用户管理     /admin/users
🚀  黑客松管理   /admin/hackathons
🏢  企业咨询     /admin/enterprise
🎖  徽章管理     /admin/badges
⭐  评价管理     /admin/reviews
📜  审计日志     /admin/audit
🤖  AI 配置     /admin/ai
⚙️  系统设置     /admin/settings
```

> 侧栏 12 项**全部已上线且可点**。早期版本把「审计日志 / 系统设置」标成「即将推出」,该说法已过期。

---

## 3. 看板 (Dashboard)

`/admin/dashboard` — 后台首页,P0-8 加的 4 KPI + 4 图表。

### 3.1 4 个 KPI 卡片

- **今日 GMV**(含较昨日 ↑↓,单位 CNY)
- **新增用户**(今日注册数 + 付费转化率)
- **活跃学员 (DAU)**(今日活跃 + 平均学习时长)
- **AI token 成本**(当月 + 预算占比)

### 3.2 4 个图表

- **用户增长趋势**(折线图,30 天)
- **课程报名 Top 10**(柱状图)
- **收入构成**(饼图,按课程类型 free/paid/charity)
- **学位完成率**(漏斗图,注册 → 开始 → 完成)

### 3.3 待办

管理员可快速处理:
- 待审草稿课程(从 URL 导入的)
- 待回复企业咨询
- 黑客松待发布

### 3.4 系统状态

- API 状态
- 数据库连接
- Redis 状态
- 最近一次部署时间

> **当前版本**(v1.5.0 起):看板数据走真后端 `GET /api/v1/admin/stats`,不再使用 mock。包含 4 KPI(今日 GMV / 新增用户 / DAU / 订单总数)+ 30 天用户增长 + Top 10 报名课程 + 漏斗 + 收入饼图。

---

## 4. 课程管理

`/admin/courses` — 课程列表 + 编辑,后台最复杂模块。

### 4.1 列表模式

默认 `/admin/courses` 显示课程表格:

| 列 | 说明 |
|----|------|
| 封面缩略图 | 80×60 |
| 标题 | 搜索关键词高亮 |
| 讲师 | 头像 + 名字 |
| 难度 | chip (Beginner/Intermediate/Advanced/Expert) |
| 收费 | chip (免费/付费/公益) |
| 状态 | chip (草稿/已发布/已下架) |
| 报名数 | 整数 |
| 评分 | ★ + 数字 |
| 创建时间 | 相对时间 |
| 操作 | 编辑 / 上下架 / 复制 / 删除 |

**搜索**:标题 / 讲师名 模糊匹配,300ms debounce。

**筛选**:状态 / 难度 / 收费 / 创建时间区间。

**批量操作**(多选后):批量发布 / 批量下架 / 批量删除(二次确认)。

### 4.2 新建课程

点 **「+ 新建课程」** → 跳编辑模式 `?tab=info` → 见 §4.3 6 tab。

### 4.3 编辑模式 6 tab

`/admin/courses?tab=...&id=<id>` 路由,6 tab 切换:info / instructors / chapters / practices / pricing / publish。

#### Tab 1:info — 基本信息

- 标题
- 副标题
- 讲师(下拉选已有,或输入新讲师邮箱邀请)
- 难度(4 选 1)
- 时长(hh:mm)
- 标签(可多选 + 自定义)
- 试看链接(YouTube / Bilibili 嵌入 URL)
- 封面图(上传 / 粘贴 URL)

#### Tab 2:instructors — 讲师挂载

把已有讲师挂到这门课上(v1.4.0 起的讲师体系):

- 选讲师 + 角色(`instructor` 讲师 / `mentor` 导师)+ 是否主讲师
- 可解绑已有挂载关系
- 后端:`GET /api/v1/admin/courses/:courseId/instructors` · `POST /api/v1/admin/courses/:courseId/instructors` · `DELETE /api/v1/admin/courses/:courseId/instructors/:linkId`

#### Tab 3:chapters — 章节大纲

左侧 **Chapter → Lesson** 树:
- 增 / 删 / 拖拽排序
- 每个 chapter 下挂 lesson
- 每个 lesson 有:标题 / 时长 / 视频 URL / 试看开关

中间 **编辑器**:选中 lesson 后编辑
右侧 **字段面板**:lesson 元数据(视频 URL、描述/笔记、试看、**附加资源**)

**附加资源段(v1.3.0)**: 选中具体课时 → 右侧面板「附加资源」段
- 5 种类型:PDF / 代码 / 链接 / 视频 / 音频
- 每条资源:标题 + 类型 + URL + 锁/公开(默认锁 = 报名后下载)
- 增 / 删 / 打开新窗口
- 后端: `GET/POST /api/v1/lessons/:lessonId/resources` + `PATCH/DELETE /api/v1/resources/:id`

> v1.3.0 整合:章节树一次拉取返回 lesson.resources(无需单独 query)。

#### Tab 4:practices — 实践项目

给这门课配置实践项目(学员在课程内完成并提交):

- 字段:标题 / 描述 / 项目 URL / 难度 / 预计耗时 / 项目类型 / 排序 / 标签
- 支持增删改;列表走 `GET /api/v1/practices/admin/courses/:courseId`,增删改走 `POST /api/v1/practices` · `PATCH/DELETE /api/v1/practices/:id`
- 学员完成与评测见 [`docs/features/learning-workspace.md`](./features/learning-workspace.md)

#### Tab 5:pricing — 价格 / 试看

3 选 1 radio card:免费 / 买断 / 订阅,接 PATCH `/api/v1/courses/:id`。

#### Tab 6:publish — 发布设置

- 状态 switch:草稿 ↔ 已发布 ↔ 已下架
- 发布时间 picker(可预设未来自动发布)
- 接 PATCH `/api/v1/courses/:id` (status 字段)

### 4.4 从 URL 导入

> P1 阶段新增的 AI 加速功能。

`/admin/courses?tab=info` 顶部点 **「从 URL 导入」**:

**支持的 URL**:
- YouTube:`https://www.youtube.com/watch?v=xxx`
- YouTube short:`https://www.youtube.com/shorts/xxx`
- YouTube 短链:`https://youtu.be/xxx`
- Bilibili:`https://www.bilibili.com/video/BVxxxxxxxxxx`
- Bilibili:`https://www.bilibili.com/video/avxxxxxx`
- B 站短链:`https://b23.tv/xxx`

**行为**:
1. 系统抓取视频元数据(标题 / 作者 / 封面)
2. **平台 AI** 自动补全:描述 / 学习要点(5 条) / 难度 / 时长 / 标签 / 价格（使用 `/admin/ai` 中验证通过的 OpenAI-compatible 配置）
3. 自动去重:同一视频二次导入提示「该视频已导入过」
4. 草稿状态:`status=draft`,不会出现在前台
5. **8 秒超时**,抓取失败自动重试 1 次

**批量导入**:一次最多 20 条 URL(每行一条),结果分类:
- `created`:新草稿
- `duplicate`:已导入过
- `failed`:抓取失败(含原因)

**SSRF 防护**:
- 后端不直接转发用户 URL
- 只解析已知平台的 host
- 只调用硬编码的上游 API(`www.youtube.com/oembed`、`api.bilibili.com`)

### 4.5 发布流程

```
新建 / 编辑
    ↓
保存草稿(自动)
    ↓
预览(只对 admin 可见,前台 404)
    ↓
切到 publish tab → 「发布」
    ↓
状态 → published
    ↓
前台可见(课程列表 / 搜索)
```

### 4.6 删除

- **物理删除**:`DELETE /api/v1/courses/:id`(任何 admin 都可,不需要 super_admin)
- **已有报名或订单的课程不允许删除**——后端直接拒绝并提示改归档(`status=archived`)
- 没有软删通道:要「下架」请把状态切到「已下架」(archived),学员的学习数据保留
- 删除前请确认,删除后课程内容与关联资源不可恢复

### 4.7 讲师管理 (`/admin/instructors`)

侧栏 **「讲师管理」**（`/admin/instructors`）独立管理讲师墙与专长：
- **讲师 CRUD**：创建、编辑、发布/草稿状态切换与删除（仅 `published` 讲师展示在 `/instructors` 公开讲师墙，按 `orderIndex` 排序）
- **专长管理（Expertises）**：维护技能标签（如 Rust / RAG / Agent），对应公开页 `/instructors?expertise=...` 筛选
- **课程挂载**：也可在课程编辑「讲师挂载」tab（`instructors`）把讲师关联到具体课程

---

## 5. 学位管理

`/admin/degrees` — 学位 CRUD。

### 5.1 列表

表格列:
- 学位图标(emoji)
- 标题
- 描述(单行省略)
- 课程数 / 预估学时
- 价格
- 在学人数
- 完成数(历史累计)
- 状态
- 操作

### 5.2 创建学位

- 标题
- 描述
- 图标(emoji 选择器)
- 选课程(从已有课程池多选,会按选择顺序生成学习路径)
- 价格
- 状态(草稿 / 发布)

### 5.3 编辑学位

`/admin/degrees/:id` 编辑模式:

- 基本信息(同创建)
- **学习路径 stage**:可调整课程顺序、增删 stage
- **Capstone 要求**:markdown 编辑器,描述需提交的作品
- **毕业条件**:除了课程完成 + capstone 提交,可选加「最低平均分」

### 5.4 学位与课程的关系

- 学位是「**学习路径元数据**」,不复制课程内容
- 学员报名学位后,需**单独报名每门课**(免费课直接开,付费课要单独买)
- 完成全部课程 + capstone → 颁发学位证书

### 5.5 注意事项

- 改学位的课程列表,不影响已报名的学员(他们按报名时的快照)
- 删除学位**不删除关联课程**(课程独立存在)
- 已有学员的学位**不能删除**,只能下架

---

## 6. 用户管理

`/admin/users` — 用户列表 + 详情。

### 6.1 列表

表格列:
- 头像
- 邮箱
- 昵称
- 角色(student / instructor / admin)
- 注册时间
- 最后登录
- 学习时长(累计)
- 订单数 / 证书数
- 操作(查看详情 / 改角色 / 封号)

**搜索**:邮箱 / 昵称模糊匹配。

**筛选**:角色 / 注册时间区间 / 是否封禁。

### 6.2 用户详情

点行「详情」按钮 → 右侧抽屉弹出(`Drawer` 组件,480px 宽,ESC / 遮罩 / X 关闭)。7 个 section:

- **基本信息**:用户 ID / 角色 chip / 注册时间 / 最后登录 / 当前积分+等级 / 是否需重置密码
- **学习概况**:6 个统计盒(报名数 / 订单 / 证书 / 进度记录 / 作品 / 积分)+ 最近 10 笔报名列表
- **订单**:最近 10 笔(订单号 / 类型 / 金额 / 状态 chip)
- **证书**:最近 10 张(标题 / 编号 / 颁发日期)
- **积分**:当前积分 + 最近 10 笔流水(delta 正负色)
- **授权课程与学位**：点按钮展开输入或选择，支持批量授权课程（`grant-course`）与开通学位（`grant-degree`）
- **活动日志**：最近 10 条该用户相关的审计日志（走 `GET /api/v1/audit-logs?relatedUserId=...`）

后端 `GET /api/v1/users/:id` 已扩展,一次返回 enrollments / orders / certificates / pointTransactions / _count 全部数据(避免 N+1)。

### 6.3 修改角色

抽屉内「角色」下拉,所有 admin 可见(无 super_admin 区分)。可选:
- `student`(学员)
- `instructor`(讲师)
- `admin`(运营)

切换通过 `PATCH /api/v1/users/:id { role }`,**不立即踢出该用户的会话**(refresh token 仍有效,只有重新登录或手动 logout 才失效)。如需强制踢,可在「重置密码」后让用户下次登录。

### 6.4 停用 / 恢复账号

**已上线**,抽屉里就是「停用」/「恢复」:

- 停用:`DELETE /api/v1/users/:id` — 软删(写 `deletedAt`),**同时吊销该用户的全部登录会话**(清 refresh token),但保留历史报名 / 订单 / 证书 / 审计记录
- 恢复:`POST /api/v1/users/:id/restore` — 清掉 `deletedAt` 恢复访问
- 用户列表可按「正常 / 已停用 / 全部」筛选
- 停用 admin 账号会被拒(不能停用最后一个在任 admin)

> 这就是当前的「封号」能力:走软删 + 会话失效,不是单独的 `banned` 字段。

### 6.5 手动授权课程与开通学位

抽屉 **「授权课程与学位」** section：
- **授权课程**：输入课程 ID（逗号分隔批量）→ `POST /api/v1/users/:id/grant-course` → 写入 `EnrollmentGrant`（`source='direct'`）与 `enrollments` 表 → 用户立即可学
- **开通学位**：选择学位 ID → `POST /api/v1/users/:id/grant-degree { degreeIds }` → 写入学位及旗下全部关联课程的 `direct` 授权与报名记录；若所有关联课程已完成，则检查并签发学位证书

> 用于企业咨询人工成交后的开通、客服补偿或合作方免费授权；由 `EnrollmentGrant` 账本隔离，不会与订单来源互相覆盖。

### 6.6 重置密码

抽屉顶部「重置密码」按钮:
- 后端生成临时密码,调 `POST /api/v1/users/:id/reset-password`,返回 `{ temporaryPassword }`
- toast 显示「临时密码:xxxx(请复制告知用户,刷新页面后消失)」,刷新后不再可见
- 用户下次登录会强制改密码

### 6.7 删除用户

- **软删 / 停用**(当前唯一实现):`DELETE /api/v1/users/:id` — 写 `deletedAt` + 吊销会话,从列表隐藏,可恢复(见 §6.4)
- **没有物理删除入口**:物理删会级联清掉 enrollments / orders / certificates 等十几张外键表,数据不可逆,所以后台不提供
- 也不能停用当前登录账号自己,也不能停用最后一个在任 admin

---

## 7. 黑客松管理

使用桌面浏览器打开「管理后台 → 黑客松管理」（`/admin/hackathons`）。

### 7.1 列表与入口

| 入口 | 用途 |
| --- | --- |
| 编辑活动 · `/admin/hackathons/:id` | 配置基础信息、报名表、作品设置和邀请设置 |
| 活动管理 · `/admin/hackathons/:id/people` | 查看报名人员、邀请统计和参赛作品 |

### 7.2 创建与配置活动

1. 点「创建黑客松」，填写标题、活动介绍、开始与结束时间。选择线上、线下或线上加线下，按需填写地点、比赛规则和奖项。
2. 报名截止可选，留空时使用活动结束时间。作品截止在「作品设置」中单独设置，留空时也使用活动结束时间。通过流程状态控制活动阶段。
3. 在活动介绍区可排版标题、列表、链接和图片地址，预览后保存。可导入 `.md` 或 `.txt` 文稿。
4. 横版海报用于列表，竖版用于详情等场景。上传后可按横版 16:10 或竖版 3:4 裁剪并调整保留区域。首页可同时推荐多场活动，启用「在首页精选展示」并设置排序，数字越小越靠前。
5. 在「报名表」选择站内表单或外部报名。站内支持文本、多行、单选、多选、数字、URL 和私有文件。站内提交成功即为已报名；外部报名结果由外部平台管理。
6. 在「作品设置」启用作品提交，设置截止时间、材料要求。标题和作品介绍固定必填，演示链接、代码仓库、视频链接、网盘材料可独立设置展示和必填。材料要求在正式提交时校验。历史附件仍可按权限下载。

### 7.3 邀请设置与数据核对

在「邀请设置」开启邀请并保存。站内报名表自动提供选填推荐码。用专属链接或微信邀请文案分享时，字段和链接使用同一个推荐码。外部报名活动支持普通分享。

- 开启积分奖励后，配置每位好友成功报名奖励的积分和每位邀请人的奖励人数上限。上限为 0 或留空表示不限。
- 首次成功报名记录邀请人，满足奖励条件时一并发放站内积分。重复报名和取消后重报保留首次归因，不重复发奖。
- 「活动管理 → 报名人员」可搜索报名人、查邀请来源和表单快照，下载报名 CSV。邀请人显示「直接报名」表示没有邀请归因。
- 「活动管理 → 邀请统计」按邀请人显示有效报名、已取消人数和已发积分，可查看受邀名单并分别导出汇总、明细。有效报名含已报名与已签到。取消者移出有效人数，已发积分及对应奖励名额保留。
- 线下奖励按活动约定另行核对与发放。按人数发放时用有效报名人数和唯一用户 ID 做核对，按实际积分发放记录核查时以已发积分列为准。

### 7.4 评审

在「活动管理 → 参赛作品」展开作品，查看作品介绍和材料。选「打开网盘下载」到网盘获取文件，按需使用提取码。草稿标为未正式提交，正式作品可打分、填写评语和设置结果。评为获奖时系统为作品提交者签发黑客松证书。作品评审动作记录在审计日志中。

### 7.5 公布结果

获奖者在「我的证书」查看获奖证书，主办方可另行公布结果。当前没有公开获奖榜或领奖页。

### 7.6 删除守卫：报名记录存在时不可删除

取消活动会关闭报名与作品编辑并保留记录。仅无报名、队伍和作品的活动可删除。有历史报名的活动应使用「取消活动」下架。

## 8. 徽章管理

`/admin/badges` — 徽章 CRUD。

### 8.1 列表

- 徽章图标
- 名称
- 描述
- 解锁条件(规则表达式)
- 已解锁人数
- 状态
- 操作

### 8.2 徽章类型

- **课程徽章**:绑定特定课程,完成课程解锁
- **学位徽章**:绑定特定学位,完成解锁
- **黑客松徽章**:绑定特定黑客松,完赛/获奖解锁
- **成就徽章**:基于条件(连续学习 N 天 / 累计 X 积分 / 解锁 5 门课等)

### 8.3 解锁条件(规则 DSL)— v1.1.0 升级

**两种模式**:
- **简单模式**:`criteriaType` + `criteriaValue`(单条件,默认值 = 1)
- **嵌套模式**:`criteriaJson` JSON 字段(AND / OR / NOT 组合,优先级高)

**嵌套规则 shape**:

```json
{
  "op": "and",
  "rules": [
    { "type": "lessons_completed", "value": 3 },
    {
      "op": "or",
      "rules": [
        { "type": "streak_days", "value": 7 },
        { "type": "points_reached", "value": 100 }
      ]
    }
  ]
}
```

**叶子节点**:`{ type: BadgeCriteriaType, value?: number }`(`value` 缺省 = 1)

**支持的规则类型**:
- `course_completed` — 累计完成 N 门课
- `lessons_completed` — 累计完成 N 课时
- `streak_days` — 连续学习 N 天
- `first_enrollment` — 首次报名(任何课程)
- `practice_completed` — 完成 N 次实践项目
- `points_reached` — 积分 ≥ N

**组合操作符**:
- `and` — 所有子规则都通过
- `or` — 任一子规则通过
- `not` — 所有子规则都不通过

**评估函数**:`BadgesService.evaluateCriteria(criteriaJson, userStats)`
返回 `{ passed, current, target }`,给徽章墙进度条用。

**UI 编辑**:在 `AdminBadgesPage` 表单顶部开启「高级 · 嵌套条件 DSL」开关,出现 RuleBuilder 树状编辑器
(组合 / 叶子互转、加/删子规则、深度缩进)。

### 8.4 创建徽章

- 图标(上传 PNG / SVG,推荐 200×200)
- 名称 / 描述
- 规则 DSL(可点「测试」按钮验证规则)
- 解锁时积分奖励
- 状态(草稿 / 启用)

---

## 9. 企业咨询 (Enterprise Inquiries)

`/admin/enterprise` — 企业培训咨询表的管理后台。

### 9.1 列表

- 提交时间
- 公司名
- 联系人 / 职位
- 团队规模
- 培训主题(multi-select)
- 联系方式
- 状态(新提交 / 已联系 / 已报价 / 已成交 / 已放弃)
- 操作

### 9.2 处理流程

```
新提交(自动)
    ↓
BD 认领 → 状态「已联系」
    ↓
需求沟通(邮件/电话) → 状态「已报价」
    ↓
签约 → 状态「已成交」
    ↓
    或 拒绝 → 状态「已放弃」(填原因)
```

### 9.3 详情

每条咨询可看:
- 完整表单内容
- 联系历史(沟通记录,BD 手动添加)
- 内部备注(仅 admin 可见)
- 关联订单(签约后,自动建一个 enterprise 订单)

### 9.4 统计

- 本月新咨询数
- 转化率(咨询 → 签约)
- 平均成交周期
- Top 行业

---

## 10. 评价管理(Admin Reviews)— v1.1.0 新增

入口:`/admin/reviews` · API:`GET /api/v1/reviews` / `DELETE /api/v1/reviews/:id`

**功能**:
- 全站评价列表,4 维过滤(评分 / courseId / 仅已删 / 时间)
- 一键软删(合规留痕:content → `[已删除]`, userId 保留审计)
- 评分分布(1-5 星)、helpful 数、用户/课程上下文

**典型场景**:
- 用户投诉某评价违规 → 在「仅显示已删」tab 关闭前先核对 → 软删
- 找出全站 1 星评价 → 按 rating=1 过滤 → 排查问题

---

## 11. 审计日志(Audit Logs)— v1.1.0 新增

入口:`/admin/audit` · API:`GET /api/v1/audit-logs`

**功能**:
- 4 tab 过滤:全部 / 订单(`entity=Order`) / 评价(`entity=Review`) / 课程(`entity=Course`)
- 按 userId / action 关键字过滤
- 分页(默认 20 / 页)
- details 字段以 JSON 展示

**典型场景**:
- 用户反馈订单异常 → audit tab 选「订单」,输入 userId,查 `order.create` / `order.refund` 流
- 找出最近所有 `chapter.reorder` 操作(action 关键字过滤)

> 后端 `AuditLogService.log()` 已在所有 admin 写操作埋点(course / chapter / lesson / review / order)。

---

## 12. 系统设置(已上线)

入口:`/admin/settings` — 白标 / CMS 配置台,13 个 tab,全部直连后端 CMS 接口(`/api/v1/admin/cms/*` 与 `/api/v1/cms/*`),没有 mock。

| tab | 能改什么 |
| --- | --- |
| **全局设置** | `site_settings` / `app_settings` 键值对(站点名、Logo、主题色等),支持新增 / 改值 / 删除 |
| **页面文案** | 各页面标题、副标题、按钮文案 |
| **枚举** | 枚举值的多语言标签、颜色、图标、排序 |
| **行业** | 行业标签配置 |
| **学员故事** | 首页证言 / 学员故事 |
| **企业方法** | 企业培训页的方法论文案 |
| **快捷 Prompt** | 平台内置快捷提示词 |
| **课程分类** | 课程分类配置 |
| **热门搜索 / 关键词** | 搜索页热门词 |
| **Auth Providers** | 登录方式的展示名 / 图标 / 是否启用 |
| **导航 / Footer** | 顶部导航与页脚链接 |
| **i18n 通用文案** | 通用多语言文案 |
| **日期格式** | 日期展示格式 |

> 源码零硬编码:改文案 / 枚举 / 导航 / 品牌色不用改代码。规格见 [`docs/features/white-label-cms.md`](./features/white-label-cms.md)。
> 这里**没有支付通道配置**——当前没有接入任何真实支付通道,付费走「联系顾问购买」的人工路径。

---

## 13. 审核工作流

### 13.1 课程审核(草稿 → 发布)

1. 草稿创建(从 URL 导入 / 手动)
2. admin 填写完整信息
3. admin 自审(看预览,跑一遍流程)
4. 切到 `publish` tab → 将状态切为 `published`（前台立即可见）

> 当前版本：没有单独的 `pending_review` 状态，所有 `admin` 自审后即可直接发布。

### 13.2 评论 / 评价审核

(规划中)用户提交课程评价后,先进 pending 状态,admin 审核通过才公开。

### 13.3 黑客松作品审核

已正式提交的作品可在「活动管理 → 参赛作品」评审，具体操作见第 7 章。

---

## 14. 数据导入 / 导出

### 14.1 导出

**账户与订单**：`/admin/users` 顶部没有「导出」,订单也没有后台页面(`/admin/orders` 路由不存在)。

黑客松管理员可从活动管理页导出报名名单、邀请汇总与邀请明细。

账户与订单取数方式：
- 用户列表:调 `GET /api/v1/users`(admin 权限,支持按 role 过滤)
- 订单:没有后台订单列表接口,`GET /api/v1/orders/:id` 只能查本人订单(他人订单一律 404),批量对账要走只读库查询

### 14.2 批量导入

- 用户:CSV 格式(邮箱 / 昵称 / 角色),可批量授权课程
- 课程:暂无批量导入(从 URL 导入见 §4.4)

### 14.3 数据备份

(运维侧,不在后台)每日 MySQL 全量备份 + 异地存储,保留 30 天。

---

## 15. 常见任务清单

### 15.1 我是新人 admin,今天该做什么?

1. 看 `/admin/dashboard` 看板,了解平台状态
2. 检查「待审草稿」处理 P1 阶段从 URL 导入的课程
3. 检查「企业咨询」回复新提交
4. 检查「黑客松」状态,确认时间正常推进
5. 查「用户」异常账号(被举报 / 异常登录)

### 15.2 用户反馈「证书没拿到」

1. `/admin/users` 搜用户邮箱
2. 进用户详情,看 enrollments 表
3. 确认该用户所有课时 `progress = 100%`
4. 看「证书」tab,有证书 → 让用户重试;无证书 → 看订单 / 课程状态
5. 若课程状态正常但证书未签发 → 手动 `INSERT INTO certificates ...`(临时方案,Phase 2+ 上 UI 按钮)

### 15.3 用户反馈「付款成功但课程没开通」

1. 生产环境未开放自助支付（见 [`docs/features/payments-and-orders.md`](./features/payments-and-orders.md)）；正常购买路径是在 `/admin/enterprise` 跟进企业咨询工单后人工开通
2. 如确需核对或补开：后台没有 `/admin/orders` 订单列表页，可让用户提供订单号，或在 `/admin/users` 抽屉查看该用户的「订单」记录
3. 在 `/admin/users` 用户抽屉「授权课程与学位」直接使用 **「授权课程」**（`POST /api/v1/users/:id/grant-course`）或 **「开通学位」**（`POST /api/v1/users/:id/grant-degree`）发放 `direct` 授权
4. 通知用户已开通

### 15.4 黑客松时间要改

1. 在 `/admin/hackathons` 打开对应黑客松的 `basic` 页签修改时间并保存
2. 在详情或公告入口向已报名学员发布时间变更通知

### 15.5 撤下违规课程

1. 在 `/admin/courses` 打开对应课程的 `publish` tab → 状态切为「已下架」（`archived`）
2. 已有报名学员保留既有授权记录（仅隐藏公开列表/新报名入口）
3. 如有需要，另行通知学员

### 15.6 给某用户手动开通学位

**已有 UI 按钮**：在 `/admin/users` 用户抽屉「授权课程与学位」点 **「开通学位」**，选择学位 ID → 确认 → 调 `POST /api/v1/users/:id/grant-degree { degreeIds }` → 写入学位及旗下关联课程的 `EnrollmentGrant` 与 `enrollments` 记录（仅当关联课程已全部完成时才会同步检查签发学位证书）。

### 15.7 删一条评价

1. 打开 `/admin/reviews`（评价管理，见 §10）
2. 按评分 / `courseId` 定位违规评价 → 执行软删（`DELETE /api/v1/reviews/:id`，正文替换为 `[已删除]`，保留审计）

### 15.8 配置与运维平台 AI (`/admin/ai`)

`/admin/ai`（侧栏「AI 配置」）包含 **5 个页签**（`AdminAiPage.tsx`）：

| 页签 | 用途 |
| --- | --- |
| **配置** | 配置 OpenAI-compatible / Anthropic / Gemini / Ollama 服务（Base URL / Model / API Key），加密保存后必须点 **Verify** 真实调用验证，只有 **Verified + Active** 的配置才会生效（列表 Key 仅展示末 4 位） |
| **运行开关** | 查看/切换数据库级 CAS Kill Switch（停用个人 AI 课程、仅停用平台预算但不影响 BYOK） |
| **指标** | 聚合监控队列深度/延迟、最老任务、失败/重试/stranded、Provider 错误及当日结算/预留成本 |
| **DLQ** | 查看最终失败任务元数据，并对 `retryable=true` 的任务执行带审计的安全重放 |
| **告警** | 查看告警规则与状态，并可手动触发 `POST /api/v1/admin/ai-operations/alerts/evaluate` |

---

## 附录:安全 checklist

## AI 自建课程运维

- 环境开关 `AI_PERSONAL_COURSES_ENABLED=false` 是首要 kill switch；关闭后独立 Worker 不消费已有 Redis 任务，Runner 也会 fail-closed，绝不发起新的 Provider 调用。API 中 deadline janitor 与 lease reconciliation 仍继续运行，只负责对历史 in-flight 请求做保守结算、释放 lease，不会重新入队。数据库运行时控制可进一步停用个人课程或仅停用平台 Provider 预算。关闭后已有公开课程和主站 readiness 不受影响；Worker 未写 heartbeat 是此状态下的预期行为，Compose healthcheck 会按 disabled 处理。
- 独立 `migration` 一次性任务成功后，API 与 `ai-worker` 才启动；API 容器不得运行迁移，Worker 也不得加载 HTTP controller。
- `GET /api/v1/health/ai-worker` 单独反映 Redis heartbeat。它故障时告警并排查 Worker，但不得让主 `/health/ready` 摘除整个站点。
- 管理员指标规范路径为 `GET /api/v1/admin/ai-course-metrics`（兼容路径 `/api/v1/admin/ai-operations/metrics`）；`GET /api/v1/admin/ai-operations/dlq` 查看最终失败元数据；`POST .../dlq/:jobId/replay` 通过原预算与幂等逻辑创建新执行；`POST .../alerts/evaluate` 手动评估告警。指标包含 queue depth/lag、最老任务、最终失败、重试、stranded、Provider 错误和当天结算/预留成本。所有接口均要求 admin JWT，且不返回 prompt/正文/答案。
- 生产启用功能时必须配置 `AI_OPS_ALERT_WEBHOOK`（仅 HTTPS；旧名 `AI_OPERATIONS_ALERT_WEBHOOK_URL` 仅兼容）才能投递聚合告警；`AI_OPERATIONS_ALERT_COOLDOWN_MS` 默认 900000，Redis `NX/PX` 冷却键避免重复风暴。固定告警包括 5 分钟 Provider 失败率大于 10%（且至少 10 个样本）、Worker heartbeat 超过 60 秒，以及平台预算达到 80%/100%；队列深度、最老任务和 stranded 也会触发告警。

排障顺序：先查 Worker heartbeat，再查 metrics 的 pending/queued/stranded，随后核对 Redis、Provider 和预算开关。最终失败进入数据库持久化 DLQ；只对 `retryable=true` 的任务重放，不直接改数据库状态。紧急回滚先关闭功能开关、保留数据库和队列证据，再回滚兼容的应用镜像；不要回滚已执行的前向迁移或删除 Redis/MySQL volume。

运行时开关使用管理员 API，所有修改都需要先 GET 获取最新 `updatedAt`，再以 `expectedUpdatedAt` 做 CAS，冲突返回 `409 AI_RUNTIME_CONTROL_STALE`：

- `GET /api/v1/admin/ai-operations/runtime-control`：读取当前状态。
- `PATCH /api/v1/admin/ai-operations/runtime-control/personal-courses`：`{"disabled":true,"reason":"事故说明","expectedUpdatedAt":"..."}` 人工关闭全部个人课程；恢复时传 `disabled:false`。
- `PATCH /api/v1/admin/ai-operations/runtime-control/platform-budget`：只关闭/恢复平台 Provider 预算，绝不关闭 BYOK。

CAS 变更、脱敏管理员审计日志与更新后返回值在同一数据库事务提交；审计失败时开关变更也会完整回滚。平台预算达到 100% 时仍只自动关闭 platform budget；人工 personal kill switch 才会关闭全部 Provider 来源。公共 `GET /api/v1/ai-personal-courses/capabilities` 只返回有效 `enabled` 布尔值，供 Web 隐藏入口，不暴露预算、Provider 或事故原因。

- [ ] 每周检查 admin 列表,清退离职人员
- [ ] 每月 review 审计日志(`/admin/audit`)
- [ ] 不在前端 bundle 或业务配置文件写 AI Provider Key / STRIPE_SECRET_KEY
- [ ] 操作前看 URL 二次确认
- [ ] 删数据前先备份(联系运维/数据库管理员)
- [ ] 客服场景避免直接「重置密码」,引导用户自助

---

**文档版本**：v1.12.0 开发版 · 2026-11-29
