# 内容与白标管理 · Admin Content & CMS

> 角色：管理员（`UserRole.admin`） · 入口：`/admin/courses` · 目标：建课程、编排章节课时、配学位与讲师、维护站点文案与白标

---

## 旅程概览

内容管理的台面分散在 4 个后台页面 + 1 个 CMS 页：课程、学位、讲师三个是业务实体页，分类/白标等是 CMS 配置。`/admin/settings` 的 14 个 tab 是文案层白标的唯一入口。

> **访问前提（桌面端）**：整个 `/admin/*` 由 `AdminLayout` 包裹，**视口宽度 < 768px（`< md`）时只渲染 `MobileBlocked` 拦截页**（标题「请用桌面访问」+「复制当前链接到桌面浏览器」按钮），后台内容被 `hidden md:block` 隐藏（`apps/web/src/features/admin/AdminLayout.tsx:48-49`、`apps/web/src/components/MobileBlocked.tsx:48-72`）。在手机 / 小平板上按本文档找不到入口是**设计如此**，请用桌面浏览器访问。

| 阶段 | 界面入口 | 后端动作 | 承载页面 |
| --- | --- | --- | --- |
| 1. 课程主体 | `/admin/courses` → 基本信息 | `POST/PATCH /api/v1/courses` | AdminCoursesPage |
| 2. 章节与课时 | 同页「课程模块」tab | chapters / lessons / resources CRUD | AdminCoursesPage |
| 3. 讲师挂载 / 实践 / 价格 | 同页三个 tab | `admin/courses/:courseId/instructors` 等 | AdminCoursesPage |
| 4. 上下架 | 同页「发布设置」tab | `PATCH /api/v1/courses/:id` | AdminCoursesPage |
| 5. 学位（学习路径） | `/admin/degrees` | `POST/PATCH /api/v1/degrees`、`/:id/courses` | AdminDegreesPage |
| 6. 讲师资料 | `/admin/instructors` | `admin/instructors` CRUD | AdminInstructorsPage |
| 7. 分类与行业字典 | `/admin/settings` → 课程分类 / 行业 tab | `admin/cms/course-categories`、`/industries` | AdminSettingsPage |
| 8. 白标与站点文案 | `/admin/settings` → 14 tab | `admin/cms/site-settings`、`app-settings` 等 | AdminSettingsPage |

## 1. 课程主体

**用户目标**：把一门课的基本信息立起来。

**操作步骤**：1) 打开 `/admin/courses`，在列表上方新建课程；2) 填标题、描述、难度、时长、缩略图；3) 在行业/分类下拉里选归属（`apps/web/src/features/admin/AdminCoursesPage.tsx:818-822`）。

**用户看到什么**：编辑头显示课程 ID 与「已发布 / 未发布」圆点徽章，右侧有「查看公开页」外链（`AdminCoursesPage.tsx:2197-2229`）。课程编辑区是 6 个 tab：基本信息、讲师挂载、课程模块（带「N 个模块」计数）、实践项目、价格 / 试看、发布设置（`AdminCoursesPage.tsx:2170-2177`）。

**背后发生**：`coursesAdminApi` 系列读写课程主记录。

**失败/降级态**：行业/分类下拉的数据来自 CMS admin 接口（`AdminCoursesPage.tsx:673`），CMS 里没建过分类时该下拉为空。

## 2. 章节与课时

**用户目标**：把课程拆成模块与课时，挂上资源。

**操作步骤**：切到「课程模块」tab，左侧是模块树，点模块下的课时在右侧编辑元数据，底部「+ 添加课时」；模块上方有「新模块标题」输入框与「+ 模块」按钮（`AdminCoursesPage.tsx:1066-1088`、`1131-1141`、`1218`）。

**用户看到什么**：底部一行统计「共 N 个模块 · M 个课时」（`AdminCoursesPage.tsx:1162`）；未选中课时时右侧显示「点击左侧课时查看 / 编辑元数据」（`AdminCoursesPage.tsx:1199`）。窄屏下模块树收起为「模块 (N)」按钮（`AdminCoursesPage.tsx:1167-1175`）。

**背后发生**：`GET/POST/PATCH/DELETE /chapters` + `/lessons` + `/resources`，资源是课时级模型（`AdminCoursesPage.tsx:12-19`）。

**失败/降级态**：删模块用原生 `confirm` 二次确认，文案写明「将级联软删其下 N 个课时」（`AdminCoursesPage.tsx:1119`）；课时编辑区未选中时是空提示而不是表单。

## 3. 讲师挂载 / 实践项目 / 价格试看

**用户目标**：给课配讲师、实践与售卖策略。

**操作步骤**：切「讲师挂载」tab 添加讲师并指定主讲师（`AdminCoursesPage.tsx:1886`）；「实践项目」tab 配实践（`AdminCoursesPage.tsx:1550`）；「价格 / 试看」tab 配价格（`AdminCoursesPage.tsx:1764`）。

**用户看到什么**：挂载行有「讲师 / 导师」角色选择与「主讲师」标记（`AdminCoursesPage.tsx:1890`、`2030`）。

**背后发生**：`admin/courses/:courseId/instructors` 的 POST / DELETE / PUT 整组同步（`apps/api/src/modules/instructors/instructors.controller.ts:119-155`）。

**失败/降级态**：同一 `(courseId, role)` 最多一个 `isPrimary=true`，由 service 强制（`prisma/schema.prisma:419-420`）。

## 4. 上下架

**用户目标**：决定课是否对外可见。

**操作步骤**：切到「发布设置」tab，拨动「上下架状态」开关，点「发布课程 / 下架课程」（`AdminCoursesPage.tsx:2078-2128`）。

**用户看到什么**：开关旁写「课程已发布，正在招生中」或「课程未发布，只有内部可见」（`AdminCoursesPage.tsx:2103`）；保存后弹原生 `alert('已发布')`（`AdminCoursesPage.tsx:2092`），与后台其它位置的 toast 风格不一致。

**背后发生**：`PATCH /api/v1/courses/:id`，写 `status: 'published' | 'unpublished'`。

**失败/降级态**：发布是整门课一刀切，没有按模块/课时粒度的预览开关。

## 5. 学位（学习路径）

**用户目标**：把若干门课编排成一条学习路径。

**操作步骤**：打开 `/admin/degrees`，新建或编辑学位，填标题、描述、学习收获、价格、成本类型（免费/付费/公益）、图标、缩略图，再勾选课程并排序（`apps/web/src/features/admin/AdminDegreesPage.tsx:112-123`、`170-171`）。

**用户看到什么**：列表有课程数列（`AdminDegreesPage.tsx:477`）；成本类型下拉三项：免费、付费、公益（`AdminDegreesPage.tsx:302-304`）。

**背后发生**：`POST /api/v1/degrees`、`PATCH /api/v1/degrees/:id`、`POST /api/v1/degrees/:id/courses`（一次提交 `{courseId, orderIndex}` 列表）（`AdminDegreesPage.tsx:154`、`162`、`170-171`）。

**失败/降级态**：可勾选的课程只来自 `GET /api/v1/courses?status=published`（`AdminDegreesPage.tsx:89`）—— 未发布的课无法被排进学位。

## 6. 讲师资料

**用户目标**：维护讲师档案、专长字典与排序。

**操作步骤**：`/admin/instructors` 新建/编辑讲师，维护「基本信息 / 头衔公司 / 一句话简介长 bio / 社交链接 / 专长 / 发布状态」六段（`apps/web/src/features/admin/AdminInstructorsPage.tsx:526-670`）；专长字典在同一页的独立面板增删改（`AdminInstructorsPage.tsx:796`、`811`、`825`）。

**用户看到什么**：列表行有「前台预览」「编辑」「删除」（`AdminInstructorsPage.tsx:409-425`）；软删弹窗标题「软删讲师」（`AdminInstructorsPage.tsx:459`）。

**背后发生**：`admin/instructors` CRUD + `POST /reorder`（`apps/api/src/modules/instructors/instructors.controller.ts:72-108`）、`admin/instructors/expertises`（`apps/api/src/modules/instructors/expertises.controller.ts:44-73`）。

**失败/降级态**：删除专长会级联删关联 link（`expertises.controller.ts:72`）；讲师软删会解除所有课程挂载（`instructors.controller.ts:100`）。

## 7. 分类与行业字典

**用户目标**：维护课程分类与行业选项。

**操作步骤**：`/admin/settings` → 「课程分类」tab 或「行业」tab，表格里增删改，字段是 key / label / labelEn / orderIndex。

**用户看到什么**：分类行的字段定义在 `AdminSettingsPage.tsx:148`、`1536-1541`；行业行有 id / name / label（`AdminSettingsPage.tsx:1497-1499`）。

**背后发生**：`admin/cms/course-categories`、`admin/cms/industries` 的 GET / POST / PATCH / DELETE（`apps/api/src/modules/cms/cms-admin.controller.ts:295-318`、`399-420`）；公开读在 `GET /api/v1/course-categories`（`apps/api/src/modules/cms/cms-content.controller.ts:68`）。

**失败/降级态**：字典与课程是引用关系，删字典后已引用它的课程留下的 `categoryId` 不会在前台被解释为「未知分类」以外的任何东西。

## 8. 白标与站点文案（14 tab）

在桌面端打开「首页与发现」，添加一条公开内容，填写类型、标题、介绍与 HTTPS 或站内公开链接。用相同主题关联多条内容。黑客松请在「黑客松管理」中发布。分享会和工作坊等选择「近期活动」。活动时间按本机时区填写，保存时转为 UTC。置顶一个项目，点击「发布到前台」后检查发现页、分类页与搜索结果。移除内容后需再次发布才生效。榜单和合作机会需核实来源、授权和截止时间。

**用户目标**：改站点文案、导航、页脚、枚举翻译、认证入口展示。

**操作步骤**：`/admin/settings`，顶部一排 14 个 tab（`apps/web/src/features/admin/AdminSettingsPage.tsx:140-153`）：全局设置、首页与发现、页面文案、枚举、行业、学员故事、企业方法、快捷 Prompt、课程分类、热门搜索/关键词、Auth Providers、导航 / Footer、i18n 通用文案、日期格式。

**用户看到什么**：页面副标写「统一管理站点文案、导航、页脚与枚举配置。编辑保存后，前台页面会自动生效」（`AdminSettingsPage.tsx:166-168`）。「全局设置」tab 同时拉 `site_settings` 与 `app_settings` 两张表并分别保存（`AdminSettingsPage.tsx:197-222`）。

**背后发生**：写接口是 `admin/cms/site-settings`（GET / POST / PATCH / DELETE 按 key）与 `admin/cms/app-settings`（`apps/api/src/modules/cms/cms-admin.controller.ts:101-135`、`221-254`）；公开读在 `GET /api/v1/site-settings` 等（`apps/api/src/modules/cms/cms.module.ts:5-8`）。

**失败/降级态**：前台读 CMS 有 5 分钟 `staleTime`（`apps/web/src/lib/cms.ts:31`、`43`），保存后前台不会立刻变。白标目前是文案级的：`site_settings` 种子覆盖 `brand.*`（hero / footer / auth）、`nav.top_items`、`footer.columns`、`meta.*`，没有 logo、主色、主题或域名级配置（`apps/api/prisma/seed-cms.ts:242-263`）。

## 断点与缺口

| 断点 | 类型 | 证据(file:line) | 当前表现 |
| --- | --- | --- | --- |
| 课程编辑状态不进 URL，无法分享 | 路由缺失 | `apps/web/src/features/admin/AdminCoursesPage.tsx:2286-2309` | 编辑器改成 inline state；直接用旧式 `?tab=info&id=…` 打开会被转成 inline 并清空参数，不能作为可分享链接 |
| `/admin/cms` 只是重定向 | 入口改名 | `apps/web/src/router.tsx:139` | 旧地址 `/admin/cms` 被 `Navigate` 到 `/admin/settings`，CMS 没有独立页面 |
| `/admin/audit-logs` 被重定向 | 入口改名 | `apps/web/src/router.tsx:138` | 旧审计日志地址自动跳 `/admin/audit`，无失效页 |
| 分类字典与课程解绑后无解释 | 数据一致性 | `apps/api/src/modules/cms/cms-admin.controller.ts:417` | 删除分类不清理课程上的 `categoryId` 引用，课程列表该列会出现悬空 id |
| 上下架反馈用原生 alert | 交互不一致 | `apps/web/src/features/admin/AdminCoursesPage.tsx:2092` | 同一后台其余位置用 toast 封装，这里弹浏览器原生弹窗 |
| 发布无预览与灰度 | 能力缺失 | `apps/web/src/features/admin/AdminCoursesPage.tsx:2078-2136` | 只能整门课 publish / unpublished，没有模块级预览开关 |
| CMS 生效有 5 分钟延迟 | 降级延迟 | `apps/web/src/lib/cms.ts:31`、`43` | 保存成功后前台最长 5 分钟才读到新文案；无「立即生效」按钮 |
| 白标只到文案层 | 能力边界 | `apps/api/prisma/seed-cms.ts:242-263` | `site_settings` 无 logo / 主色 / 主题 / 域名键，不能整体换品牌皮肤 |

> **近期收口**：[白标与 CMS 功能规格](../features/white-label-cms.md)已落地；CMS 写路径字段映射已收口到 `cms-content.mapper.ts`；非 admin 访问 `/admin/*` 已改为跳转 `/403` `ForbiddenPage`（`AuthProvider.tsx:309-311`）。

## 相关文档

- 功能域：[白标与 CMS](../features/white-label-cms.md)
- 功能域：[管理后台](../features/admin-console.md)
- 旅程索引：[用户旅程 README](./README.md)

## 黑客松图文编辑

打开「黑客松管理」，点击赛事标题。可在「基础信息」编辑赛事介绍、比赛规则和奖项说明，在「作品设置」编辑作品提交要求，在「邀请设置」编辑奖励说明，在「评委与赞助商」编辑评委简介。保存赛事后，可在「赛事公告」发布、置顶或编辑公告。公告保存后随公开赛事展示。

在正文中选中文字后使用工具栏加粗或插入链接。插图可填写 HTTPS 地址或站内图片路径，也可以上传、粘贴或拖入单张 8 MB 以内的 JPG、PNG、WebP 图片。图片上传后即可通过公开链接访问，即使尚未保存正文也不要上传私人材料。编辑图片标记方括号中的文字可调整替代说明。可导入 .md 或 .txt 文稿追加到正文。点击「预览」确认排版，再保存当前设置。

作品介绍和评语可插入图片链接，不提供公开上传入口。作品材料仍使用网盘共享链接。

## 从 Word 发布近期活动

管理员在桌面端打开「近期活动 → 发布活动」或「后台 → 活动管理」。将 Word 的正文复制到「活动正文」，或点击「导入 Word / 文稿」选择 .docx 文件。导入会填充空白标题和介绍，保留手工编辑过的内容。核对活动时间，按需填写活动或报名链接。点击「预览」检查图片与顺序，再点「确认发布」。没有外部链接时，读者也可以通过列表打开站内详情。移除后原详情地址停止展示。比赛仍在「黑客松管理」创建。

- 上传文稿会追加到原文，粘贴则插入光标处或替换选区。支持 .docx、UTF-8 编码的 .md 和 .txt。旧的 .doc 文件请先另存为 .docx。
- 文稿只在浏览器解析。Word 导入保留常见标题、段落、强调、列表、链接和简单表格。浮动图、文本框、复杂分栏、合并单元格等可能需要手工校对。
- Word 文档上限 20 MB，单次最多 24 张图片，单张不超过 8 MB，合计不超过 32 MB。公开编辑器会把 PNG、JPEG、WebP 内嵌图上传为公开图片，取消发布后图片地址仍可能有效。剪贴板未携带图片数据时，正文会标注「待补图」，请改用原始 .docx 或手动补图。
- 发现各栏目、课程描述、课时、实践项目、学习路径、讲师简介与黑客松图文使用相同的编辑器。作品介绍、评语和普通文本编辑不自动上传内嵌图片。纯文本框会保留文字并标注缺图位置。
- 发现条目最多 60 条，整组配置不超过 768 KB。公开列表仅加载摘要，图文由详情页按需读取。既有无正文条目仍跳转到原地址。
