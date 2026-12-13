---
version: 2
name: OpenGravity-design-system
description: OpenGravity 是面向 AI 时代的系统化学习平台。视觉方向为「工程编辑体」——暗色为设计基准、亮色同源,层级靠表面阶梯而不是阴影堆叠,强调色只有 teal 一族且只给主行动 / 焦点 / 进度,中文用思源黑体、拉丁用 Satoshi、数字用 JetBrains Mono。气质:技术严肃、工程师味、开源社区感;明确拒绝国内 MOOC 的红 banner + 卡通头像 + 渐变圆角卡片套路。
---

# OpenGravity 视觉规范

> 本文件是 OpenGravity web 前端的**唯一视觉事实源**。
> `apps/web/src/styles/tokens.css` 是它的可执行形式(色值),`apps/web/tailwind.config.js` 是它的可执行形式(字体/字号/圆角/阴影)。
> 改视觉 = 改这两个地方,不要在 tsx 里写死颜色。

## 1. 方向与出处

方向名:**工程编辑体(Engineering Editorial)**。

来自两处一致的结论,不是本轮新发明:

- **项目自有的 `review/redesign-spec.md:29`** ——「对标 Linear / Vercel / Anthropic(**克制冷峻的暗色优先**)+ DeepLearning.AI(标题克制、字大留白);**反对**对标国内 MOOC 那种『红色 + 大 banner + 卡通老师头像』」。
- **`visual-design` skill 的方向菜谱** ——「深色产品:awesome-design-md 的 Linear / Vercel,微弱高光描边而非发光套,Satoshi 或 General Sans + 中文思源黑体,Radix 灰阶主色,动效快速阻尼」。

两边指向同一处,因此**方向不需要再拍**,照做即可。

实读过的参考(每份只取一处能说清的优点,不整包照抄):

| 参考 | 取用 | 为什么它好 |
|---|---|---|
| **Radix Colors** | 12 阶用途契约 | 灰阶不再是「随便一个灰」,每一阶被指派了**用在哪**——1-2 背景、3-5 交互、6-8 描边、9-10 实心、11-12 文字。深浅两套只翻转同一张表,不会各写各的 |
| **Linear** | 表面阶梯代替阴影 | 层级靠 canvas → surface-1 → surface-2 → surface-3 四级 + 发丝描边堆出来,**一个阴影都不需要**;单一强调色只出现在主 CTA / 焦点环 / 激活态 |
| **Notion** | 克制的编辑几何 | 按钮 8px 方角、卡片 12px,**不用胶囊**;文字分六级(ink / 次要 / 弱 / 占位 / 反白),不靠猜灰度深浅 |
| **Mintlify** | 强调色用量纪律 | 主体 CTA 是中性色,薄荷绿只在 hero CTA、勾选、激活态出现;大面积纯平,阴影克制 |
| **awesome-design-md** | DESIGN.md 格式 | 本文件按 Stitch DESIGN.md 规范写,agent 能直接读 |

## 2. 颜色

### 2.0 表面契约(先读这一条,后面全靠它)

整套中性阶分成**两种表面**,文字处理完全相反 —— 这是本系统最容易出错的地方:

| 表面类型 | token | 亮色 | 暗色 | 文字必须用 |
|---|---|---|---|---|
| **墨面**(两主题都是最深,不翻转) | `neutral-950` | `#131210` | `#0d0c0a` | **`text-ink-fg` / `border-ink-fg`**(恒亮) |
| **翻转面**(暗色下翻成浅色) | `neutral-900` `neutral-800` | 深色 | 浅色 | **`text-neutral-0` / `border-neutral-0`**(跟着翻) |
| **表面阶梯**(相对关系在两主题保持一致) | `neutral-0` `50` `100` … `700` | 浅 → 深 | 深 → 浅 | 按 §2.1 的用途表 |

- 墨面永远是墨色,浅字压深墨 —— 英雄区、深色 CTA、深色卡片都用它,**两主题观感一致**。
- 翻转面在暗色下会变成浅面,白字会看不见 —— 所以它的文字必须用 `neutral-0`。
- 表面阶梯的关键关系:**卡片比页面底亮一档**(亮色 `#fdfdfc` > `#f9f9f8`;暗色 `#191918` > `#111110`)。这条不成立就会出现「暗色下卡片比背景还暗」的沉底错觉。
- `ink-fg` 是恒亮 token(`#fdfdfc`),专门给墨面上的字用;它不随主题翻转。

### 2.1 中性阶 —— Radix Sand 12 阶(暖灰)

为什么是 Sand 不是 Gray:OpenGravity 的底色本来就是暖米色,Sand 是它对应的正规灰阶;换成冷灰会让全站气质偏「硅谷 SaaS 模板」。

**用途契约(每个台阶只能干它这一件事):**

| 台阶 | 用途 | 亮色 | 暗色 |
|---|---|---|---|
| `neutral-0` | 卡片底 / 输入底 | `#fdfdfc` | `#191918` |
| `neutral-50` | 页面底 / 软区块 | `#f9f9f8` | `#111110` |
| `neutral-100` | 软底 / chip / 次级区块 | `#f1f0ef` | `#222221` |
| `neutral-200` | 描边 / 分隔线 | `#e2e1de` | `#2a2a28` |
| `neutral-300` | 强描边 / 输入描边 | `#dad9d6` | `#31312e` |
| `neutral-400` | 弱文字 / 占位符 / 禁用 | `#bcbbb5` | `#494844` |
| `neutral-500` | 图标 / 装饰描边 | `#8d8d86` | `#62605b` |
| `neutral-600` | 次要文字 | `#6f6d66` | `#8d8d86` |
| `neutral-700` | 强次要文字 / 表单 label | `#63635e` | `#b5b3ad` |
| `neutral-800` | 反色面的 hover 态 | `#3a3a36` | `#d4d2cd` |
| `neutral-900` | **主文字 / 反色实心面** | `#21201c` | `#eeeeec` |
| `neutral-950` | **墨面**(两主题都是最深) | `#131210` | `#0d0c0a` |

> 取值来源:Radix Sand / Sand Dark v3(`@radix-ui/colors@3.0.0`)。
> `neutral-600` 在两主题都取到 ≥4.5:1,因为次要文字必须过 AA;Radix 相邻两档跨度太大,这一档是插值。

### 2.2 强调色 —— Emerald 阶梯

品牌色取 Emerald 色相阶梯。**色值以 `src/styles/tokens.css` 为准**,本表与其保持同步。

两档硬约束(改色值前先算):

- `brand-700` 既是主 CTA 底(承载白字),又被当强调文字用在浅底上 → 白字与浅底两种用法都必须 ≥ 4.5:1。当前 `#047857`:白字 5.55:1,白底 5.55:1,brand-50 底 5.21:1。
- `brand-900` 承担强调文字与 CTA hover → 必须是比 `brand-700` 更深的一档,当前 `#065f46`(白字 7.68:1)。
- `brand-500` 只做焦点环 / 进度条 / 激活指示,不做文字 —— `#10b981` 在白底上只有 2.5:1。

| token | 用途 | 亮色 | 暗色 |
|---|---|---|---|
| `brand-50` | 强调底(极浅) | `#ecfdf5` | `#062e29` |
| `brand-100` | 强调底 / chip | `#d1fae5` | `#0c4a43` |
| `brand-300` | 强调描边 | `#6ee7b7` | `#1c8b7f` |
| `brand-500` | **焦点环 / 进度条 / 激活指示** | `#10b981` | `#14b882` |
| `brand-700` | **主 CTA 底 / 强次要文字** | `#047857` | `#34d399` |
| `brand-900` | 强调文字 / CTA hover / 实心面 | `#065f46` | `#6ee7b7` |

**纪律(照 Linear / Mintlify):强调色只出现在主 CTA、焦点环、进度条、激活态、链接。**
它不出现在大面积背景、不出现在正文、不铺卡片。

### 2.3 语义色 —— Radix green / amber / red

| token | 用途 | 亮色 | 暗色 |
|---|---|---|---|
| `success-500` / `100` / `700` | 成功 | `#30a46c` / `#e6f6eb` / `#218358` | `#30a46c` / `#113b29` / `#3dd68c` |
| `warning-500` / `100` / `700` | 警告 | `#ffc53d` / `#fff7c2` / `#ab6400` | `#ffc53d` / `#3f2700` / `#ffca16` |
| `danger-500` / `100` / `700` | 危险 / 错误 | `#e5484d` / `#feebec` / `#ce2c31` | `#e5484d` / `#500f1c` / `#ff9592` |
| `info-100` | 信息底(= teal 底) | `#e0f8f3` | `#023b37` |

`xp-500`(紫,积分/等级)与 `cert-500`(金,证书/学位)是**功能性区分**,保留,不做装饰化使用。

### 2.4 对比度底线

- 正文与页面底 ≥ 7:1(AAA);次要文字 ≥ 4.5:1;描边只需 ≥ 1.5:1 用来分区,不用来表意。
- **实心按钮上的文字 ≥ 4.5:1(AA)**:`brand-700`(#047857)配白字是 5.55:1;暗色下 `brand-700` 翻成浅青(#34d399),文字必须换成 `neutral-950`(墨色)。
- **墨面上的文字一律 `ink-fg`**;翻转面上的文字一律 `neutral-0`。两条都由 `pnpm tokens:check` 把关,别手写 `text-white`。
- 焦点环用 `brand-500`,2px,`outline-offset: 2px`,不许只靠 `:hover` 表达状态。

## 3. 字体

| 角色 | 家族 | 说明 |
|---|---|---|
| 拉丁正文 / 标题 | **Satoshi**(Fontshare)400/500/700 | 替掉 Inter。Inter + 通用渐变圆角卡片 = shadcn 套皮味,`visual-design` 明令避免 |
| 中文正文 / 标题 | **思源黑体 Noto Sans SC**400/500/700 | 中文优先思源黑体;不用宋体做正文 |
| 数字 / 代码 / ID / 价格 / 积分 | **JetBrains Mono**400/500 | 数字右对齐时基线才对得上 |

- **正文字体家族上限 2 个**(Satoshi + 思源黑体);mono 是功能性例外,只出现在数字与代码。
- 字重只用 400 / 500 / 600 / 700。不用 300(屏幕太细),不用 800+(显廉价)。
- 拉丁与中文混排:Satoshi 在前、Noto Sans SC 兜底;数字与 ID 一律走 mono。
- 标题字距随字号收紧:`-0.02em` 起,60px 用 `-0.03em`;正文 `0`;全大写微标签 `+0.08em`。
- 字体从 CDN 加载,`index.html` 的 CSP 必须放行 `style-src` 的 `api.fontshare.com` / `fonts.googleapis.com`,`font-src` 的 `cdn.fontshare.com` / `fonts.gstatic.com`。

## 4. 字号梯度(Utopia 式,不是拍脑袋)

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

- 比例规则:正文以下按 ≈1.125 压缩(13→12→11),正文以上按 ≈1.2–1.25 展开(18→24→36→48→60)。这就是 Utopia 的思路:**小端压缩给密集界面,大端拉开给标题**。
- Tailwind 数值阶里还剩 `text-xl`(20)/ `text-3xl`(30)/ `text-7xl`(72)三档,是历史版式残留 —— **新代码一律用命名档**,别再加新档位。
- 同一屏内字号层级 ≤ 4 级,再多就分不清了。
- 中英混排要单独调落:中文正文行长控制在 **≤ 34 个汉字 / 行**(约 72ch 拉丁)。
- 正文行高 1.65 而不是 1.7+:中文方块字视觉密度高,1.7+ 会散。

## 5. 间距

- 4px base;常用 8 / 12 / 16 / 24 / 32 / 48 / 64 / 96。
- 区块间距:桌面 96 / 平板 64 / 手机 48。
- 卡片内边距:桌面 24,手机 16–20。
- 网格 12 列,容器最大 1280,左右留白 32(手机 20)。

## 6. 圆角

| 用途 | 半径 | Tailwind |
|---|---|---|
| 卡片 / 面板 / 浮层 | **12px** | `rounded-lg` |
| 按钮 / 输入框 | **8px** | `rounded-md` |
| 小徽章 / 头像容器 / 图标块 | 6px | `rounded-sm` |
| 状态徽章 / 药丸标签 / 进度条 | 9999px | `rounded-full` |

- **不用胶囊按钮。** 胶囊是 Linear 明令禁止的:「squared buttons signal third-party widget in this language」。圆角按钮是这套语言的边界。
- 全站只有 4 档圆角。`rounded-2xl` / `rounded-3xl` 已全部收成 12px —— 大圆角是「圆润 SaaS 模板味」的主要来源。

## 7. 深度(阴影)—— 三级封顶

| 级别 | 值 | 用途 |
|---|---|---|
| 0 | 无阴影,靠 `neutral-200` 描边 | 卡片 / 表格 / 输入(默认) |
| 1 | `0 1px 2px rgb(0 0 0 / 0.04)` | hover 抬升 |
| 2 | `0 4px 12px -2px rgb(0 0 0 / 0.08)` | 弹层 / 下拉 / 抽屉 |
| 3 | `0 12px 32px -8px rgb(0 0 0 / 0.12)` | 模态 / 整块浮层 |

- **不用彩色阴影、不用发光。`shadow-glow` 已从配置里删除。**
- 层级优先靠**表面阶梯**(深一档的底)+ 发丝描边,阴影只是补充。
- 深色模式下阴影几乎不可见,靠描边与表面差拉开。

## 8. 动效

- 时长 **120–180ms**,缓动 `ease-out`;大位移 200–240ms。
- 只动 `opacity / transform / background-color / border-color / box-shadow`。
- **不许 `transition: all`**(会带上 layout 属性,造成抖动)。要动宽度就写 `transition-[width]`,要动折叠就写 `transition-[max-height,opacity]`。
- 弹层入场:淡入 + 上移 4px,160ms;出场 120ms。
- 尊重 `prefers-reduced-motion`:动效能关就关,关了不损信息。
- 悬停只改颜色/描边,**不做位移**(位移会让列表项在鼠标下跑位)。

## 9. 组件规则

**按钮(`components/ui/Button.tsx`)**
- 主 CTA:`bg-brand-700 text-ink-fg hover:bg-brand-900`,8px 圆角,高 40px(移动端 44px)。
- 次 CTA:`bg-neutral-0` + `neutral-300` 描边 + `neutral-900` 字。
- 三级(ghost):纯文字 + `brand-700`。
- 危险:`bg-danger-500 text-ink-fg hover:bg-danger-700`。
- 禁用:不是「变淡」,而是换成中性档 `bg-neutral-100 text-neutral-400`。
- 焦点:2px `brand-500` 环 + 2px offset。

**卡片(`components/ui/Card.tsx`)**
- 底 `neutral-0`,描边 `neutral-200`,圆角 12px,内边距 24px(md)。
- default **不带阴影**;elevated 才给 shadow-md;outlined 无底。
- hover 只升描边到 `neutral-300` + shadow-sm,**不位移**。

**输入(`components/ui/Input.tsx`)**
- 高 40px(移动端 44px),圆角 8px,描边 `neutral-300`,focus 描边升 `brand-500` + 2px 环。
- **移动端字号 ≥ 16px**(`text-[16px] sm:text-body-sm`),否则 iOS 会自动放大页面。
- label 用 `neutral-700` —— label 不该跟正文抢。

**徽章**
- 圆角 9999px,高 22px,`caption` 字号;语义底 + 语义文字。

**空态 / 加载 / 错误 / 成功** —— 四种状态都要有设计,不是只有顺畅首屏。空态 = 6px 圆角图标位 + 标题 + 说明 + 下一步动作。

## 10. 反 AI 味清单(交稿前逐条过)

- [x] 没有米黄/麦片色系配紫粉渐变黑底
- [x] 没有发光边框、彩色阴影、聚光卡片(`shadow-glow` 已删)
- [x] 没有「01 Discover / 02 Explore」式编号小标题(代码里的 `/ 01` `/ 02` 前缀已去掉)
- [x] 没有「卡片里再套卡片」
- [x] 没有装饰性光斑 / 模糊渐变圆(hero 的 blur 光斑、radial-gradient 叠层已删)
- [x] 没有通用渐变圆角卡片(`bg-gradient-to-br from-neutral-900 to-neutral-800` 已扁平成纯色)
- [x] 没有斜体衬线大标题当默认
- [x] 拉丁字不是 Inter(Satoshi)
- [x] 只有一个强调色,且只用在主行动 / 焦点 / 进度
- [x] 字号层级 9 档命名档 + 每屏 ≤ 4 级
- [x] 焦点可见、键盘可达、图标有 aria-label
- [x] 没有 `transition: all`
- [x] 手机输入框字号 ≥ 16px
- [x] 圆角只有 4 档,卡片 12px
- [x] 字重只有 400/500/600/700(645 处 `font-black` 已收成 `font-bold`)

## 11. 响应式

| 断点 | 变化 |
|---|---|
| < 480px | 单列;主标题 32px;底部 tab 出现;输入 44px |
| 480–767px | 双列卡;主标题 36px |
| 768–1023px | 两列网格 + 侧栏折叠 |
| 1024–1279px | 三列卡;容器满宽 |
| ≥ 1280px | 容器 1280 定宽 |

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
