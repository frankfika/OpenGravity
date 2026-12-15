import { markdownSummary } from '../../lib/markdownSummary';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  PlayCircle,
  Sparkles,
  Users,
} from 'lucide-react';
import { Seo } from '../../components/Seo';
import { EmptyState } from '../../components/ui/EmptyState';
import { QueryErrorState } from '../../components/QueryErrorState';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../lib/cn';
import api from '../../lib/api';
import type { NanoDegreeWithPath } from '@secondplanet/shared-types';
import { getPathTheme, PATH_ICON_MAP } from './pathThemes';

type MyEnrollment = {
  id: string;
  courseId?: string | null;
  degreeId?: string | null;
};

export function DegreeListPage() {
  const user = useAuthStore((s) => s.user);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const { data: degrees, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['degrees'],
    queryFn: async () => {
      const { data } = await api.get<NanoDegreeWithPath[]>('/api/v1/degrees');
      return data;
    },
    retry: 0,
  });

  const { data: myEnrollments = [] } = useQuery({
    queryKey: ['enrollments', 'me', user?.id],
    queryFn: async () => {
      try {
        const { data } = await api.get<MyEnrollment[]>('/api/v1/enrollments/me');
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    enabled: !!user,
    retry: 0,
  });

  const enrolledDegreeIds = new Set(
    myEnrollments.map((e) => e.degreeId).filter((id): id is string => Boolean(id)),
  );
  const enrolledCourseIds = new Set(
    myEnrollments.map((e) => e.courseId).filter((id): id is string => Boolean(id)),
  );

  const handleJumpToTrack = (degreeId: string) => {
    setHighlightedId(degreeId);
    const el = document.getElementById(`roadmap-${degreeId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const headline = '学习路径';
  const sub =
    '区别于单门技能课：按阶段递进通关，一条路线打通岗位级能力栈。先看清阶段路线与结业交付，再沿路径逐阶攻克。';

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo title={headline} description={sub} path="/degrees" />

      {/* 温暖浅色页头 + 轻量锚点胶囊条 */}
      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h1 className="og-title og-star">
                {headline}
              </h1>
              <p className="mt-1.5 text-sm sm:text-base text-neutral-600 max-w-2xl leading-relaxed">
                {sub}
              </p>
            </div>
            {!isLoading && !isError && (degrees?.length ?? 0) > 0 && (
              <span className="inline-flex items-center self-start sm:self-auto rounded-full border border-neutral-200 bg-neutral-50 px-3.5 py-1.5 text-xs font-medium text-neutral-700 tabular-nums shrink-0">
                共 {degrees?.length} 条学习路径
              </span>
            )}
          </div>

          {!isLoading && !isError && (degrees?.length ?? 0) > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              {degrees?.map((degree, idx) => {
                const theme = getPathTheme(degree.title, idx);
                const Icon = PATH_ICON_MAP[theme.iconKey];
                const isSelected = highlightedId === degree.id;
                const stageCount = degree.stats?.courseCount ?? degree.courses.length;

                return (
                  <button
                    key={degree.id}
                    type="button"
                    onClick={() => handleJumpToTrack(degree.id)}
                    className={cn(
                      'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors',
                      isSelected
                        ? 'bg-neutral-900 text-neutral-0'
                        : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-neutral-900',
                    )}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-[200px]">{degree.title}</span>
                    <span
                      className={cn(
                        'text-[11px] tabular-nums',
                        isSelected ? 'text-neutral-300' : 'text-neutral-500',
                      )}
                    >
                      {stageCount} 阶
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 路线列表 */}
      <section className="py-8 sm:py-10 pb-20">
        {isError ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <QueryErrorState
              error={error}
              onRetry={() => refetch()}
              title="无法加载学习路径"
              description="请检查网络后重试"
            />
          </div>
        ) : isLoading ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden animate-pulse"
              >
                <div className="h-32 bg-neutral-50 border-b border-neutral-200/70" />
                <div className="p-6 grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                  <div className="h-28 rounded-xl bg-neutral-100" />
                </div>
              </div>
            ))}
          </div>
        ) : (degrees?.length ?? 0) === 0 ? (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <EmptyState
              icon={<GraduationCap className="w-5 h-5" />}
              title="暂无学习路径"
              description="学习路径即将上线，敬请期待。"
            />
          </div>
        ) : (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            {degrees?.map((degree, idx) => {
              const theme = getPathTheme(degree.title, idx);
              const Icon = PATH_ICON_MAP[theme.iconKey];
              const isFree = degree.costType === 'free' || degree.costType === 'charity';
              const isDegreeEnrolled = enrolledDegreeIds.has(degree.id);
              const isHighlighted = highlightedId === degree.id;

              return (
                <article
                  id={`roadmap-${degree.id}`}
                  key={degree.id}
                  className={cn(
                    'scroll-mt-24 rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden shadow-sm transition-shadow',
                    isHighlighted && cn('ring-2', theme.ringClass, theme.borderAccentClass),
                  )}
                >
                  {/* 路径头部 */}
                  <div className="border-b border-neutral-200/70 bg-neutral-0 px-5 sm:px-6 py-5 sm:py-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <span
                          className={cn(
                            'inline-flex w-8 h-8 rounded-xl items-center justify-center',
                            theme.iconBoxClass,
                          )}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
                            theme.pillClass,
                          )}
                        >
                          {theme.tierLabel}
                        </span>
                        {isFree ? (
                          <span className="inline-flex items-center rounded-full bg-brand-50 text-brand-700 px-2.5 py-0.5 text-xs font-semibold">
                            免费开放
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-neutral-900 text-neutral-0 px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums">
                            ¥{Number(degree.price).toFixed(0)}
                          </span>
                        )}
                        {isDegreeEnrolled && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-xs font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> 已加入
                          </span>
                        )}
                      </div>

                      <Link to={`/degrees/${degree.id}`} className="inline-block group">
                        <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 group-hover:text-brand-700 transition-colors">
                          {degree.title}
                        </h2>
                      </Link>
                      <p className="mt-1.5 text-sm text-neutral-600 leading-relaxed max-w-3xl">
                        {markdownSummary(degree.description ?? '')}
                      </p>

                      {/* 适合人群 + 路线体量指标 */}
                      <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200/80 bg-neutral-50/70 px-3 py-1 text-xs text-neutral-700">
                          <Sparkles className="w-3.5 h-3.5 shrink-0 text-brand-700" />
                          <span className="font-semibold text-neutral-900">适合人群：</span>
                          <span>{theme.audience}</span>
                        </span>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-neutral-500 tabular-nums px-1">
                          <span className="inline-flex items-center gap-1">
                            <BookOpen className="w-3.5 h-3.5 text-neutral-400" />
                            {degree.stats.courseCount} 阶段
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <PlayCircle className="w-3.5 h-3.5 text-neutral-400" />
                            {degree.stats.totalLessons} 课时
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-neutral-400" />
                            约 {degree.stats.estimatedHours} 小时
                          </span>
                          {degree.stats.totalLearners > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5 text-neutral-400" />
                              {degree.stats.totalLearners} 人在学
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <Link
                        to={`/degrees/${degree.id}`}
                        className="inline-flex w-full md:w-auto h-10 items-center justify-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-5 text-xs sm:text-sm font-semibold hover:bg-brand-900 transition-colors"
                      >
                        <span>{isDegreeEnrolled ? '继续路径' : '查看完整路径'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>

                  {/* 连接式里程碑阶段管道 */}
                  <div className="p-5 sm:p-6 bg-neutral-0">
                    {degree.courses.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-neutral-200 py-8 text-center text-xs text-neutral-500">
                        路线阶段课程正在编排中
                      </div>
                    ) : (
                      <>
                        {/* Desktop (lg+): 水平阶段管线 */}
                        <div
                          className={cn(
                            'hidden lg:grid lg:gap-4',
                            degree.courses.length <= 2
                              ? 'lg:grid-cols-2'
                              : degree.courses.length === 3
                                ? 'lg:grid-cols-3'
                                : 'lg:grid-cols-4',
                          )}
                        >
                          {degree.courses.map((c, cIdx) => {
                            const courseEnrolled = isDegreeEnrolled || enrolledCourseIds.has(c.id);
                            const isLast = cIdx === degree.courses.length - 1;
                            return (
                              <div key={c.id} className="min-w-0 flex flex-col">
                                {/* 顶部节点与连接轨 */}
                                <div className="flex items-center mb-2.5">
                                  <span
                                    className={cn(
                                      'shrink-0 w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs font-semibold',
                                      theme.nodeClass,
                                    )}
                                  >
                                    {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')}
                                  </span>
                                  <div className="flex-1 border-t border-neutral-200 mx-2" />
                                  {!isLast && (
                                    <span
                                      aria-hidden="true"
                                      className="shrink-0 w-5 h-5 rounded-full border border-neutral-200 bg-neutral-50 flex items-center justify-center text-neutral-400"
                                    >
                                      <ChevronRight className="w-3 h-3" />
                                    </span>
                                  )}
                                </div>

                                {/* 阶段课程卡 */}
                                <Link
                                  to={`/courses/${c.id}`}
                                  className="group flex-1 rounded-xl border border-neutral-200/80 bg-neutral-50/70 hover:bg-neutral-0 hover:border-neutral-300 hover:shadow-sm p-4 flex flex-col justify-between transition-colors"
                                >
                                  <div>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-mono font-semibold text-brand-700">
                                        第 {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')} 阶
                                      </span>
                                      {courseEnrolled ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-semibold">
                                          <CheckCircle2 className="w-3 h-3" /> 已加入
                                        </span>
                                      ) : (
                                        <ArrowRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-brand-700 group-hover:translate-x-0.5 transition-transform" />
                                      )}
                                    </div>
                                    <h3 className="mt-2 text-sm font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-2 leading-snug">
                                      {c.title}
                                    </h3>
                                  </div>

                                  <div className="mt-3 pt-2.5 border-t border-neutral-200/60 flex items-center justify-between gap-2 text-xs text-neutral-500 tabular-nums">
                                    <span>
                                      {c.lessonCount} 课时 · {c.duration}
                                    </span>
                                    <span className="truncate max-w-[84px]">{c.instructor}</span>
                                  </div>
                                </Link>
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop 结业达成能力通栏 */}
                        <div className="hidden lg:block mt-4">
                          <Link
                            to={`/degrees/${degree.id}`}
                            className="group rounded-xl border border-brand-300/60 bg-brand-50/50 hover:bg-brand-50 px-5 py-3.5 flex items-center justify-between gap-4 transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <span className="shrink-0 w-8 h-8 rounded-full bg-brand-700 text-ink-fg flex items-center justify-center">
                                <Award className="w-4 h-4" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-brand-700">
                                  结业达成能力
                                </div>
                                <p className="text-sm font-semibold text-neutral-900 truncate mt-0.5">
                                  {theme.outcome}
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-brand-700">
                              查看路径详情 <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                            </span>
                          </Link>
                        </div>

                        {/* Mobile / Tablet (< lg): 垂直左侧脊柱时间线 */}
                        <div className="lg:hidden relative pl-9 space-y-3">
                          <div
                            aria-hidden="true"
                            className="absolute left-3.5 top-3 bottom-3 border-l border-neutral-200"
                          />
                          {degree.courses.map((c, cIdx) => {
                            const courseEnrolled = isDegreeEnrolled || enrolledCourseIds.has(c.id);
                            return (
                              <div key={c.id} className="relative">
                                <span
                                  className={cn(
                                    'absolute -left-9 top-3.5 w-7 h-7 rounded-full flex items-center justify-center font-mono text-xs font-semibold ring-4 ring-neutral-0',
                                    theme.nodeClass,
                                  )}
                                >
                                  {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')}
                                </span>

                                <Link
                                  to={`/courses/${c.id}`}
                                  className="group block rounded-xl border border-neutral-200/80 bg-neutral-50/70 hover:bg-neutral-0 hover:border-neutral-300 p-3.5 transition-colors"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-mono font-semibold text-brand-700">
                                      第 {String(c.stepNumber ?? cIdx + 1).padStart(2, '0')} 阶
                                    </span>
                                    {courseEnrolled ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-semibold">
                                        <CheckCircle2 className="w-3 h-3" /> 已加入
                                      </span>
                                    ) : (
                                      <ChevronRight className="w-4 h-4 text-neutral-400" />
                                    )}
                                  </div>
                                  <h3 className="mt-1 text-sm font-semibold text-neutral-900 leading-snug">
                                    {c.title}
                                  </h3>
                                  <div className="mt-2 flex items-center gap-2 text-xs text-neutral-500 tabular-nums">
                                    <span>{c.lessonCount} 课时</span>
                                    <span>·</span>
                                    <span>{c.duration}</span>
                                    <span>·</span>
                                    <span className="truncate">{c.instructor}</span>
                                  </div>
                                </Link>
                              </div>
                            );
                          })}

                          {/* 移动端结业达成能力 */}
                          <div className="relative">
                            <span className="absolute -left-9 top-3.5 w-7 h-7 rounded-full bg-brand-700 text-ink-fg flex items-center justify-center ring-4 ring-neutral-0">
                              <Award className="w-3.5 h-3.5" />
                            </span>
                            <div className="rounded-xl border border-brand-300/60 bg-brand-50/50 p-3.5">
                              <div className="text-xs font-semibold text-brand-700">
                                结业达成能力
                              </div>
                              <p className="mt-1 text-xs sm:text-sm font-semibold text-neutral-900 leading-relaxed">
                                {theme.outcome}
                              </p>
                            </div>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
