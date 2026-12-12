/**
 * InstructorListPage — 讲师墙 (公开, /instructors)
 *
 * 2026-08-04 新建: 之前只有详情页, 没列表入口, 学员发现讲师只能靠
 * Home 段 / 课程详情 / 搜索。
 *
 * 关键能力:
 *   - 专长 chip 筛选 (后端 /instructors/expertises 拉, 8 宫格)
 *   - 搜索 (按 name / title / headline, 走 query 串, 300ms debounce)
 *   - 排序 (推荐 / 名字 / 最新, 默认推荐 = orderIndex asc)
 *   - 卡片: 头像 + 名字 + title + headline + 专长 chip + 课程数
 *   - 整卡可点, 跳到 /instructors/:slug
 *
 * 复用组件: SearchInput / Skeleton / EmptyState / QueryErrorState / Seo
 * (跟 CourseListPage 风格统一 — brutalist 硬边 + #171717 hover)
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search as SearchIcon, BookOpen, X as XIcon, GraduationCap } from 'lucide-react';
import { Seo } from '../../components/Seo';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { SearchInput } from '../../components/ui/SearchInput';
import { Button } from '../../components/ui/Button';
import { QueryErrorState } from '../../components/QueryErrorState';
import { instructorsApi, type InstructorSummary } from '../../lib/instructorsApi';
import { cn } from '../../lib/cn';

type SortKey = 'orderIndex' | 'name' | 'recent';

const SORT_OPTIONS: Array<{ key: SortKey; label: string }> = [
  { key: 'orderIndex', label: '推荐' },
  { key: 'name', label: '姓名' },
  { key: 'recent', label: '最新' },
];

export function InstructorListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get('q') ?? '';
  const urlExpertise = searchParams.get('expertise') ?? '';
  const urlSort = (searchParams.get('sort') as SortKey) || 'orderIndex';
  const urlPage = Number(searchParams.get('page') ?? '1') || 1;

  const [searchInput, setSearchInput] = useState(urlSearch);
  const [activeExpertiseId, setActiveExpertiseId] = useState<string>(urlExpertise);
  const [sort, setSort] = useState<SortKey>(urlSort);
  const [page, setPage] = useState<number>(urlPage);

  // 300ms debounce: searchInput → 推到 URL → 触发 query
  useEffect(() => {
    const handle = setTimeout(() => {
      const next = new URLSearchParams(searchParams);
      if (searchInput) next.set('q', searchInput);
      else next.delete('q');
      next.delete('page'); // 搜过重置到第 1 页
      setSearchParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  // 同步: 外部 URL 变化时, 同步本地 state (后退按钮等)
  useEffect(() => {
    setSearchInput(urlSearch);
    setActiveExpertiseId(urlExpertise);
    setSort(urlSort);
    setPage(urlPage);
  }, [urlSearch, urlExpertise, urlSort, urlPage]);

  // 专长列表
  const expertisesQuery = useQuery({
    queryKey: ['instructors', 'expertises'],
    queryFn: () => instructorsApi.listExpertises(),
    staleTime: 5 * 60_000,
  });

  // 讲师列表
  const listQuery = useQuery({
    queryKey: ['instructors', 'list', { search: urlSearch, expertiseIds: activeExpertiseId ? [activeExpertiseId] : [], sort, page }],
    queryFn: () =>
      instructorsApi.list({
        search: urlSearch || undefined,
        expertiseIds: activeExpertiseId ? [activeExpertiseId] : undefined,
        sort,
        page,
        limit: 24,
      }),
    placeholderData: (prev) => prev,
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const totalPages = listQuery.data?.totalPages ?? 1;
  const expertises = expertisesQuery.data ?? [];

  const hasActiveFilter = Boolean(urlSearch || activeExpertiseId);

  const setUrlParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <Seo
        title="讲师"
        description="来自一线的 AI / 云 / 安全 / 产品 讲师 — 正在写代码、做产品的人，不是 PPT 复读机"
        path="/instructors"
      />

      {/* ───── Header + 横向筛选区（对齐 CourseListPage） ───── */}
      <section className="og-band">
        <div className="mx-auto max-w-6xl px-4 pt-7 pb-5 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="og-title og-star">
                讲师
              </h1>
              <p className="mt-1 text-sm text-neutral-500">
                按专长查找讲师，查看教学经历与公开课程。
              </p>
            </div>

            <div className="w-full sm:max-w-xs shrink-0">
              <SearchInput
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜索讲师名字 / 头衔 / 一句话简介…"
                leftAddon={<SearchIcon className="h-4 w-4" />}
                ariaLabel="搜索讲师"
                fullWidth
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 min-w-0">
              {expertisesQuery.isLoading ? (
                <div className="flex gap-2">
                  <Skeleton className="h-7 w-16 rounded-full" />
                  <Skeleton className="h-7 w-20 rounded-full" />
                  <Skeleton className="h-7 w-20 rounded-full" />
                </div>
              ) : (
                <>
                  <Chip
                    active={!activeExpertiseId}
                    onClick={() => setUrlParam('expertise', null)}
                    label="全部"
                  />
                  {expertises.map((e) => (
                    <Chip
                      key={e.id}
                      active={activeExpertiseId === e.id}
                      onClick={() => setUrlParam('expertise', e.id === activeExpertiseId ? null : e.id)}
                      label={e.label}
                    />
                  ))}
                </>
              )}

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setSearchParams(new URLSearchParams(), { replace: true });
                  }}
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs text-neutral-500 hover:text-neutral-900 transition-colors"
                >
                  <XIcon className="h-3.5 w-3.5" /> 清除筛选
                </button>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-1.5">
              {SORT_OPTIONS.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setUrlParam('sort', o.key === 'orderIndex' ? null : o.key)}
                  className={cn(
                    'inline-flex h-8 items-center rounded-full px-3 text-xs font-medium transition-colors',
                    sort === o.key
                      ? 'bg-neutral-900 text-neutral-0'
                      : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ───── 主体 ───── */}
      <main className="mx-auto max-w-6xl px-4 py-8 pb-16 sm:px-6 lg:px-8">
        <div className="mb-5 flex items-center justify-between text-xs text-neutral-500 tabular-nums">
          <span>共 {total} 位讲师</span>
        </div>

        {listQuery.isError ? (
          <QueryErrorState
            error={listQuery.error}
            onRetry={() => listQuery.refetch()}
            title="无法加载讲师列表"
          />
        ) : listQuery.isLoading ? (
          <InstructorGridSkeleton />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="没有匹配的讲师"
            description="试试清除筛选, 或换个搜索词。"
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((inst) => (
              <InstructorCard key={inst.id} instructor={inst} />
            ))}
          </div>
        )}

        {/* 分页 */}
        {totalPages > 1 && (
          <div className="mt-10 flex items-center justify-center gap-2 text-sm">
            <Button
              variant="secondary"
              size="sm"
              disabled={page <= 1}
              onClick={() => setUrlParam('page', String(Math.max(1, page - 1)))}
            >
              上一页
            </Button>
            <span className="text-neutral-500 tabular-nums">
              {page} / {totalPages}
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setUrlParam('page', String(Math.min(totalPages, page + 1)))}
            >
              下一页
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}

function Chip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 whitespace-nowrap inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
        active
          ? 'bg-neutral-900 text-neutral-0'
          : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
      )}
    >
      {label}
    </button>
  );
}

function InstructorCard({ instructor }: { instructor: InstructorSummary }) {
  return (
    <Link
      to={`/instructors/${instructor.slug}`}
      className="group flex h-full flex-col rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm transition-colors hover:border-neutral-300"
    >
      <div className="flex items-start gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-50 text-xl font-bold text-brand-700">
          {instructor.avatarUrl ? (
            <img src={instructor.avatarUrl} alt={`${instructor.name} 的头像`} className="h-full w-full object-cover" />
          ) : (
            instructor.name.charAt(0)
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-bold text-neutral-900 group-hover:text-brand-700 transition-colors">
            {instructor.name}
          </h3>
          {instructor.title && (
            <p className="mt-0.5 truncate text-xs text-neutral-500">
              {[instructor.title, instructor.company].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      </div>

      {instructor.headline && (
        <p className="mt-4 line-clamp-2 text-sm leading-6 text-neutral-600">
          {instructor.headline}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-1.5">
        {instructor.expertiseLinks.slice(0, 3).map(({ expertise }) => (
          <span key={expertise.id} className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
            {expertise.label}
          </span>
        ))}
        {instructor.expertiseLinks.length > 3 && (
          <span className="text-[11px] text-neutral-500">+{instructor.expertiseLinks.length - 3}</span>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between border-t border-neutral-200/70 pt-3.5 mt-5 text-xs text-neutral-500">
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="h-3.5 w-3.5 text-brand-700" />
          {instructor._count.courseLinks} 门课程
        </span>
        {instructor.yearsOfExperience != null && (
          <span>{instructor.yearsOfExperience} 年经验</span>
        )}
      </div>
    </Link>
  );
}

function InstructorGridSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-3 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5">
          <div className="flex items-start gap-4">
            <Skeleton variant="circle" className="h-14 w-14" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          </div>
          <Skeleton className="h-12 w-full" />
          <div className="flex gap-1.5">
            <Skeleton className="h-5 w-12 rounded-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
