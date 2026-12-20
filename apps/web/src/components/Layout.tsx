import { useChatCapability } from '../hooks/useChatCapability';
import { DiscoveryNav } from './DiscoveryNav';
import { BrandContext, useBrandName } from '../lib/brand';
import './DiscoveryNav.css';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { User as UserIcon, LogOut, Settings, Home, Trophy, BookOpen, PenLine, Search } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthStore } from '../stores/authStore';
import { useAuth } from '../lib/auth/AuthContext';
import { useWebAssistantStore } from '../stores/webAssistantStore';
import { cn } from '../lib/cn';
import { Skeleton } from './ui/Skeleton';
import { IconButton } from './ui/IconButton';
import { useList, useSiteSettings, pickSite, safeNavPath } from '../lib/cms';
import { filterAiCourseNavigation, useAiCourseCapability } from '../features/ai-courses/aiCourseCapability';

const CommandPalette = lazy(() =>
  import('./CommandPalette').then((module) => ({ default: module.CommandPalette })),
);
const WebAssistantDrawer = lazy(() =>
  import('./WebAssistant/WebAssistantDrawer').then((module) => ({ default: module.WebAssistantDrawer })),
);

// initThemeFromStorage 重新导出,保持 index.tsx 的导入路径不变
export { initThemeFromStorage } from '../stores/themeStore';

/**
 * useFooterColumns — footer 分栏（CMS / 数据库驱动）
 */
function useFooterColumns(
  aiCoursesEnabled: boolean,
): Array<{ title: string; links: Array<{ label: string; path: string }> }> {
  const { data } = useList<{
    title: string;
    links: Array<{ label: string; path: string }>;
    isActive?: boolean;
  }>('footer-columns');
  const defaults = [
    {
      title: '学习',
      links: [
        { label: '课程', path: '/courses' },
        { label: '学习路径', path: '/degrees' },
        { label: '黑客松', path: '/hackathons' },
        { label: 'AI 私教课', path: '/ai-courses' },
      ],
    },
    {
      title: '公司',
      links: [
        { label: 'GitHub 主页', path: 'https://github.com/frankfika/secondplanet' },
        { label: '关于我们', path: '/about' },
        { label: '企业培训', path: '/enterprise' },
      ],
    },
    {
      title: '法律',
      links: [
        { label: '服务条款', path: '/terms' },
        { label: '隐私政策', path: '/privacy' },
        { label: 'Cookie 政策', path: '/cookies' },
        { label: '退款政策', path: '/refund' },
      ],
    },
  ];
  const columns = data?.length
    ? data
        .filter((c) => c.isActive !== false)
        .map((c) => ({
          title: c.title,
          links: (c.links ?? [])
            .map((l) => ({ label: l.label, path: safeNavPath(l.path) }))
            .filter((l) => l.path !== '#'),
        }))
    : defaults;
  return columns.map((column) => ({
    ...column,
    links: filterAiCourseNavigation(column.links, aiCoursesEnabled),
  }));
}

export function Layout({ children }: { children: React.ReactNode }) {
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const user = useAuthStore((s) => s.user);
  // P1 fix: 走 signOut() (POST /auth/logout + 清 httpOnly cookie),不是只 clearAuth
  // 旧实现只清内存/sessionStorage,cookie 留着 → 刷新后 AuthProvider 探活又登录回来
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const openWebAssistant = useWebAssistantStore((s) => s.openDrawer);
  const isAssistantOpen = useWebAssistantStore((s) => s.open);
  const chat = useChatCapability(!!user);
  const showAssistant = !!user && !chat.isLoading && chat.enabled;
  const aiCourseCapability = useAiCourseCapability();
  // Loading and errors fail closed so rollout links never flash before the
  // public capability (including runtime kill switch) is known.
  const aiCoursesEnabled = aiCourseCapability.data?.enabled === true;

  // 从更多菜单或悬浮按钮打开助手。
  // 携带 state.from 让 LoginPage 登录后能恢复意图 (UX-AUDIT-2026-09-11 C-08)
  const handleOpenWebAssistant = () => {
    if (!user) {
      navigate('/auth/login', { state: { from: 'web-assistant' } });
      return;
    }
    openWebAssistant();
  };

  // 全局 ⌘K / Ctrl+K 触发 CommandPalette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 路由切换时关闭搜索弹层
  useEffect(() => {
    setIsSearchOpen(false);
  }, [location.pathname]);

  const brand = useBrandName();
  const home = location.pathname === '/';
  const returnPath = location.pathname + location.search + location.hash;
  const authReturnPath =
    location.pathname.startsWith('/auth/') || location.pathname === '/login'
      ? (new URLSearchParams(location.search).get('from') ?? '/')
      : returnPath;
  const authQuery = `?from=${encodeURIComponent(authReturnPath)}`;

  const handleLogout = async () => {
    // signOut 内部: await adapter.signOut() (POST /auth/logout 清 cookie) → setAccessToken(null) → clearAuth
    // await 让 logout 请求飞完再 navigate,否则 navigate 触发 unmount 会 cancel
    try {
      await signOut();
    } finally {
      // 即使服务端暂时不可用，也要清掉本地 AI 会话并离开私有页面。
      useAuthStore.getState().clearAuth();
      navigate('/');
    }
  };

  // mobile bottom tab 高亮判定
  const isActive = (path: string) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  return (
    <BrandContext.Provider value={brand}>
      <div
        className={cn(
          'min-h-screen font-sans text-neutral-900',
          home ? 'bg-neutral-0' : 'bg-neutral-50',
          // 移动端固定底栏常驻，所有页面预留底部空间
          'pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0',
        )}
      >
        {/* 跳到主内容: 键盘用户第一个 Tab 即可跳过导航 */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-neutral-900 focus:text-neutral-0 focus:text-xs focus:font-bold focus:uppercase focus:tracking-widest"
        >
          跳到主内容
        </a>
        {/* ============================================================
         * 顶部极简磨砂无边框导航
         * ============================================================ */}
        <header className="sticky top-0 z-50 bg-neutral-0/95 backdrop-blur-xl">
          <div className="og-header">
            <Link to="/" className="og-logo">
              <img src="/favicon.svg" width="39" height="39" alt="" />
              <span>{brand}</span>
            </Link>
            <DiscoveryNav aiCourses={aiCoursesEnabled} onAssistant={showAssistant ? handleOpenWebAssistant : undefined} />
            <div className="flex items-center justify-end gap-1">
              {!home && !isActive('/admin') && (
                <IconButton
                  variant="default"
                  className="hidden md:flex"
                  onClick={() => setIsSearchOpen(true)}
                  aria-label="打开搜索(⌘K)"
                  title="搜索(⌘K)"
                >
                  <Search className="w-4 h-4" />
                </IconButton>
              )}

              {user ? (
                <>
                  <Link to="/dashboard" className="og-login" aria-current={isActive('/dashboard') || isActive('/profile') ? 'page' : undefined} aria-label="我的学习与报名">
                    我的
                  </Link>
                  {user.role === 'admin' && (
                    <Link
                      to="/admin"
                      className="p-2 hidden sm:flex min-h-[44px] min-w-[44px] rounded-full items-center justify-center hover:bg-neutral-100 transition-colors text-neutral-600 hover:text-neutral-900"
                      title="管理后台"
                      aria-label="管理后台"
                    >
                      <Settings className="w-4 h-4" />
                    </Link>
                  )}
                  <IconButton
                    variant="default"
                    className="hidden sm:flex"
                    onClick={handleLogout}
                    title="退出登录"
                    aria-label="退出登录"
                  >
                    <LogOut className="w-4 h-4" />
                  </IconButton>
                </>
              ) : (
                <Link to={`/auth/login${authQuery}`} className="og-login">
                  登录
                </Link>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="focus:outline-none">
          {/* P0-6 + 后续懒加载路由 fallback — 顶部 nav 不闪,主区域显示骨架 */}
          <Suspense fallback={<RouteFallback />}>{children}</Suspense>
        </main>

        {/* P1-2: 全局 ⌘K 搜索弹层 */}
        {isSearchOpen && (
          <Suspense fallback={null}>
            <CommandPalette open onClose={() => setIsSearchOpen(false)} />
          </Suspense>
        )}

        <SiteFooter aiCoursesEnabled={aiCoursesEnabled} brand={brand} />
        {/* 桌面 AI 助手悬浮钮：首页与管理后台隐藏，规则不变 */}
        {!home && !isActive('/admin') && showAssistant && <button
          type="button"
          onClick={handleOpenWebAssistant}
          className="fixed right-6 bottom-6 hidden h-11 px-4 items-center justify-center gap-2 rounded-full bg-neutral-0/90 backdrop-blur-xl border border-neutral-200 text-neutral-900 shadow-md transition-colors hover:border-brand-300 md:flex z-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          aria-label="打开 AI 网页助手"
          title="AI 网页助手"
          data-testid="web-assistant-fab"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-brand-500" />
          <span className="text-xs font-medium">AI 助手</span>
        </button>}

        {/* ============================================================
         * 移动端 bottom tab(< 768px 显示)
         * 5 宫格:发现 / 黑客松 / 课程 / 创作 / 我的
         * 当前路由高亮 #171717 (brutalist 主色)
         * 首页同样常驻,仅管理后台隐藏
         * ============================================================ */}
        {!isActive('/admin') && (
          <nav
            className={cn(
              'md:hidden fixed bottom-0 inset-x-0 z-50 bg-neutral-0/95 dark:bg-neutral-100/95 backdrop-blur border-t border-neutral-200',
              // UX-AUDIT-2026-09-11 C-12: WebAssistant 抽屉打开时隐藏 bottom tab，避免
              // (a) 抽屉下方还能看到 5 宫格形成两层 "AI 高亮" 视觉冗余
              // (b) mobile bottom sheet 顶部 20vh 透出底层页面
              isAssistantOpen && 'hidden',
            )}
            aria-label="主导航"
            aria-hidden={isAssistantOpen || undefined}
          >
            <div className="grid grid-cols-5 py-2 pb-[env(safe-area-inset-bottom)]">
              <BottomTabLink to="/" label="发现" icon={Home} active={isActive('/') || isActive('/discover')} />
              <BottomTabLink
                to="/hackathons"
                label="黑客松"
                icon={Trophy}
                active={isActive('/hackathons')}
              />
              <BottomTabLink to="/courses" label="课程" icon={BookOpen} active={isActive('/courses')} />
              <BottomTabLink to="/create" label="创作" icon={PenLine} active={isActive('/create')} />
              <BottomTabLink
                to="/dashboard"
                label="我的"
                icon={UserIcon}
                active={
                  isActive('/profile') || isActive('/dashboard') || isActive('/login') || isActive('/auth')
                }
              />
            </div>
          </nav>
        )}
        {isAssistantOpen && (
          <Suspense fallback={null}>
            <WebAssistantDrawer />
          </Suspense>
        )}
      </div>
    </BrandContext.Provider>
  );
}

// 移动 bottom tab 单个 item — P1-3 触摸目标 ≥ 44px(iOS HIG)
function BottomTabLink({
  to,
  label,
  icon: Icon,
  active,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
}) {
  return (
    <Link
      to={to}
      className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] min-w-[48px] py-1.5 px-2 transition-colors ${
        active
          ? 'text-brand-900 font-semibold'
          : 'text-neutral-600 dark:text-neutral-600 hover:text-neutral-900'
      }`}
      aria-current={active ? 'page' : undefined}
    >
      <Icon className="w-5 h-5" />
      <span className="text-[10px] font-medium leading-tight">{label}</span>
    </Link>
  );
}

// React.lazy() 路由的 Suspense fallback — 顶部 nav 不闪,
// 主区域显示轻量骨架,避免白屏(LCP 友好)
function RouteFallback() {
  return (
    <div role="status" aria-label="加载中" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <Skeleton className="h-10 w-2/3 mb-6" />
      <Skeleton className="h-4 w-full mb-2" count={3} />
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Skeleton variant="rectangle" className="h-48" />
        <Skeleton variant="rectangle" className="h-48" />
        <Skeleton variant="rectangle" className="h-48" />
      </div>
    </div>
  );
}

/**
 * SiteFooter — CMS-driven 公共 footer
 *  - brand statement / version: site_settings.brand.footer.*
 *  - 3 列: useList('footer-columns')
 */
function SiteFooter({ aiCoursesEnabled, brand }: { aiCoursesEnabled: boolean; brand: string }) {
  const columns = useFooterColumns(aiCoursesEnabled);
  const { data: siteData } = useSiteSettings(['brand.footer.tagline']);
  const tagline = pickSite(
    siteData,
    'brand.footer.tagline',
    'zh-CN',
    '学完仍然不会做？让 AI 时代的能力可被看见。',
  );
  const icp = import.meta.env.VITE_ICP?.trim();
  const versionTag = `v${__APP_VERSION__}`;
  return (
    <footer className="py-8 pb-24 md:py-12 border-t border-neutral-200/80 bg-neutral-50/70">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="hidden md:grid grid-cols-2 md:grid-cols-5 gap-8">
          <div className="col-span-2">
            <div className="flex items-center gap-2 mb-3">
              <img src="/favicon.svg" width="24" height="24" alt="" />
              <span className="font-medium tracking-tight text-neutral-900">{brand}</span>
            </div>
            <p className="text-sm text-neutral-600 max-w-xs leading-relaxed">
              {tagline.replace('SecondPlanet', brand)}
            </p>
          </div>
          {columns.map((col) => (
            <div key={col.title}>
              <h4 className="text-sm font-medium mb-3 text-neutral-900">{col.title}</h4>
              <ul className="space-y-2 text-sm text-neutral-600">
                {col.links.map((link) => {
                  // 外链 (http/https) 用 <a>,内链用 <Link>
                  if (link.path.startsWith('http')) {
                    return (
                      <li key={link.path}>
                        <a
                          href={link.path}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:text-neutral-900 transition"
                        >
                          {link.label}
                        </a>
                      </li>
                    );
                  }
                  return (
                    <li key={link.label + link.path}>
                      <Link to={link.path} className="hover:text-neutral-900 transition">
                        {link.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <div className="md:mt-8 md:pt-8 md:pr-36 md:border-t md:border-neutral-200/80 text-xs text-neutral-500 flex flex-wrap items-center justify-between gap-4">
          <span>
            © 2026 {brand}
            {icp ? ` · 备案号 ${icp}` : ''}
          </span>
          <span>{versionTag}</span>
        </div>
      </div>
    </footer>
  );
}
