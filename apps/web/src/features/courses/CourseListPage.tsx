import { markdownSummary } from '../../lib/markdownSummary';
/**
 * CourseListPage — P1-2 升级版(按 mock-course-list.html 重写)
 *
 * 重大变化(相对前一版):
 *   1. URL ?q= 接真 search 状态,300ms debounce 实时拉取
 *   2. 左侧:完整筛选侧栏
 *      - 分类(LLM 应用 / RAG / Agent / MLOps / 基础理论 / AI 产品)
 *      - 难度(Beginner / Intermediate / Advanced / Expert)
 *      - 时长(4 档)
 *      - 收费(免费 / 付费 / 公益)  ← 原有 4 tab 升级成"收费"区块
 *      - 标签(动态从结果里提取 top 8)
 *      - 讲师(动态从结果里提取)
 *      - 评分(4.0+ / 3.0+ / 全部)
 *      - 清除全部筛选按钮
 *   3. 右侧:排序条(最新 / 最热门 / 评分)+ 计数
 *   4. 卡片:复用 P0-5 home 的 Card 风格(rounded-lg + hover #171717,brutalist 硬边)
 *   5. mobile:筛选侧栏折叠成顶部一行(可点开 filter sheet),排序条保留
 *   6. 暗色:全部走 token
 *
 * 排序由后端 /api/v1/courses?sort=popular|recent|rating 完成。
 * 评分筛选基于接口返回的真实 review 平均分。
 *
 * 设计约束:
 *   - 不引新依赖,复用 P0-4 Button/Card/EmptyState/Skeleton/Input + 现有 lucide
 *   - 4 个收费 tab 改为"收费"区块里的复选框(规格对齐 mock)
 *   - 旧 courseType 过滤器(自有/合作/公开/第三方)合并到"分类"区块作为补充
 */

import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Seo } from '../../components/Seo';
import {
  Search as SearchIcon,
  X as XIcon,
  SlidersHorizontal as FilterIcon,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import api from '../../lib/api';
import { Card } from '../../components/ui/Card';
import { Skeleton } from '../../components/ui/Skeleton';
import { EmptyState } from '../../components/ui/EmptyState';
import { SearchInput } from '../../components/ui/SearchInput';
import { Button } from '../../components/ui/Button';
import { QueryErrorState } from '../../components/QueryErrorState';
import { cn } from '../../lib/cn';
import { useEnum, useList, usePageSettings, useI18n, pickPage } from '../../lib/cms';
import { usePagination } from '../../hooks/usePagination';
import { CourseCoverArt } from '../home/WorkspaceCovers';

// =============================================================
// 类型(与 API 实际返回对齐)
// =============================================================
interface CourseInstructorLink {
  id: string;
  role: 'instructor' | 'mentor';
  isPrimary: boolean;
  instructor: {
    id: string;
    slug: string;
    name: string;
    avatarUrl?: string | null;
  };
}

interface Course {
  id: string;
  title: string;
  description: string;
  thumbnail: string;
  duration: string;
  instructor: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  costType: 'free' | 'paid' | 'charity';
  courseType: 'own' | 'partner' | 'public' | 'third_party';
  externalUrl?: string;
  price: number;
  tags: string;
  rating: number;
  reviewCount: number;
  enrollmentCount: number;
  createdAt: string;
  // 2026-08-04: 多讲师挂载 — 卡片上展示讲师头像, 跳讲师主页
  courseLinks?: CourseInstructorLink[];
}

type SortKey = 'popular' | 'recent' | 'rating';

// 时长档位(从 duration 字符串解析小时数 → 归类)
function durationBucket(d: string): 'lt4' | '4to8' | '8to12' | 'gt12' {
  const m = /([\d.]+)\s*h/i.exec(d ?? '');
  const hours = m ? parseFloat(m[1]) : 0;
  if (hours <= 0) return 'lt4';
  if (hours < 4) return 'lt4';
  if (hours < 8) return '4to8';
  if (hours < 12) return '8to12';
  return 'gt12';
}

const DURATION_LABELS: Record<ReturnType<typeof durationBucket>, string> = {
  lt4: '4 小时以内',
  '4to8': '4-8 小时',
  '8to12': '8-12 小时',
  gt12: '12 小时以上',
};

// 课程分类只来自后台 course_categories 表；空表显示空筛选，不伪造分类。
function useCategories() {
  const { data } = useList<{ key: string; label: string; isActive?: boolean }>('course-categories');
  return (data ?? [])
    .filter((category) => category.isActive !== false)
    .map((category) => ({ key: category.key, label: category.label }));
}

const LEVELS: Array<Course['level']> = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
// P0 (audit 2026-07-24): 删 inline FALLBACK_LEVEL_LABELS, useEnum('course_level') 内部
// course_level label 由 enum_translations 表提供。

// =============================================================
// 主组件
// =============================================================
export function CourseListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQ = searchParams.get('q') ?? '';
  const { getLabel: getLevelLabel } = useEnum('course_level');
  const levelLabel = (lv: Course['level']) => getLevelLabel(lv) || lv;

  // CMS-driven copy
  const CATEGORIES = useCategories();
  const { data: pageData } = usePageSettings('courses', [
    'list.h1', 'list.sub_template', 'list.search_placeholder',
    'list.sort_label', 'list.empty_title',
    'list.empty_title_template', 'list.empty_desc', 'list.clear_filters', 'list.loading',
  ]);
  const { t } = useI18n();
  const coursesH1 = pickPage(pageData, 'list.h1', 'zh-CN', t('courses.list.h1', '课程大厅'));

  const [input, setInput] = useState(urlQ);
  const [debouncedQ, setDebouncedQ] = useState(urlQ);
  const [costFilter, setCostFilter] = useState<Set<Course['costType']>>(new Set());
  const [selectedLevels, setSelectedLevels] = useState<Set<Course['level']>>(new Set());
  const [selectedDurations, setSelectedDurations] = useState<Set<ReturnType<typeof durationBucket>>>(new Set());
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [selectedInstructors, setSelectedInstructors] = useState<Set<string>>(new Set());
  const [minRating, setMinRating] = useState<0 | 3 | 4 | 5>(0);
  const [sort, setSort] = useState<SortKey>('popular');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // 同步 URL → input
  useEffect(() => {
    setInput(urlQ);
    setDebouncedQ(urlQ);
  }, [urlQ]);

  // debounce 300ms → 同步到 URL
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(input);
      const next = new URLSearchParams(searchParams);
      if (input.trim()) next.set('q', input.trim());
      else next.delete('q');
      setSearchParams(next, { replace: true });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // 搜索与排序交给后端；其余多选筛选基于当前结果客户端完成。
  const { data: courses, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['courses', debouncedQ, sort],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (debouncedQ.trim()) params.set('search', debouncedQ.trim());
      params.set('sort', sort);
      const { data } = await api.get<Course[]>(`/api/v1/courses?${params.toString()}`);
      return data;
    },
    staleTime: 30_000,
  });

  // 客户端筛选
  const filtered = useMemo(() => {
    if (!courses) return [];
    return courses.filter((c) => {
      if (costFilter.size > 0 && !costFilter.has(c.costType)) return false;
      if (selectedLevels.size > 0 && !selectedLevels.has(c.level)) return false;
      if (selectedDurations.size > 0 && !selectedDurations.has(durationBucket(c.duration))) return false;
      if (selectedTags.size > 0) {
        const courseTags = (c.tags ?? '').split(/[,，]/).map((t) => t.trim()).filter(Boolean);
        if (!courseTags.some((t) => selectedTags.has(t))) return false;
      }
      // 讲师筛选: 优先看 courseLinks 里挂的讲师, fallback 老字符串字段
      if (selectedInstructors.size > 0) {
        const linkedNames = (c.courseLinks ?? []).map((l) => l.instructor.name);
        const hits = [c.instructor, ...linkedNames].some((n) => selectedInstructors.has(n));
        if (!hits) return false;
      }
      if (minRating > 0 && (c.rating ?? 0) < minRating) return false;
      return true;
    });
  }, [courses, costFilter, selectedLevels, selectedDurations, selectedTags, selectedInstructors, minRating]);

  const sorted = filtered;

  // P1-4: 客户端分页(每页 24 条),先排序后分页
  const pagination = usePagination(sorted, { pageSize: 24 });

  // 动态提取:tag 频次(从结果里),instructor 列表
  const tagOptions = useMemo(() => {
    if (!courses) return [];
    const counts = new Map<string, number>();
    for (const c of courses) {
      (c.tags ?? '').split(/[,，]/).map((t) => t.trim()).filter(Boolean).forEach((t) => {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      });
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [courses]);

  const clearAll = () => {
    setCostFilter(new Set());
    setSelectedLevels(new Set());
    setSelectedDurations(new Set());
    setSelectedTags(new Set());
    setSelectedInstructors(new Set());
    setMinRating(0);
  };

  const activeFilterCount =
    costFilter.size +
    selectedLevels.size +
    selectedDurations.size +
    selectedTags.size +
    selectedInstructors.size +
    (minRating > 0 ? 1 : 0);

  return (
    <div className="bg-neutral-50 min-h-screen text-neutral-900">
      <Seo
        title={coursesH1}
        description="从系统化课程中找到你的下一步"
        path="/courses"
      />
      {/* Header + 单行横向筛选区（紧凑设计，手机首屏直达课程） */}
      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="og-title og-star">
                {coursesH1}
              </h1>
              <p className="mt-1 text-sm text-neutral-500">
                {courses
                  ? pickPage(pageData, 'list.sub_template', 'zh-CN', t('courses.list.sub', '从 {count} 门系统化课程中找到你的下一步'))
                      .replace('{count}', String(courses.length))
                  : isError
                    ? '课程服务暂时不可用，请稍后重试'
                    : pickPage(pageData, 'list.loading', 'zh-CN', t('common.loading', '加载课程中...'))}
              </p>
            </div>

            <form onSubmit={(e) => e.preventDefault()} className="w-full sm:max-w-xs shrink-0">
              <SearchInput
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={pickPage(pageData, 'list.search_placeholder', 'zh-CN', t('courses.list.search_placeholder', '搜索课程 / 讲师 / 技能'))}
                ariaLabel={t('courses.list.search_placeholder', '搜索课程 / 讲师 / 技能')}
                fullWidth
              />
            </form>
          </div>

          <div className="mt-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 min-w-0">
              {/* 收费类型胶囊(保留原生 checkbox 无障碍语义以兼容键盘与单测) */}
              {(['free', 'paid', 'charity'] as const).map((k) => {
                const active = costFilter.has(k);
                const labelText =
                  k === 'free'
                    ? t('course.cost.free', '免费')
                    : k === 'paid'
                      ? t('course.cost.paid', '付费')
                      : t('course.cost.charity', '公益');
                return (
                  <label
                    key={k}
                    className={cn(
                      'inline-flex shrink-0 items-center px-3.5 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors select-none whitespace-nowrap',
                      active
                        ? 'bg-neutral-900 text-neutral-0'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={active}
                      onChange={(e) => {
                        const next = new Set(costFilter);
                        if (e.target.checked) next.add(k);
                        else next.delete(k);
                        setCostFilter(next);
                      }}
                    />
                    <span>{labelText}</span>
                  </label>
                );
              })}

              {CATEGORIES.slice(0, 4).map((cat) => {
                const active = selectedTags.has(cat.key);
                return (
                  <button
                    key={cat.key}
                    type="button"
                    onClick={() => {
                      const next = new Set(selectedTags);
                      if (active) next.delete(cat.key);
                      else next.add(cat.key);
                      setSelectedTags(next);
                    }}
                    className={cn(
                      'shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors',
                      active
                        ? 'bg-neutral-900 text-neutral-0'
                        : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
                    )}
                  >
                    {cat.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                aria-expanded={mobileFiltersOpen}
                className={cn(
                  'shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors',
                  mobileFiltersOpen || activeFilterCount > costFilter.size
                    ? 'bg-brand-50 text-brand-700 border border-brand-300'
                    : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200 hover:text-neutral-900',
                )}
              >
                <FilterIcon className="w-3.5 h-3.5" />
                <span>{t('courses.filter.title', '更多筛选')}</span>
                {activeFilterCount > 0 && <span className="font-mono">({activeFilterCount})</span>}
                {mobileFiltersOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="shrink-0 whitespace-nowrap inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs text-neutral-500 hover:text-neutral-900 transition-colors"
                >
                  <XIcon className="w-3.5 h-3.5" />
                  <span>{t('courses.list.clear_all', '清除筛选')}</span>
                </button>
              )}
            </div>

            <div className="shrink-0 flex items-center gap-2">
              {!isError && (
                <span className="hidden md:inline text-xs text-neutral-500 tabular-nums">
                  {isLoading
                    ? t('common.loading.dots', '加载中…')
                    : `${sorted.length} 门`}
                </span>
              )}
              <select
                aria-label="课程排序"
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
                className="h-8 rounded-full border border-neutral-200 bg-neutral-0 px-3 text-xs font-medium text-neutral-800 outline-none focus:border-brand-500 cursor-pointer"
              >
                <option value="popular">最热门</option>
                <option value="recent">最新</option>
                <option value="rating">评分</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-8 pb-16">

        {/* 展开的高级筛选面板（默认收起，保持页面轻盈无负担） */}
        {mobileFiltersOpen && (
          <div className="mb-8 rounded-3xl border border-neutral-200/80 bg-neutral-50/70 p-5 sm:p-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-xs font-medium text-neutral-500 mb-2.5">{t('courses.filter.level', '难度')}</div>
              <div className="flex flex-wrap gap-1.5">
                {LEVELS.map((lv) => {
                  const active = selectedLevels.has(lv);
                  return (
                    <button
                      key={lv}
                      type="button"
                      onClick={() => {
                        const next = new Set(selectedLevels);
                        if (active) next.delete(lv);
                        else next.add(lv);
                        setSelectedLevels(next);
                      }}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                        active
                          ? 'bg-brand-500 text-ink-fg'
                          : 'bg-neutral-0 border border-neutral-200 text-neutral-600 hover:text-neutral-900',
                      )}
                    >
                      {levelLabel(lv)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-neutral-500 mb-2.5">{t('courses.filter.duration', '时长')}</div>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(DURATION_LABELS) as Array<ReturnType<typeof durationBucket>>).map((dk) => {
                  const active = selectedDurations.has(dk);
                  return (
                    <button
                      key={dk}
                      type="button"
                      onClick={() => {
                        const next = new Set(selectedDurations);
                        if (active) next.delete(dk);
                        else next.add(dk);
                        setSelectedDurations(next);
                      }}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                        active
                          ? 'bg-brand-500 text-ink-fg'
                          : 'bg-neutral-0 border border-neutral-200 text-neutral-600 hover:text-neutral-900',
                      )}
                    >
                      {DURATION_LABELS[dk]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-neutral-500 mb-2.5">{t('courses.filter.rating', '评分')}</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { v: 0, label: '全部' },
                  { v: 5, label: '★ 5.0' },
                  { v: 4, label: '★ 4.0+' },
                  { v: 3, label: '★ 3.0+' },
                ].map((opt) => {
                  const active = minRating === opt.v;
                  return (
                    <button
                      key={opt.v}
                      type="button"
                      onClick={() => setMinRating(opt.v as 0 | 3 | 4 | 5)}
                      className={cn(
                        'px-3 py-1 rounded-full text-xs font-medium transition-colors',
                        active
                          ? 'bg-brand-500 text-ink-fg'
                          : 'bg-neutral-0 border border-neutral-200 text-neutral-600 hover:text-neutral-900',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {tagOptions.length > 0 && (
              <div>
                <div className="text-xs font-medium text-neutral-500 mb-2.5">{t('courses.filter.tag', '技术标签')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {tagOptions.map(([tag]) => {
                    const active = selectedTags.has(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          const next = new Set(selectedTags);
                          if (active) next.delete(tag);
                          else next.add(tag);
                          setSelectedTags(next);
                        }}
                        className={cn(
                          'px-2.5 py-1 rounded-full text-xs transition-colors',
                          active
                            ? 'bg-brand-500 text-ink-fg'
                            : 'bg-neutral-0 border border-neutral-200 text-neutral-600 hover:text-neutral-900',
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 全宽三列课程网格 */}
        <div>
          {isError ? (
            <QueryErrorState error={error} onRetry={refetch} />
          ) : isLoading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Card key={i} padding="none" className="overflow-hidden">
                  <Skeleton variant="rectangle" className="aspect-video w-full rounded-none" />
                  <div className="p-5 space-y-3">
                    <Skeleton variant="text" />
                    <Skeleton variant="text" count={2} />
                  </div>
                </Card>
              ))}
            </div>
          ) : sorted.length === 0 ? (
            <EmptyState
              icon={<SearchIcon className="w-6 h-6" />}
              title={debouncedQ
                ? pickPage(pageData, 'list.empty_title_template', 'zh-CN', t('courses.list.empty_title_template', '没找到「{query}」相关课程'))
                    .replace('{query}', debouncedQ)
                : pickPage(pageData, 'list.empty_title', 'zh-CN', t('courses.list.empty_title', '没有匹配的课程'))}
              description={pickPage(pageData, 'list.empty_desc', 'zh-CN', t('courses.list.empty_desc', '试试调整筛选条件,或清空后重新搜索'))}
              action={
                <Button variant="primary" size="md" onClick={clearAll}>
                  {pickPage(pageData, 'list.clear_filters', 'zh-CN', t('courses.list.clear_filters', '清除筛选'))}
                </Button>
              }
            />
          ) : (
            <>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {pagination.pageItems.map((course) => (
                  <CourseCardLink key={course.id} course={course} />
                ))}
              </div>
              {pagination.totalPages > 1 && (
                <PaginationControl
                  currentPage={pagination.currentPage}
                  totalPages={pagination.totalPages}
                  total={pagination.total}
                  onPrev={pagination.prev}
                  onNext={pagination.next}
                  onGoto={pagination.goto}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// =============================================================
// 子组件
// =============================================================

function CourseCardLink({ course }: { course: Course }) {
  const isFree = course.costType === 'free';
  const isCharity = course.costType === 'charity';
  const { getLabel: getLevelLabel } = useEnum('course_level');
  const levelLabel = (lv: Course['level']) => {
    const label = getLevelLabel(lv);
    if (label && label !== lv) return label;
    const map: Record<Course['level'], string> = { Beginner: '入门', Intermediate: '进阶', Advanced: '高级', Expert: '专家' };
    return map[lv] ?? lv;
  };
  const priceLabel = isFree ? '免费' : isCharity ? '公益' : `¥${Number(course.price).toFixed(0)}`;
  const courseHref =
    course.externalUrl && course.courseType === 'third_party' ? course.externalUrl : `/courses/${course.id}`;
  const isExternal = !!(course.externalUrl && course.courseType === 'third_party');
  const primary = course.courseLinks?.find((l) => l.isPrimary)?.instructor ?? course.courseLinks?.[0]?.instructor;

  return (
    <div className="og-tile group relative p-3 flex flex-col">
      {isExternal ? (
        <a
          href={courseHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`查看课程：${course.title}（外部网站）`}
          className="absolute inset-0 z-[1] rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
        />
      ) : (
        <Link
          to={courseHref}
          aria-label={`查看课程：${course.title}`}
          className="absolute inset-0 z-[1] rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
        />
      )}

      <CourseCoverArt
        variant="card"
        title={course.title}
        thumbnail={course.thumbnail}
        tags={course.tags}
        priceLabel={priceLabel}
        className="aspect-[16/10] h-auto max-h-44 sm:max-h-48 rounded-xl"
      />

      <div className="pt-3 px-1 flex-1 flex flex-col">
        <h3 className="text-[15px] font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors leading-snug line-clamp-1">
          {course.title}
        </h3>
        <p className="mt-1 text-xs text-neutral-500 line-clamp-1">{markdownSummary(course.description ?? '')}</p>

        <div className="mt-auto pt-3 flex items-center justify-between gap-2 text-xs text-neutral-500">
          <div className="flex items-center gap-1.5 min-w-0">
            {primary ? (
              <Link
                to={`/instructors/${primary.slug}`}
                className="relative z-[2] truncate text-neutral-700 font-medium hover:underline"
              >
                {primary.name}
                {course.courseLinks && course.courseLinks.length > 1 && (
                  <span className="text-neutral-400 font-normal"> 等</span>
                )}
              </Link>
            ) : (
              <span className="truncate text-neutral-700">{course.instructor}</span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0 tabular-nums">
            <span>{levelLabel(course.level)}</span>
            <span>·</span>
            <span>{course.duration}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * PaginationControl — 公共分页控件(P1-4 配套 usePagination)
 * 简单前后翻页 + 跳页 + 总数,brutalist 硬边风格
 */
function PaginationControl({
  currentPage,
  totalPages,
  total,
  onPrev,
  onNext,
  onGoto,
}: {
  currentPage: number;
  totalPages: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onGoto: (page: number) => void;
}) {
  return (
    <nav
      className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5"
      aria-label="分页"
    >
      <div className="text-sm text-neutral-600">
        第 <span className="font-mono font-medium text-neutral-900">{currentPage}</span> / {totalPages} 页
        <span className="ml-2 font-mono">· 共 {total} 条</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onPrev}
          disabled={currentPage <= 1}
          aria-label="上一页"
          className="inline-flex min-h-10 items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> 上一页
        </button>
        <input
          type="number"
          min={1}
          max={totalPages}
          value={currentPage}
          onChange={(e) => {
            const n = parseInt(e.target.value, 10);
            if (!Number.isNaN(n)) onGoto(n);
          }}
          aria-label="跳到指定页"
          className="min-h-10 w-14 px-2 py-1.5 rounded-full text-xs font-mono text-center bg-neutral-0 border border-neutral-300"
        />
        <span className="text-xs text-neutral-600">/ {totalPages}</span>
        <button
          type="button"
          onClick={onNext}
          disabled={currentPage >= totalPages}
          aria-label="下一页"
          className="inline-flex min-h-10 items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium bg-neutral-0 border border-neutral-300 text-neutral-900 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          下一页 <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
}
