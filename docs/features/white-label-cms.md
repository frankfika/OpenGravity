# 白标与 CMS · White-label & CMS

> 版本 v1.11.0 · 2026-11-27 · 适用代码：`apps/api/src/modules/cms/` · `apps/api/src/modules/site/` · `apps/web/src/features/admin/AdminSettingsPage.tsx` · `apps/web/src/lib/cmsApi.ts`
>
> 一句话定位：把「站点的文案、导航、页脚、枚举标签、翻译表、首页数字」从代码硬编码搬进数据库，让管理员在 `/admin/settings` 一个后台改完，前台公开接口即时生效。

---

## 1. 定位

CMS 是平台的**内容基础设施**，不是一个业务域。它自己不产生业务对象，而是把「站名、hero 文案、导航项、页脚列、行业分类、学员故事、枚举显示名」这些原本写死在前端的东西变成可配置行。

它有两层读面：**公开读**（`CmsConfigController` / `CmsContentController` / `CmsEnumController` / `CmsI18nController`，全部不走 `JwtAuthGuard`）和 **Admin CRUD**（`CmsAdminController`，全部要 admin）。前端通过 `apps/web/src/lib/cms.ts` 的 5 个 hook 消费公开读，通过 `apps/web/src/lib/cmsApi.ts` 的封装函数发请求。

管理员在 `/admin/settings` 的 14 个页签维护配置。「全局设置」管理 `site_settings` 与 `app_settings`，「首页与发现」单独管理公开的 `home.discovery`。两者共用查询，全局保存跳过格式正确的发现内容，避免旧草稿覆盖新发布的内容。

### OpenGravity 发现内容

- 默认品牌为 OpenGravity。可通过 `brand.name`、`brand.global.product_name` 或 `VITE_PUBLIC_PLATFORM_NAME` 定制，原有 SecondPlanet 默认值自动回落。历史证书的签发主体不随站名变化。
- `home.discovery` 是有序数组，最多 60 条。前后台共用 `packages/shared-types/src/discovery.ts`。每项包含类型、标题、简介与公开链接，可选关联主题和截止时间。活动必须提供开始时间，未设截止时到开始时间移出预告。
- 第一个有效项目进入首页，未配置时依次使用热门课程和黑客松入口。相同主题关联项目、榜单、导师、开源联盟、企业和基金。榜单由运营选编，个人草稿和评审内容不会自动公开。
- 黑客松单独从赛事接口读取，遵循原报名窗口。「近期活动」只读已发布且未过期的 event 条目，首页无内容时隐藏这栏。发现内容发布后会刷新当前客户端的站点配置，其他已打开页面按原有缓存策略重新读取。

与 `site/` 的边界：`site/` 不属于 CMS 模块，提供的是**首页对外展示的实时统计数字**（在读学员数、已发布课程数等），跟 CMS 的「静态文案配置」是两回事。

## 2. 角色与权限

| 角色 | 可执行动作 | 明确不可执行 |
| --- | --- | --- |
| 游客 | 读公开 CMS GET（文案、导航、页脚、枚举标签、i18n、首页统计） | 写任何 CMS 表；读 `auth_providers.config`（OAuth client_secret） |
| 学员 | 同学员 | 读 admin CMS 接口；读任何被 `isActive=false` 的行 |
| 讲师 | 同学员 | 同上 |
| 管理员 | 14 个页签的全部读写；写 `site_settings` / `app_settings` / `page_settings` / 枚举 / i18n / 导航 / 页脚等 16 张表 | 通过公开接口读到 `auth_providers` 的 `config` 字段 |

`CmsAdminController` 整体挂 `@Roles(UserRole.admin)` + `JwtAuthGuard` + `RolesGuard`（`apps/api/src/modules/cms/cms-admin.controller.ts:88-91`）。公开读接口一律不挂 guard。

## 3. 能力清单

| 能力 | 说明 | 状态 |
| --- | --- | --- |
| 品牌文案配置 | `site_settings` key-value，公开批量读（`?keys=a,b,c`） | 已上线 |
| 业务规则配置 | `app_settings` key-value，`scope` 区分 global / 等 | 已上线 |
| 页面文案配置 | `page_settings` 按 `page + key` 复合主键 | 已上线 |
| 枚举翻译 | `enum_translations` 复合主键 `(enumType, enumValue, locale)`，含 label / colorClass / icon / sortOrder | 已上线 |
| 日期格式模板 | `date_format_templates` 复合主键 `(scope, locale)` | 已上线 |
| i18n 通用文案 | `i18n_messages` 复合主键 `(key, locale)`，7 个 category | 已上线 |
| top-nav 导航项 | `top_nav_items`，按 `orderIndex` 排序，带 `isActive` | 已上线 |
| footer 列 | `footer_columns`，`links` 是必填 JSON 列 | 已上线 |
| 10 个结构化列表资源 | 行业、企业方法、学员故事、快捷 Prompt、课程分类、热门搜索、热词、Auth Provider | 已上线 |
| 首页统计 | `GET /api/v1/site/stats`：4 个 KPI + 推荐课程 + term 标签 + 进行中黑客松数 | 已上线 |
| 导航 / 页脚路径安全校验 | 拒绝 `javascript:` / `data:` / `vbscript:` / 协议相对 URL | 已上线 |
| JSON 值体积与深度限制 | ≤ 64 KB、嵌套 ≤ 10 层、只允许合法 JSON 类型 | 已上线 |
| **按租户隔离的白标** | 多客户各自一套品牌配置 | **生产未开启** —— 全局单套配置，`scope` 只是分组标记，不是租户隔离 |

## 4. 业务规则

| 规则 | 判定/阈值 | 生效位置 |
| --- | --- | --- |
| 公开列表默认只返 active | `active` 参数缺省 → `{ isActive: true }`；显式传 `false`/`0` 才返回停用行 | `apps/api/src/modules/cms/cms-content.controller.ts:27` |
| Auth Provider 公开读剔除 config | 公开列表 `select` 里**不含** `config`，OAuth secret 不外泄 | `apps/api/src/modules/cms/cms-content.service.ts:382-395` |
| 导航 / 页脚排序 | 按 `orderIndex` 升序 | `apps/api/src/modules/cms/cms-content.service.ts:441` |
| 导航路径白名单 | 只允许 `/` 开头、`http(s)://`、`#`、`mailto:`、`tel:`；拒协议相对 `//` | `apps/api/src/modules/cms/cms-admin.dto.ts:60` |
| JSON 体积上限 | 序列化后 ≤ 64 KB（Prisma MySQL JSON 列上限 65 KB） | `apps/api/src/modules/cms/cms-config.validator.ts:20` |
| JSON 嵌套上限 | ≤ 10 层 | `apps/api/src/modules/cms/cms-config.validator.ts:21` |
| JSON 类型白名单 | 只允许 object / array / string / number / boolean / null；拒 Date / undefined / function / symbol | `apps/api/src/modules/cms/cms-config.validator.ts:30` |
| 必填 JSON 列不收 null | `toPrismaJsonInput` 对 null/undefined 直接 400 而不是让 Prisma 报 500 | `apps/api/src/modules/cms/cms-config.validator.ts:76` |
| 可选 JSON 列语义 | `undefined` → 不写（走 DB default）；`null`/`''` → SQL NULL | `apps/api/src/modules/cms/cms-content.mapper.ts:42` |
| 必填 JSON 列兜底 | `undefined`/`null`/`''` → 空数组，避免 Prisma 报 missing argument | `apps/api/src/modules/cms/cms-content.mapper.ts:54` |
| 字段映射由 mapper 负责 | 写路径统一走 `mapDtoToPrismaData`，DTO 多余字段丢弃 + warn 日志 | `apps/api/src/modules/cms/cms-content.mapper.ts:28` |
| 复合主键路径编码 | `enum-translations/:id` 形如 `enumType:enumValue:locale`，服务端按 `:` 拆 | `apps/api/src/modules/cms/cms-admin.controller.ts:160-175` |
| 复合主键路径编码（页面） | `page-settings/:id` 形如 `page:key` | `apps/api/src/modules/cms/cms-admin.controller.ts:273-286` |
| 枚举排序 | `enumType` → `sortOrder` → `enumValue` | `apps/api/src/modules/cms/cms-enum.service.ts:22` |
| i18n 分类枚举 | 统一收敛为 `I18nCategory`（`common` / `auth` / `course` / `hackathon` / `degree` / `enterprise` / `admin`），已移除未使用的重复枚举 `I18nMessageCategory` | `prisma/schema.prisma:906`、`apps/api/src/modules/cms/cms-i18n.controller.ts:23` |
| 热词作用域枚举 | `HOT_KEYWORD_SCOPES` 与 `HotKeywordScope` 对齐为 `courses` / `home` / `search` / `all` | `prisma/schema.prisma:948`、`apps/api/src/modules/cms/cms-admin.dto.ts:738-739` |
| 前端缓存 staleTime | 站点 / 页面 / 列表 / 枚举 5 分钟；i18n 10 分钟；重试 2 次 | `apps/web/src/lib/cms.ts:31` |
| 枚举关闭窗口聚焦重取 | `useEnum` 关掉 `refetchOnWindowFocus` | `apps/web/src/lib/cms.ts:71` |
| 写入后失效缓存 | Admin 保存 / 删除后 invalidate `['cms-admin', ...]` 与 `['cms', ...]` 两组 key | `apps/web/src/features/admin/AdminSettingsPage.tsx:270` |
| 公开读限流 | 30 req/s、300 req/min（前台 layout 启动会拉一批） | `apps/api/src/modules/cms/cms-config.controller.ts:21` |
| 首页统计 · 在读学员 | `role in ('student','instructor')` 的用户数，不含 admin | `apps/api/src/modules/site/site.service.ts:38` |
| 首页统计 · 已发布课程 | 复用 `PUBLIC_COURSE_WHERE`（published + public） | `apps/api/src/modules/site/site.service.ts:43` |
| 首页统计 · 进行中黑客松 | 排除 `cancelled` / `finished` / `judging`，且当前时间 ≤ endDate | `apps/api/src/modules/site/site.service.ts:59` |
| 首页统计 · term 标签 | 3–5 月春季、6–8 月夏季、9–11 月秋季、12–2 月冬季 | `apps/api/src/modules/site/site.service.ts:130` |
| 首页统计公开可读 | `GET /site/stats` 不走 `JwtAuthGuard` | `apps/api/src/modules/site/site.controller.ts:14-24` |

## 5. 用户旅程

1. 管理员进 `/admin/settings`，默认停在「全局设置」页签（`apps/web/src/features/admin/AdminSettingsPage.tsx:1488`）。
2. **全局设置**：左侧编辑 `site_settings` 与 `app_settings` 的 key-value → 点「保存草稿」→ 已存在的 key 走 `PATCH`、新 key 走 `POST`，并发提交后统一 invalidate 缓存（`apps/web/src/features/admin/AdminSettingsPage.tsx:296`）。3. **页面文案**：按 `page`（home / courses 等）+ `key` 维护 hero / eyebrow / 空态文案，复合主键在路径里编码为 `page:key`。
4. **枚举**：从 14 种 `enumType`（`course_level` / `order_status` / `hackathon_status` / `user_role` 等）里选一种，改 label / colorClass / icon / sortOrder（`apps/web/src/features/admin/AdminSettingsPage.tsx:768`）。
5. **导航 / Footer**：维护 top-nav 项与 footer 列；footer 的每个 link 的 `path` 都要过安全校验（`apps/api/src/modules/cms/cms-admin.controller.ts:537-550`）。
6. **i18n**：按 locale + category 维护通用文案 key→value。
7. 回到前台任意页面：前端 hook 在缓存未过期时直接用旧值；缓存过期（5–10 分钟）后重新拉公开 GET，新文案生效。

失败 / 降级态：JSON 值超限或类型非法 → 400 并带具体路径（`$.foo[2]`）；导航路径不合法 → 400 并提示允许的几种前缀；删除表行不可恢复（前端有二次确认弹窗）；公开读接口失败 → 前端 fallback 到调用方传入的 UI 兜底串或 key 本身，不硬崩（`apps/web/src/lib/cms.ts:5`）。

## 6. 接口

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/v1/site-settings?keys=a,b,c` | 公开 | 批量读品牌文案；不带 `keys` 时返回全量数组 |
| GET | `/api/v1/app-settings?scope=` | 公开 | 业务规则 key-value |
| GET | `/api/v1/page-settings?page=home` | 公开 | 页面级文案，按 page 批量 |
| GET | `/api/v1/enum-translations?type=&locale=` | 公开 | 枚举标签 / 颜色 / 图标 |
| GET | `/api/v1/date-format-templates?scope=&locale=` | 公开 | 日期格式模板 |
| GET | `/api/v1/i18n/messages?locale=&category=` | 公开 | i18n 通用文案 |
| GET | `/api/v1/industries` · `/enterprise-methods` · `/testimonials` · `/quick-prompts` · `/course-categories` · `/popular-searches` · `/hot-keywords` · `/auth-providers` · `/top-nav` · `/footer-columns` | 公开 | 10 个结构化列表资源，默认只返 `isActive=true` |
| GET | `/api/v1/site/stats` | 公开 | 首页统计：4 KPI + 推荐课程 + term 标签 |
| GET | `/api/v1/sitemap.xml` | 公开 | 站点地图 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/app-settings[/:key]` | admin | 业务规则配置 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/site-settings[/:key]` | admin | 品牌文案配置 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/page-settings[/:id]` | admin | 页面文案（`:id` = `page:key`） |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/enum-translations[/:id]` | admin | 枚举翻译（`:id` = `enumType:enumValue:locale`） |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/date-format-templates[/:id]` | admin | 日期格式模板 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/i18n/messages[/:id]` | admin | i18n 文案 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/top-nav[/:id]` · `/footer-columns[/:id]` | admin | 导航与页脚 |
| GET / POST / PATCH / DELETE | `/api/v1/admin/cms/industries` · `enterprise-methods` · `testimonials` · `quick-prompts` · `course-categories` · `popular-searches` · `hot-keywords` · `auth-providers` | admin | 10 个结构化列表资源的 CRUD |

## 7. 数据模型

16 张 CMS 表（`prisma/schema.prisma:1835` 起）：

| 表 | 关键字段 | 用途 |
| --- | --- | --- |
| `app_settings` | `key`(PK) / `valueJson` / `scope` / `description` | 全局业务规则 key-value |
| `site_settings` | `key`(PK) / `value` / `scope` / `description` | 全局品牌文案（hero / footer / auth shell / nav） |
| `page_settings` | `page` + `key`（复合 PK） / `value` / `description` | 页面级文案 |
| `enum_translations` | `enumType` + `enumValue` + `locale`（复合 PK） / `label` / `colorClass` / `icon` / `sortOrder` | 枚举显示名与样式 |
| `date_format_templates` | `scope` + `locale`（复合 PK） / `template` | 日期时间格式模板 |
| `i18n_messages` | `key` + `locale`（复合 PK） / `value` / `category` | 通用翻译表 |
| `top_nav_items` | `label` / `path` / `icon` / `isActive` / `orderIndex` | 顶部导航 |
| `footer_columns` | `title` / `links`(必填 JSON) / `isActive` / `orderIndex` | 页脚列 |
| `industries` / `enterprise_methods` / `testimonials` / `quick_prompts` / `course_categories` / `popular_searches` / `hot_keywords` / `auth_providers` | 各有 `id` / `isActive` / `orderIndex`，内容字段按类型 | 8 张结构化列表表 |

## 8. 边界与当前限制

- **v1.11.0 做了字段映射收口**：CMS 写路径的 DTO↔表列契约断裂本轮已修复。此前 controller 把整个 DTO 原样塞进 Prisma，DTO 声明了表里没有的列就会 `Unknown argument` → 500；现在字段映射集中在 `apps/api/src/modules/cms/cms-content.mapper.ts`，DTO 多余字段一律丢弃 + warn 日志，`undefined` 不写进 data（create 走 DB default，update 不覆盖已有值）。本文不固化具体字段名，字段级细节以 mapper 与 DTO 为准。
- **不是多租户白标**：`scope` 只是分组标记，没有租户维度，所有客户共用同一套全局配置。真正的按客户白标需要引入租户键并在所有 CMS 查询上加租户过滤。
- **没有配置版本 / 回滚**：改动直接落库，没有草稿态快照、diff 或一键回退。前端的「草稿」只是浏览器内存里的表单状态（`apps/web/src/features/admin/AdminSettingsPage.tsx:296`）。
- **生效有延迟**：前端 hook 的 `staleTime` 是 5 分钟（i18n 10 分钟），管理员改完到访客看到新文案最长要等一个 staleTime 周期；Admin 侧 invalidate 只清当前浏览器缓存，其他在线访客不受影响。
- **公开读限流偏紧**：所有公开 CMS GET 都是 30 req/s、300 req/min（`apps/api/src/modules/cms/cms-config.controller.ts:21`）。前台 layout 启动会同时拉 3 个 endpoint × 多 tab，页面多开时容易撞限。
- **枚举只覆盖 14 种类型**：`ENUM_TYPES` 是前端硬编码列表（`apps/web/src/features/admin/AdminSettingsPage.tsx:768`），后端 `enumType` 是自由字符串，能存任意类型但后台页签里选不到新类型。
- **首页统计口径窄**：`site/stats` 的「已发布课程」用 `PUBLIC_COURSE_WHERE` 过滤，AI 自建课等私有课程不计入；「已完成实践项目」还额外要求所属课程是公开课（`apps/api/src/modules/site/site.service.ts:50`）。`term` 标签按当前月份算季节，不读活动排期（`apps/api/src/modules/site/site.service.ts:126`）。
- **无审计留痕**：CMS 写接口不写 `audit_logs`，后台改了哪条文案查不到审计流水（对比 `ai-operations.md` 里的运行时开关是有审计的）。

## 9. 相关文档

- [产品功能总览](../FEATURES.zh-CN.md)
- [管理后台](./admin-console.md)
- [AI 运维与成本](./ai-operations.md)
- [后台手册](../ADMIN_MANUAL.md)
