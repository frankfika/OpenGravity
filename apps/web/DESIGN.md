---
version: 4
name: OpenGravity
description: 全站共用的导航、色彩、排版和交互规范
---

# OpenGravity

## 1. 入口与层次

发现页围绕一个搜索框展开。登录后展示一个可直接继续的任务。「我的」收纳课程、报名和个人资料。列表、详情、个人区和后台共用导航。课程播放时只保留学习上下文。桌面端的「更多」和手机菜单收纳学习路径、社区和运营已发布的资源。隐藏没有内容的次要入口，旧链接保留空状态。

课程、活动、管理和表单使用同一套冷白底、墨色文字与紫色强调。列表标题区使用淡紫光晕和星形标志。真实课程封面和主办方海报保留原色。装饰图不代表真实项目，榜单与公开项目由运营发布。不能拿个人作品、示例名称或数量填补空白。

## 2. 色彩

颜色和明暗适配在 `src/styles/tokens.css` 维护。Tailwind 从相同的 RGB 通道读取透明度。首页 `--gravity` 系列引用全站色阶。默认亮色。

| 用途 | 变量 |
| --- | --- |
| 页面、卡片、分隔 | neutral-50、neutral-0、neutral-200 |
| 正文、次要信息 | neutral-900、neutral-500 |
| 选中项、弱强调 | brand-50、brand-100 |
| 键盘焦点、进度 | brand-500 |
| 报名、提交、保存、继续任务与主要链接 | brand-700，悬停用 brand-900 |
| 登录和个人入口 | neutral-900，悬停用 brand-700 |

普通文本对比度至少 4.5∶1，焦点指示至少 3∶1。亮色主要按钮使用白字，深色适配使用墨色字。错误、风险和结果使用文字与图标共同表达。

## 3. 字体

正文与标题统一引用 `--font-sans` 和 `--font-display`。代码使用 `--font-mono`。中文优先使用系统字体，缺失时使用随站点提供的思源黑体。

## 4. 字号层次

9 个**命名档**,每个都有对应的 Tailwind 数值类,写代码用命名档:

| 规范名 | px / 行高 / 字重 | 字距 | Tailwind 等价 | 用途 |
|---|---|---|---|---|
| `micro` | 11 / 1.40 / 600 | 0.08em | `text-[11px]` | 全大写微标签(栏目名) |
| `caption` | 12 / 1.45 / 500 | 0 | `text-xs` | 标签 / 徽章 |
| `body-sm` | 13 / 1.55 / 400 | 0 | `text-sm` | 辅助说明 / 表格 |
| `body` | 15 / 1.65 / 400 | 0 | `text-base` | 正文(**中文按 15px**,不是 16) |
| `heading-3` | 18 / 1.40 / 600 | -0.01em | `text-lg` | 卡片标题 |
| `heading-2` | 24 / 1.25 / 600 | -0.015em | `text-2xl` | 区块标题 |
| `display-md` | 36 / 1.15 / 700 | -0.02em | `text-4xl` | 页面 H1 |
| `display-lg` | 48 / 1.10 / 700 | -0.025em | `text-5xl` | 区块大标题 |
| `display-xl` | 60 / 1.05 / 700 | -0.03em | `text-6xl` | 首页主标题 |

页面标题使用 `.og-title` 随视口缩放。首页提问、活动标题和课程名称允许换行，长标题在列表内截断，详情页展示完整文字。

## 5. 间距

使用 4px 间距单位。列表与个人区容器最大宽度 1152px，手机左右留出 16 至 20px。标题区共用 `.og-band`。吸顶工具栏以 `--gravity-header` 为偏移，避免挡住导航。

## 6. 圆角

交互卡片和详情面板使用 `--radius-2xl`，内层图片使用 `rounded-xl` 或 `rounded-2xl`。主要按钮、头像和筛选标签使用 `rounded-full`。

## 7. 阴影

静态列表用浅色边框区分内容。可点击卡片悬停或获得焦点时加深边框。下拉菜单、抽屉和弹层使用 `--shadow-md` 或 `--shadow-lg`。

## 8. 动效

- 时长 **120–180ms**,缓动 `ease-out`;大位移 200–240ms。
- 只动 `opacity / transform / background-color / border-color / box-shadow`。
- **不许 `transition: all`**(会带上 layout 属性,造成抖动)。要动宽度就写 `transition-[width]`,要动折叠就写 `transition-[max-height,opacity]`。
- 弹层入场:淡入 + 上移 4px,160ms;出场 120ms。
- 尊重 `prefers-reduced-motion`:动效能关就关,关了不损信息。
- 悬停只改颜色/描边,**不做位移**(位移会让列表项在鼠标下跑位)。

## 9. 组件规则

- 按钮与链接共用 `Button` 和 `buttonClassName`。主要操作采用紫底，次要操作使用描边。危险操作使用明确文字和独立的确认步骤。
- 表单复用 `Drawer`。报名表显示活动名、截止时间及必填项。字段异常就近说明，提交时禁用重复操作。
- 课程沿用上传的封面。活动的内置海报由 `WorkspaceCovers` 解析，后台、列表、详情和「我的」使用同一套图形。手机优先使用横版，桌面详情默认竖版。
- 公开项目、榜单和合作信息只取自运营发布的内容。作品提交状态来自当前账户。空数据、加载和出错应有各自的反馈。

## 10. 验收

分别以访客、新用户、回访用户和管理员身份检查导航。测试登录回跳、报名、保存草稿、提交和学习进度。检查键盘焦点、关闭弹层后焦点恢复、文字对比度、手机触控区域及横向溢出。

## 11. 响应式

手机采用单列，次要入口收进「更多」。平板和桌面按可用宽度展示两到三列。个人区从 960px 开始并排展示报名与课程。学习播放器保留独立导航，管理工具在窄屏下提示使用桌面。

## 12. 执行约定与门禁

- 色值只在 `apps/web/src/styles/tokens.css` 里出现;`tailwind.config.js` 通过 `rgb(var(--x-rgb) / <alpha-value>)` 消费。
- 禁止在 tsx 里写死 hex —— CI 用 `pnpm tokens:check` 把关。
- 改主题:只改 `tokens.css`,全站跟着变。
- 四个 codemod 脚本(可重复执行、幂等):

| 脚本 | 作用 |
|---|---|
| `scripts/migrate-hex-to-tokens.mjs` | 硬编码 hex → token |
| `scripts/migrate-literals-to-tokens.mjs` | `bg-white` / 反色面上的 `text-white` → token |
| `scripts/migrate-ink-surface.mjs` | **按表面类型**收口文字(墨面 → `ink-fg`,翻转面 → `neutral-0`) |
| `scripts/migrate-visual-rules.mjs` | 禁用写法(`font-black` / `transition-all` / 编号小标题 / 超规格圆角) |

- 门禁命令:`pnpm tokens:check`(hex + 字面量)与 `node scripts/migrate-ink-surface.mjs --check`(表面/文字匹配)。
