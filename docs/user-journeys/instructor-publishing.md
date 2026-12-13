# 讲师内容发布 · Instructor Publishing Journey

> 角色：`UserRole.instructor` · 入口：`/instructors`（公开讲师墙） · 目标：以讲师身份发布与维护自己的课程内容

---

## 旅程概览

这条旅程的现状与目标态差距最大：角色枚举里有 `instructor`，但没有任何一处接口或页面把这个角色当成「内容作者」来用。讲师实体（`instructors` 表）是一张不挂 `User` 的独立表，只能由管理员在后台维护。

| 阶段 | 界面入口 | 后端动作 | 角色 |
| --- | --- | --- | --- |
| 1. 取得讲师身份 | `/admin/users` 改用户角色 | `PATCH /api/v1/users/:id` | admin |
| 2. 讲师登录后落点 | `/dashboard`（与学员同一工作台） | `GET /api/v1/users/me` | instructor |
| 3. 讲师被发现 | `/instructors`、`/instructors/:slug` | `GET /api/v1/instructors`、`/:slug` | 游客 / 学员 |
| 4. 讲师资料维护 | `/admin/instructors` | `admin/instructors` CRUD | admin |
| 5. 讲师与课程挂载 | `/admin/courses` → 讲师挂载 tab | `admin/courses/:courseId/instructors` | admin |

## 1. 取得讲师身份

**用户目标**：从学员变成讲师。

**操作步骤**：管理员在 `/admin/users` 打开某个用户详情，改角色下拉为「讲师」并保存（`apps/web/src/features/admin/AdminUsersPage.tsx:172-176`）。

**用户看到什么**：用户列表每行带角色徽章，角色下拉提供 student / instructor / admin 三项（`AdminUsersPage.tsx:58`、`378`）；保存成功弹「角色已更新」。

**背后发生**：`PATCH /api/v1/users/:id`，`@Roles(admin, student, instructor)`（`apps/api/src/modules/users/users.controller.ts:92-96`）。

**失败/降级态**：这条端点允许学员改自己的用户记录 —— 角色字段由 DTO 约束，但普通用户改自己其他字段时同样命中该端点，非 admin 看不到也改不了别人的角色（`users.controller.ts:67-69,108-110` 要求 admin）。

## 2. 讲师登录后落点

**用户目标**：进入一个属于自己的工作台。

**操作步骤**：用 `instructor` 账号登录，落在 `/dashboard`（`apps/web/src/router.tsx:180-193`）。

**用户看到什么**：三栏学习工作台 —— 我的课程、学习路径、进度。与 `student` 角色看到的完全一致，没有任何讲师专属面板、课程编辑器或投稿入口。

**背后发生**：`GET /api/v1/users/me`，`@Roles(admin, student, instructor)`（`users.controller.ts:36-38`）。

**失败/降级态**：全仓 `Roles(UserRole.instructor` 没有任何独立命中 —— `instructor` 只作为 `student` 的同级枚举值出现在多角色白名单里，没有任何一条接口写「仅讲师可访问」。

## 3. 讲师被发现

**用户目标**：学员找到讲师、看他的课程。

**操作步骤**：1) 打开 `/instructors`（`apps/web/src/router.tsx:110`）；2) 搜索或按专长筛选（`apps/web/src/features/instructors/InstructorListPage.tsx:74-82`）；3) 进 `/instructors/:slug`（`apps/web/src/router.tsx:111`）。

**用户看到什么**：页面标题「讲师 · OpenGravity」，副标「来自一线的 AI / 云 / 安全 / 产品 讲师」，底部显示「共 N 位讲师」（`InstructorListPage.tsx:110-111`、`204`）；每张卡显示专长标签与「N 门课程」（`InstructorListPage.tsx:321`）。详情页还会展示该讲师的课程数聚合统计（`apps/web/src/features/instructors/InstructorDetailPage.tsx:20`）。

**背后发生**：`GET /api/v1/instructors` 与 `GET /api/v1/instructors/:slug`，前台强制只返回 `publishedAt` 非空的记录，且通过 `stripPrivateFields` 剔除 `contactEmail` 与 `notes`（`apps/api/src/modules/instructors/instructors.controller.ts:39-50`、`apps/api/src/modules/instructors/instructors.service.ts:105-112,118-125`）。

**失败/降级态**：加载失败显示「无法加载讲师列表」（`InstructorListPage.tsx:211`）；搜不到显示「没有匹配的讲师」并提示清除筛选（`InstructorListPage.tsx:218-219`）。

## 4. 讲师资料维护（只能管理员做）

**用户目标**：改自己的头衔、简介、头像、专长、发布状态。

**操作步骤**：管理员打开 `/admin/instructors`（`apps/web/src/router.tsx:129`），在表单里维护。

**用户看到什么**：表单分「基本信息」「头衔 / 公司」「一句话简介 / 长 bio」「社交链接」「专长 (N / M)」「发布状态」几段（`apps/web/src/features/admin/AdminInstructorsPage.tsx:526`、`553`、`580`、`613`、`640`、`670`）；列表行有「前台预览」「编辑」「删除」三个动作（`AdminInstructorsPage.tsx:409-425`）；专长本身也是可增删改的独立字典（`AdminInstructorsPage.tsx:796`、`811`、`825`）。

**背后发生**：`admin/instructors` 下的 GET / POST / PATCH / DELETE 与 `POST /reorder`（`apps/api/src/modules/instructors/instructors.controller.ts:72-108`），整组 guard 是 `@Roles(UserRole.admin)`（`instructors.controller.ts:64-68`）；专长字典在 `admin/instructors/expertises`（`apps/api/src/modules/instructors/expertises.controller.ts:44-73`）。

**失败/降级态**：删除是软删 —— 置草稿态并解除所有课程挂载（`instructors.controller.ts:100`）。讲师本人无路可走：草稿态的讲师在前台接口查不到，没有「我自己是谁」的查询端点。

## 5. 讲师与课程挂载

**用户目标**：把自己的课挂到讲师名下，并在课程详情页显示为「讲师 / 导师」。

**操作步骤**：管理员在 `/admin/courses` 打开某门课，切到「讲师挂载」tab（`apps/web/src/features/admin/AdminCoursesPage.tsx:2172`），添加并指定主讲师。

**用户看到什么**：挂载行有两个角色选项：「讲师」和「导师」（`AdminCoursesPage.tsx:1890`、`2030`）；课程头显示课程 ID 与「已发布 / 未发布」（`AdminCoursesPage.tsx:2197-2218`）。

**背后发生**：`admin/courses/:courseId/instructors` 的 POST / DELETE / PUT 整组同步（`instructors.controller.ts:119-155`）。挂载关系存在 `course_instructor_links` 表上，字段是 `role`（instructor / mentor）与 `isPrimary`（`prisma/schema.prisma:421-438`）。

**失败/降级态**：同一 `(courseId, role)` 最多一个 `isPrimary=true`，由 service 层强制（`prisma/schema.prisma:419-420`）。

## 目标态与现状差异

| 能力 | 目标态 | 现状 | 证据(file:line) |
| --- | --- | --- | --- |
| 讲师自助发布课程 | 讲师本人建课、写章节、提交发布 | 无任何讲师可见的写接口，全部在 `admin/*` 命名空间 | `apps/api/src/modules/instructors/instructors.controller.ts:64-68` |
| 讲师工作台 | `/instructor` 路由下的课程列表与稿件箱 | 路由表里没有 `/instructor` 任何路径 | `apps/web/src/router.tsx:96-217` |
| 讲师身份与讲师实体绑定 | `instructor` 用户 ↔ `instructors` 表记录一一对应 | `instructors` 表是独立表，注释明写「不挂 User」 | `prisma/schema.prisma:362-363`、`369-414` |
| 讲师自查发布态 | 讲师能看到自己哪几门课已发布、哪几门草稿 | 前台接口只返回 published，admin 接口讲师无权限 | `apps/api/src/modules/instructors/instructors.service.ts:123-127` |
| 讲师维护自己的资料 | 讲师改 bio、头像、专长 | 只能管理员改；`contactEmail` 与 `notes` 只在 admin 端有语义 | `apps/api/src/modules/instructors/instructors.dto.ts:127-136` |

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| `instructor` 角色没有任何专属权限 | 角色悬空 | `prisma/schema.prisma:117-121`、`apps/api/src/modules/users/users.controller.ts:37` | 讲师账号的能力与学员完全一致，只能进学习工作台 |
| 讲师 CRUD 全在 admin 命名空间 | 入口缺失 | `apps/api/src/modules/instructors/instructors.controller.ts:64-68` | 讲师无法自助建档、改资料、调发布态 |
| 讲师实体与用户账号无关联 | 数据断链 | `prisma/schema.prisma:362-363` | `instructors` 表无 `userId`；系统无法判断「哪个登录用户是哪个讲师」 |
| 讲师看不到自己挂了哪些课 | 信息缺失 | `apps/api/src/modules/instructors/instructors.controller.ts:119-155` | 课程挂载接口全部要求 admin，讲师侧无对应查询 |
| `role: 'instructor'` 一词两义 | 概念歧义 | `prisma/schema.prisma:426`、`apps/web/src/features/admin/AdminCoursesPage.tsx:1873` | 用户角色 `instructor` 与课程挂载角色 `instructor`/`mentor` 同名不同表，读代码时容易误判 |

> **近期收口**：Wave 1 已在 `InstructorsService` 增加 `stripPrivateFields` 剔除公开接口中的 `contactEmail` / `notes` 管理员字段（`instructors.service.ts:105-112`），`getStats` 仅统计公开课并 clamp 完读率到 `[0, 1]`（`instructors.service.ts:646-710`），且 `ProfilePage` 已正确显示「讲师」角色徽章（`ProfilePage.tsx:283-284`）。

## 相关文档

- 功能域索引：[功能域文档索引](../features/README.md)
- 旅程索引：[用户旅程 README](./README.md)
