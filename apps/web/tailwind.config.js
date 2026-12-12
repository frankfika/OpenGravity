/**
 * Tailwind config — 视觉规范的可执行入口
 *
 * 规范见 apps/web/DESIGN.md(唯一视觉事实源),色值见 src/styles/tokens.css。
 * 改视觉 = 改这两个地方,不要在 tsx 里写死颜色。
 *
 * OpenGravity
 *   - 冷灰中性色与紫色强调
 *   - 字体统一来自 CSS tokens
 *   - 层级靠表面阶梯 + 发丝描边,阴影三级封顶
 *
 * 实现细节:
 *   - 颜色一律 `rgb(var(--xxx-rgb) / <alpha-value>)`,值从 tokens.css 拿
 *     (tokens.css 同时保留人读 hex 与 Tailwind 消费的 rgb channel)
 *   - .dark 翻转 CSS var 时,Tailwind utility 自动跟着翻
 *   - 阴影不写死 rgba,引用 tokens.css 的 --shadow-*
 */

const neutral = (n) => `rgb(var(--neutral-${n}-rgb) / <alpha-value>)`;
const brand = (n) => `rgb(var(--brand-${n}-rgb) / <alpha-value>)`;
/** 语义色只有 底 / 本色 / 文字 三档(见 tokens.css),不铺满 12 阶 */
const semantic = (name) => ({
  100: `rgb(var(--${name}-100-rgb) / <alpha-value>)`,
  500: `rgb(var(--${name}-500-rgb) / <alpha-value>)`,
  700: `rgb(var(--${name}-700-rgb) / <alpha-value>)`,
});
/** 积分 / 证书只有底 + 本色两档 */
const duo = (name) => ({
  100: `rgb(var(--${name}-100-rgb) / <alpha-value>)`,
  500: `rgb(var(--${name}-500-rgb) / <alpha-value>)`,
});

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // CMS enum colorClass 存在数据库里(运行时注入 className), Tailwind 扫描不到 — 白名单兜底,
  // 否则 bg-info-100 / text-info-700 等徽章类不会生成 CSS, 徽章在暗色下文字继承页面色(对比度 ~1:1)。
  safelist: [
    { pattern: /^(bg|text|border|ring)-(info|success|warning|danger)-(100|500|700)$/ },
    { pattern: /^(bg|text|border|ring)-(brand)-(50|100|300|500|700|900)$/ },
    { pattern: /^(bg|text|border|ring)-(xp|cert)-(100|500|700)$/ },
    { pattern: /^(bg|text|border|ring)-neutral-(0|50|100|200|300|400|500|600|700|800|900|950)$/ },
  ],
  theme: {
    extend: {
      screens: {
        xs: '475px',
      },
      colors: {
        brand:   { 50: brand(50), 100: brand(100), 300: brand(300), 500: brand(500), 700: brand(700), 900: brand(900) },
        neutral: {
          0: neutral(0), 50: neutral(50), 100: neutral(100), 200: neutral(200), 300: neutral(300),
          400: neutral(400), 500: neutral(500), 600: neutral(600), 700: neutral(700),
          800: neutral(800), 900: neutral(900), 950: neutral(950),
        },
        success: semantic('success'),
        warning: semantic('warning'),
        danger:  semantic('danger'),
        info:    semantic('info'),
        xp:      semantic('xp'),
        cert:    semantic('cert'),
        // 墨面(neutral-950)上的文字:两主题恒亮,不随主题翻
        ink:     { fg: 'rgb(var(--ink-fg-rgb) / <alpha-value>)' },
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        display: ['var(--font-display)'],
        mono: ['var(--font-mono)'],
      },
      fontSize: {
        // —— 数值阶:在 Tailwind 默认比例上收紧小端(正文中文按 15px,不按 16px)——
        'xs':   ['0.75rem',  { lineHeight: '1.45', letterSpacing: '0' }],
        'sm':   ['0.8125rem', { lineHeight: '1.55', letterSpacing: '0' }],
        'base': ['0.9375rem', { lineHeight: '1.65', letterSpacing: '0' }],
        // —— 规范级 9 阶(DESIGN.md §4 的唯一口径)——
        'micro':     ['0.6875rem', { lineHeight: '1.4', letterSpacing: '0.08em', fontWeight: '600' }],
        'caption':   ['0.75rem',   { lineHeight: '1.45', letterSpacing: '0', fontWeight: '500' }],
        'body-sm':   ['0.8125rem', { lineHeight: '1.55', letterSpacing: '0', fontWeight: '400' }],
        'body':      ['0.9375rem', { lineHeight: '1.65', letterSpacing: '0', fontWeight: '400' }],
        'heading-3': ['1.125rem',  { lineHeight: '1.4',  letterSpacing: '-0.01em', fontWeight: '600' }],
        'heading-2': ['1.5rem',    { lineHeight: '1.25', letterSpacing: '-0.015em', fontWeight: '600' }],
        'display-md':['2.25rem',   { lineHeight: '1.15', letterSpacing: '-0.02em', fontWeight: '700' }],
        'display-lg':['3rem',      { lineHeight: '1.1',  letterSpacing: '-0.025em', fontWeight: '700' }],
        'display-xl':['3.75rem',   { lineHeight: '1.05', letterSpacing: '-0.03em', fontWeight: '700' }],
      },
      spacing: {
        // 单一事实源: src/styles/tokens.css 的 --space-* 变量。
        // 这里只引用,不再硬编码第二份数值 —— 改间距只改 tokens.css。
        '0.5': 'var(--space-0-5)',
        '1': 'var(--space-1)',
        '2': 'var(--space-2)',
        '3': 'var(--space-3)',
        '4': 'var(--space-4)',
        '5': 'var(--space-5)',
        '6': 'var(--space-6)',
        '8': 'var(--space-8)',
        '10': 'var(--space-10)',
        '12': 'var(--space-12)',
        '16': 'var(--space-16)',
        '20': 'var(--space-20)',
        '24': 'var(--space-24)',
        '32': 'var(--space-32)',
      },
      borderRadius: {
        // 单一事实源: src/styles/tokens.css 的 --radius-* 变量。
        // 徽章/头像容器 6 / 按钮·输入 8 / 卡片·浮层 12 / 药丸 9999 —— 不用胶囊按钮
        'sm': 'var(--radius-sm)',
        'md': 'var(--radius-md)',
        'lg': 'var(--radius-lg)',
        'xl': 'var(--radius-xl)',
        '2xl': 'var(--radius-2xl)',
        '3xl': 'var(--radius-3xl)',
        'full': 'var(--radius-full)',
      },
      boxShadow: {
        // 三级封顶;层级主要靠表面阶梯 + 发丝描边(见 DESIGN.md §7)
        'sm':   'var(--shadow-sm)',
        'md':   'var(--shadow-md)',
        'lg':   'var(--shadow-lg)',
        'xl':   'var(--shadow-lg)',
        '2xl':  'var(--shadow-lg)',
        'none': 'none',
      },
    },
  },
  plugins: [
    // ponytail: 12 处用 animate-in slide-in-* / fade-in / zoom-in-95 (Drawer/Toast/Modal)；
    // 没装的话这些 class 在生产 CSS 不存在 → 所有弹层/Toast 没过渡。装好后用 motion-reduce:
    // 包裹真正可关闭动画（见 Drawer.tsx 等）。
    require('tailwindcss-animate'),
  ],
};
