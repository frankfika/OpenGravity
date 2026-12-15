import { useBrandName } from '../../lib/brand';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Helmet } from 'react-helmet-async';
import { cn } from '../../lib/cn';
import api from '../../lib/api';
import { useSiteSettings, pickSite } from '../../lib/cms';

interface SiteStats {
  activeLearners: number;
  totalCourses: number;
  totalProjects: number;
  totalDegrees: number;
  activeHackathonCount: number;
  currentTermLabel: string;
}

function formatStatNumber(n: number): string {
  if (n >= 10000) {
    const v = n / 10000;
    return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}万`;
  }
  if (n >= 1000) {
    return n.toLocaleString('en-US');
  }
  return n.toString();
}

export function AuthShell({ children }: { children: ReactNode }) {
  // 公开站点统计 — 来自 /api/v1/site/stats
  const { data: stats } = useQuery({
    queryKey: ['site', 'stats'],
    queryFn: async () => {
      const { data } = await api.get<SiteStats>('/api/v1/site/stats');
      return data;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // CMS-driven brand copy.
  const { data: siteData } = useSiteSettings([
    'brand.auth.shell_headline',
    'brand.auth.shell_sub_template',
    'brand.nav.back_home',
  ]);
  const brand = useBrandName();
  const shellHeadline = pickSite(
    siteData,
    'brand.auth.shell_headline',
    'zh-CN',
    '学完仍然不会做？\n让 AI 时代的能力\n可被看见。',
  ).replace('SecondPlanet', brand);
  const shellSubTpl = pickSite(
    siteData,
    'brand.auth.shell_sub_template',
    'zh-CN',
    '{count} 名工程师、创业者、CTO 在这里把 AI 能力变成可被验证的作品。',
  );
  // 统计接口返回不完整结构时不能让整页崩掉(此前 undefined.toString() 直接白屏)——
  // 拿不到可靠数字就退回兜底文案。
  const learnerCount =
    typeof stats?.activeLearners === 'number' && Number.isFinite(stats.activeLearners)
      ? formatStatNumber(stats.activeLearners)
      : null;
  const shellSub = learnerCount === null && shellSubTpl.includes('{count}')
    ? '登录后继续学习、报名活动和管理作品。' : shellSubTpl.replace('{count}', learnerCount ?? '');

  return (
    <div className="min-h-screen og-auth text-neutral-900 flex flex-col">
      <Helmet>
        <title>{shellHeadline.replace(/\n/g, ' ')}</title>
        <meta name="description" content={shellSub} />
        <meta property="og:title" content={shellHeadline.replace(/\n/g, ' ')} />
        <meta property="og:description" content={shellSub} />
        <meta property="og:type" content="website" />
      </Helmet>
      {/* 极简轻盈顶栏 */}
      <header className="px-4 sm:px-6 pt-4">
        <div className="max-w-5xl mx-auto h-12 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2">
            <img src="/favicon.svg" width="28" height="28" alt="" />
            <span className="text-lg font-bold tracking-tight">{brand}</span>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100/80 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {pickSite(siteData, 'brand.nav.back_home', 'zh-CN', '返回首页')}
          </Link>
        </div>
      </header>

      {/* 主体:居中日光磨砂单卡片 (TodayAI / Apple 极简风格) */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[420px] rounded-3xl border border-neutral-200 bg-neutral-0 p-6 sm:p-9 shadow-lg">
          {children}
        </div>
      </main>
    </div>
  );
}

/**
 * AuthTabSwitcher — 登录/注册 双 tab(共享组件)
 */
export function AuthTabSwitcher({
  current,
  loginHref,
  registerHref,
}: {
  current: 'login' | 'register';
  loginHref: string;
  registerHref: string;
}) {
  const linkClass = (active: boolean) =>
    cn(
      'flex-1 py-2 rounded-full text-sm font-medium transition-colors duration-150 text-center',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
      active
        ? 'bg-neutral-0 text-neutral-900 shadow-sm'
        : 'text-neutral-500 hover:text-neutral-900',
    );

  return (
    <div
      role="tablist"
      aria-label="登录 / 注册"
      className="flex items-center gap-1 p-1 rounded-full bg-neutral-100/90 mb-7"
    >
      <Link
        to={loginHref}
        role="tab"
        aria-selected={current === 'login'}
        className={linkClass(current === 'login')}
      >
        登录
      </Link>
      <Link
        to={registerHref}
        role="tab"
        aria-selected={current === 'register'}
        className={linkClass(current === 'register')}
      >
        注册
      </Link>
    </div>
  );
}
