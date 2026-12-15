import { categories, expired, useDiscovery } from '../features/home/discovery';
/**
 * SearchPage — P1-2 全站搜索结果页
 *
 * URL: /search?q=langchain
 *
 * 结构:
 *   - 顶部:大搜索词(读 URL ?q=) + 命中数
 *   - 4 tab:全部 (default) / 课程 / 学位 / 黑客松 / 讲师
 *   - 列表:内联卡片(按 type 渲染对应卡片,简化复用 P0-5 home 的风格)
 *   - 加载:Skeleton (rectangle h-32 count=6)
 *   - 0 结果:EmptyState
 *
 * 响应式:与 HomePage / mock 一致 — 走 token + grid
 *
 * 设计约束:
 *   - 不引新依赖,复用 P0-4 基础组件 + searchApi
 *   - 后端尚未暴露可验证的时间字段，因此不展示无效的“最新”排序
 *   - 暗色:全部走 token
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search as SearchIcon,
  BookOpen,
  GraduationCap,
  Trophy,
  User as UserIcon,
  ArrowUpRight,
  MapPin,
} from 'lucide-react';
import { Skeleton } from '../components/ui/Skeleton';
import { EmptyState } from '../components/ui/EmptyState';
import { Input } from '../components/ui/Input';
import { buttonClassName } from '../components/ui/Button';
import { searchAll, groupResults, type SearchResult, type SearchResultType } from '../lib/searchApi';
import { cn } from '../lib/cn';
import { CourseCoverArt, resolveHackathonArtwork } from '../features/home/WorkspaceCovers';

const TYPE_TABS: { key: SearchResultType | 'all'; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'course', label: '课程' },
  { key: 'degree', label: '学习路径' },
  { key: 'hackathon', label: '黑客松' },
  { key: 'instructor', label: '讲师' },
];

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get('q') ?? '';
  const requestedType = searchParams.get('type');
  const urlType: SearchResultType | 'all' = TYPE_TABS.some((tab) => tab.key === requestedType)
    ? requestedType as SearchResultType | 'all'
    : 'all';

  const [input, setInput] = useState(urlQ);
  const [debouncedQ, setDebouncedQ] = useState(urlQ);
  const [activeType, setActiveType] = useState<SearchResultType | 'all'>(urlType);

  // 同步 URL → state
  useEffect(() => {
    setInput(urlQ);
    setDebouncedQ(urlQ);
  }, [urlQ]);
  useEffect(() => {
    setActiveType(urlType);
  }, [urlType]);

  // 输入 debounce 300ms(比 CommandPalette 慢一点,毕竟大页面)
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(input);
      // 同步到 URL(不刷页面)
      const next = new URLSearchParams(searchParams);
      if (input.trim()) next.set('q', input.trim());
      else next.delete('q');
      setSearchParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // 拉数据(用 URL 上的 q,确保 SSR / 直链可重现)
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['search-page', debouncedQ],
    queryFn: () => searchAll(debouncedQ),
    enabled: debouncedQ.trim().length > 0,
    staleTime: 30_000,
  });

  // 按 tab 过滤
  const groups = useMemo(() => {
    if (!data) return [];
    const g = groupResults(data.results);
    if (activeType === 'all') return g;
    return g.filter((x) => x.type === activeType);
  }, [data, activeType]);

  const { entries } = useDiscovery();
  const keyword = debouncedQ.trim().toLowerCase();
  const community = entries.filter(item => keyword && !expired(item, Date.now()) &&
    [categories[item.kind], item.title, item.summary, item.topic].join(' ').toLowerCase().includes(keyword));
  const totalCount = useMemo(() => {
    if (!data) return community.length;
    return community.length + data.counts.course + data.counts.degree + data.counts.hackathon + data.counts.instructor;
  }, [data, community.length]);

  const handleTypeChange = (t: SearchResultType | 'all') => {
    setActiveType(t);
    const next = new URLSearchParams(searchParams);
    if (t === 'all') next.delete('type');
    else next.set('type', t);
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="bg-neutral-50 min-h-[60vh]">
      {/* 顶部 header */}
      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-6">
          <h1 className="og-title og-star">
            {urlQ ? `搜索「${urlQ}」` : '全站搜索'}
          </h1>
          <p className="mt-1.5 text-sm text-neutral-500">
            {isLoading
              ? '搜索中...'
              : urlQ
                ? `共找到 ${totalCount} 条结果`
                : '输入关键词开始搜索'}
            {data?.hasFailures && (
              <span className="ml-2 text-warning-700">(部分服务暂不可用)</span>
            )}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDebouncedQ(input);
            }}
            className="mt-5 max-w-xl"
          >
            <Input
              type="search"
              size="lg"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="搜索课程 / 学习路径 / 黑客松 / 讲师..."
              leftIcon={<SearchIcon className="w-4 h-4" />}
              fullWidth
            />
          </form>
        </div>
      </section>

      {/* 结果类型筛选 */}
      <section className="bg-neutral-0 border-b border-neutral-200/80 og-toolstrip">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 flex-nowrap" role="tablist" aria-label="搜索结果类型">
            {TYPE_TABS.map((t) => {
              const count = t.key === 'all'
                ? totalCount
                : data?.counts[t.key as SearchResultType] ?? 0;
              const active = activeType === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleTypeChange(t.key)}
                  className={cn(
                    'shrink-0 whitespace-nowrap px-3.5 py-1.5 text-xs font-semibold transition-colors rounded-full',
                    active
                      ? 'bg-neutral-900 text-neutral-0'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
                  )}
                >
                  {t.label}
                  <span className={cn('ml-1.5 font-mono', active ? 'text-neutral-200' : 'text-neutral-400')}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 列表 */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-16">
        {isLoading || isFetching ? (
          <div className="grid sm:grid-cols-2 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Card key={i} className="overflow-hidden">
                <Skeleton variant="rectangle" className="h-32 w-full" />
                <div className="mt-3 space-y-2">
                  <Skeleton variant="text" />
                  <Skeleton variant="text" count={2} />
                </div>
              </Card>
            ))}
          </div>
        ) : !(activeType === 'all' && community.length) && groups.every((g) => g.items.length === 0) ? (
          <EmptyState
            icon={<SearchIcon className="w-6 h-6" />}
            title={urlQ ? '没找到相关内容' : '请输入搜索词'}
            description={
              urlQ
                ? '试试其他关键词,例如「LangChain」「RAG」「Agent」'
                : '用 ⌘K 调出全站搜索,或在搜索框输入关键字'
            }
            action={
              urlQ ? (
                <Link to="/courses" className={buttonClassName({ variant: 'primary', size: 'md' })}>
                  浏览全部课程
                </Link>
              ) : null
            }
          />
        ) : (
          <div className="space-y-10">
            {activeType === 'all' && community.length > 0 && <section>
              <h2 className="text-lg font-bold">项目与社区</h2>
              {community.map((row, i) => <Link to={row.href} key={i} className="block py-4 border-b border-neutral-200 break-words">
                <span className="text-sm text-neutral-600">{categories[row.kind]} · </span>
                <strong>{row.title} ↗</strong><p className="text-sm">{row.summary}</p>
              </Link>)}
            </section>}
            {groups.map((g) => {
              if (g.items.length === 0) return null;
              return (
                <div key={g.type}>
                  {activeType === 'all' && (
                    <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
                      <TypeIcon type={g.type} />
                      {TYPE_LABEL[g.type]}
                      <span className="text-xs font-mono text-neutral-400">
                        ({g.items.length})
                      </span>
                    </h2>
                  )}
                  <div className="grid sm:grid-cols-2 gap-5">
                    {g.items.map((item) => (
                      <ResultCard key={`${g.type}-${item.id}`} item={item} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

// =============================================================
// 内部小组件
// =============================================================

const TYPE_LABEL: Record<SearchResultType, string> = {
  course: '课程',
  degree: '学习路径',
  hackathon: '黑客松',
  instructor: '讲师',
};

function TypeIcon({ type }: { type: SearchResultType }) {
  const className = 'w-4 h-4 text-neutral-900';
  switch (type) {
    case 'course':
      return <BookOpen className={className} />;
    case 'degree':
      return <GraduationCap className={className} />;
    case 'hackathon':
      return <Trophy className={className} />;
    case 'instructor':
      return <UserIcon className={className} />;
  }
}

// 简单 Card 包装(Skeleton 用的)
function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-2xl bg-neutral-0 border border-neutral-200/80 p-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

// 渲染单个结果(按 type 走不同卡片样式)
function ResultCard({ item }: { item: SearchResult }) {
  switch (item.type) {
    case 'course':
      return <CourseResultCard item={item} />;
    case 'degree':
      return <DegreeResultCard item={item} />;
    case 'hackathon':
      return <HackathonResultCard item={item} />;
    case 'instructor':
      return <InstructorResultCard item={item} />;
  }
}

function CourseResultCard({ item }: { item: SearchResult }) {
  return (
    <Link
      to={item.href}
      className="group rounded-2xl bg-neutral-0 border border-neutral-200/80 p-3 hover:border-neutral-300 hover:shadow-sm transition-[border-color,box-shadow] flex flex-col"
    >
      <CourseCoverArt
        variant="card"
        title={item.title}
        thumbnail={item.thumbnail}
        tags={item.meta}
        priceLabel={item.badge}
        className="aspect-[16/10] h-auto max-h-40 rounded-xl"
      />
      <div className="pt-3 px-1 flex-1 flex flex-col">
        <h3 className="font-semibold text-base text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-1">
          {item.title}
        </h3>
        {item.subtitle && (
          <p className="mt-1 text-xs text-neutral-500 line-clamp-2">{item.subtitle}</p>
        )}
      </div>
    </Link>
  );
}

function DegreeResultCard({ item }: { item: SearchResult }) {
  return (
    <Link
      to={item.href}
      className="group rounded-2xl bg-neutral-0 border border-neutral-200/80 hover:border-neutral-300 hover:shadow-sm transition-[border-color,box-shadow] p-5 flex flex-col"
    >
      <div className="flex items-center gap-2 mb-2.5">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-neutral-100 text-neutral-700 text-[11px] font-medium rounded-full">
          <GraduationCap className="w-3 h-3" /> 学习路径
        </span>
        {item.badge && (
          <span
            className={cn(
              'text-[11px] font-semibold',
              item.badge === '免费' ? 'text-brand-700' : 'text-neutral-700',
            )}
          >
            {item.badge}
          </span>
        )}
      </div>
      <h3 className="font-semibold text-base text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-1">
        {item.title}
      </h3>
      {item.subtitle && (
        <p className="mt-1.5 text-sm text-neutral-600 line-clamp-2">
          {item.subtitle}
        </p>
      )}
      <div className="mt-auto pt-3 flex items-center justify-between text-xs text-neutral-500 border-t border-neutral-200/70">
        {item.meta ? (
          <span className="font-mono">{item.meta}</span>
        ) : (
          <span />
        )}
        <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
      </div>
    </Link>
  );
}

function HackathonResultCard({ item }: { item: SearchResult }) {
  const posterSrc = resolveHackathonArtwork(item.title);
  return (
    <Link
      to={item.href}
      className="group rounded-2xl bg-neutral-0 border border-neutral-200/80 hover:border-neutral-300 hover:shadow-sm transition-[border-color,box-shadow] p-4 flex items-center gap-4"
    >
      <div className="w-24 h-20 rounded-xl overflow-hidden bg-neutral-100 shrink-0">
        <img src={posterSrc} alt={item.title} className="w-full h-full object-cover" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 mb-1.5">
          <span
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-full',
              item.badge === '进行中'
                ? 'bg-brand-50 text-brand-700'
                : item.badge === '即将开始'
                  ? 'bg-info-100 text-info-700'
                  : 'bg-neutral-100 text-neutral-600',
            )}
          >
            <Trophy className="w-3 h-3" /> {item.badge ?? '即将开始'}
          </span>
        </div>
        <h3 className="font-semibold text-base text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-1">
          {item.title}
        </h3>
        <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500">
          {item.meta && (
            <span className="flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3" />
              <span className="truncate">{item.meta}</span>
            </span>
          )}
        </div>
      </div>
      <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-900 shrink-0" />
    </Link>
  );
}

function InstructorResultCard({ item }: { item: SearchResult }) {
  // 拿首字当头像 placeholder
  const initial = item.title.charAt(0).toUpperCase();
  return (
    <Link
      to={item.href}
      className="group rounded-2xl bg-neutral-0 border border-neutral-200/80 hover:border-neutral-300 hover:shadow-sm transition-[border-color,box-shadow] p-5 flex items-start gap-4"
    >
      <div className="w-12 h-12 rounded-full bg-brand-50 flex items-center justify-center text-brand-700 text-lg font-bold shrink-0">
        {initial}
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-base text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-1">
          {item.title}
        </h3>
        {item.subtitle && (
          <p className="mt-0.5 text-sm text-neutral-600 line-clamp-1">
            {item.subtitle}
          </p>
        )}
        {item.meta && (
          <p className="mt-2 text-xs text-neutral-500 font-mono">
            {item.meta}
          </p>
        )}
      </div>
      <ArrowUpRight className="w-4 h-4 text-neutral-400 group-hover:text-neutral-900 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0 mt-1" />
    </Link>
  );
}
