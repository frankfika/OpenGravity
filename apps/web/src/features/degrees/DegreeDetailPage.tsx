import { markdownSummary } from '../../lib/markdownSummary';
import { MarkdownContent } from '../../components/MarkdownContent';
import { BrandContext } from '../../lib/brand';
import { useContext, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Seo } from '../../components/Seo';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  Compass,
  PlayCircle,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import api from '../../lib/api';
import { useAuthStore } from '../../stores/authStore';
import { cn } from '../../lib/cn';
import type { NanoDegreeWithPath } from '@secondplanet/shared-types';
import { Button, buttonClassName } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { CourseCoverArt } from '../home/WorkspaceCovers';
import { PurchaseModal } from './PurchaseModal';
import { getPathTheme, PATH_ICON_MAP } from './pathThemes';

export function DegreeDetailPage() {
  const brand = useContext(BrandContext);
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthStore();
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const { data: degree, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['degree', id],
    queryFn: async () => {
      const { data } = await api.get<NanoDegreeWithPath>(`/api/v1/degrees/${id}`);
      return data;
    },
    enabled: !!id,
    retry: 1,
  });

  const { data: myEnrollments } = useQuery({
    queryKey: ['enrollments', 'me'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/enrollments/me');
      return data as Array<{ id: string; degreeId?: string | null; courseId?: string | null }>;
    },
    enabled: !!user,
    retry: 0,
  });

  if (isLoading) {
    return (
      <div className="bg-neutral-50 min-h-screen">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <Skeleton variant="text" className="h-4 w-32" />
          <Skeleton variant="rectangle" className="h-72 w-full rounded-2xl" />
          <Skeleton variant="rectangle" className="h-96 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (isError) {
    const status = (error as { response?: { status?: number }; message?: string })?.response?.status;
    return (
      <div className="bg-neutral-50 min-h-screen">
        <div className="max-w-2xl mx-auto px-4 py-28 text-center">
          <h2 className="text-2xl font-bold text-neutral-900 mb-2">学习路径加载失败</h2>
          <p className="text-sm text-neutral-600 mb-6">
            {status === 404 ? '该学习路径不存在或已下架' : '网络请求失败，请稍后重试'}
          </p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="primary" size="md" onClick={() => refetch()}>
              重试
            </Button>
            <Link to="/degrees" className={buttonClassName({ variant: 'secondary', size: 'md' })}>
              返回学习路径
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!degree) {
    return (
      <div className="bg-neutral-50 min-h-screen">
        <div className="max-w-2xl mx-auto px-4 py-28 text-center">
          <h2 className="text-2xl font-bold text-neutral-900 mb-2">学习路径不存在</h2>
          <p className="text-sm text-neutral-600 mb-6">链接可能已失效，去列表看看其他学习路径。</p>
          <Link to="/degrees" className={buttonClassName({ variant: 'primary', size: 'md' })}>
            回到学习路径
          </Link>
        </div>
      </div>
    );
  }

  const theme = getPathTheme(degree.title);
  const ThemeIcon = PATH_ICON_MAP[theme.iconKey];
  const enrolled = !!myEnrollments?.some((e) => e.degreeId === id);
  const isFree = degree.costType === 'free' || degree.costType === 'charity';
  const learningPoints = (() => {
    try {
      const parsed = JSON.parse(degree.learningPoints);
      return Array.isArray(parsed) ? (parsed as string[]) : [];
    } catch {
      return [];
    }
  })();

  const courseCount = degree.stats?.courseCount ?? degree.courses.length;
  const totalLessons = degree.stats?.totalLessons ?? 0;
  const estimatedHours = degree.stats?.estimatedHours ?? 0;
  const totalLearners = degree.stats?.totalLearners ?? 0;

  const scrollToStage = (courseId: string) => {
    const el = document.getElementById(`stage-${courseId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="bg-neutral-50 min-h-screen text-neutral-900">
      <Seo
        title={`${degree.title} — 学习路径`}
        description={markdownSummary(degree.description ?? '学习路径详情页')}
        path={`/degrees/${degree.id}`}
        image={degree.thumbnail || undefined}
        type="article"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: degree.title,
          description: degree.description,
          provider: { '@type': 'Organization', name: brand },
          offers: {
            '@type': 'Offer',
            category: degree.costType === 'free' ? 'Free' : 'Paid',
            price: degree.costType === 'free' ? 0 : Number(degree.price),
            priceCurrency: 'CNY',
          },
        }}
      />

      {/* 温暖浅色 Hero */}
      <section className="og-band">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8 sm:pb-10">
          <Link
            to="/degrees"
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors mb-5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>返回学习路径</span>
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
            {/* 左侧：路径定位、适用人群、能力交付与阶段总览进度条 */}
            <div className="md:col-span-7 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span
                  className={cn(
                    'inline-flex w-8 h-8 rounded-xl items-center justify-center',
                    theme.iconBoxClass,
                  )}
                >
                  <ThemeIcon className="w-4 h-4" />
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
                    ¥{degree.price}
                  </span>
                )}
                {enrolled && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 text-ink-fg px-2.5 py-0.5 text-xs font-semibold">
                    <CheckCircle2 className="w-3 h-3" /> 已加入学习
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 leading-tight">
                {degree.title}
              </h1>
              <MarkdownContent>{degree.description ?? ''}</MarkdownContent>

              {/* 双栏定位与能力交付说明 */}
              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-500">
                    <Compass className="w-3.5 h-3.5 text-brand-700" />
                    <span>适合人群</span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm font-medium text-neutral-900 leading-relaxed">
                    {theme.audience}
                  </p>
                </div>

                <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-500">
                    <Target className="w-3.5 h-3.5 text-brand-700" />
                    <span>结业达成能力</span>
                  </div>
                  <p className="mt-1 text-xs sm:text-sm font-medium text-neutral-900 leading-relaxed">
                    {theme.outcome}
                  </p>
                </div>
              </div>

              {/* 路线总览进度条 */}
              {degree.courses.length > 0 && (
                <div className="mt-5">
                  <div className="text-xs font-medium text-neutral-500 mb-2">
                    路线总览 · 点击跳至对应阶段
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {degree.courses.map((c, idx) => (
                      <div key={c.id} className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => scrollToStage(c.id)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200/80 bg-neutral-0 px-2.5 py-1 text-xs font-medium text-neutral-800 hover:border-neutral-300 hover:bg-neutral-50 transition-colors"
                        >
                          <span
                            className={cn(
                              'w-4 h-4 rounded-full text-[10px] font-mono font-bold inline-flex items-center justify-center',
                              theme.nodeClass,
                            )}
                          >
                            {String(c.stepNumber ?? idx + 1).padStart(2, '0')}
                          </span>
                          <span className="max-w-[140px] truncate">{c.title}</span>
                        </button>
                        {idx < degree.courses.length - 1 && (
                          <ChevronRight className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 右侧：路径通行证 */}
            <div className="md:col-span-5">
              <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 sm:p-6 shadow-sm">
                <div className="flex items-center justify-between gap-2 pb-4 border-b border-neutral-200/70">
                  <div>
                    <div className="text-xs font-semibold text-neutral-900">
                      路径通行证
                    </div>
                    <div className="text-xs font-medium text-brand-700 mt-0.5">
                      {theme.tierLabel}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'w-9 h-9 rounded-xl flex items-center justify-center',
                      theme.iconBoxClass,
                    )}
                  >
                    <ThemeIcon className="w-4 h-4" />
                  </span>
                </div>

                {/* 统计 2x2 栅格 */}
                <div className="grid grid-cols-2 gap-3 py-4 border-b border-neutral-200/70 tabular-nums">
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200/60 px-3 py-2.5">
                    <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                      <BookOpen className="w-3 h-3" /> 总阶段数
                    </div>
                    <div className="mt-1 text-base font-bold text-neutral-900">
                      {courseCount} 门课程
                    </div>
                  </div>
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200/60 px-3 py-2.5">
                    <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                      <PlayCircle className="w-3 h-3" /> 总课时
                    </div>
                    <div className="mt-1 text-base font-bold text-neutral-900">
                      {totalLessons} 课时
                    </div>
                  </div>
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200/60 px-3 py-2.5">
                    <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                      <Clock className="w-3 h-3" /> 预计学时
                    </div>
                    <div className="mt-1 text-base font-bold text-neutral-900">
                      约 {estimatedHours} 小时
                    </div>
                  </div>
                  <div className="rounded-xl bg-neutral-50 border border-neutral-200/60 px-3 py-2.5">
                    <div className="text-[11px] text-neutral-500 flex items-center gap-1">
                      <Users className="w-3 h-3" /> 在学人数
                    </div>
                    <div className="mt-1 text-base font-bold text-neutral-900">
                      {totalLearners > 0 ? `${totalLearners} 人` : '首批开放'}
                    </div>
                  </div>
                </div>

                {/* 定价 / 状态与主 CTA */}
                <div className="pt-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-medium text-neutral-500">路径加入方式</span>
                    {enrolled ? (
                      <span className="text-sm font-bold text-brand-700">已解锁全部阶段课程</span>
                    ) : isFree ? (
                      <span className="text-lg font-bold text-brand-700">免费加入</span>
                    ) : (
                      <span className="text-xl font-bold font-mono text-neutral-900 tabular-nums">
                        ¥{degree.price}
                      </span>
                    )}
                  </div>

                  {enrolled ? (
                    <Link
                      to={
                        degree.courses[0]
                          ? `/dashboard/learning/${degree.courses[0].id}`
                          : '/dashboard'
                      }
                      className="inline-flex w-full h-11 items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg px-6 font-semibold text-sm hover:bg-brand-900 transition-colors"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>已报名，继续学习</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  ) : user ? (
                    <button
                      type="button"
                      onClick={() => setPurchaseOpen(true)}
                      className="inline-flex w-full h-11 items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-6 font-semibold text-sm hover:bg-brand-900 transition-colors"
                    >
                      <span>{isFree ? '免费加入学习' : `立即购买 ¥${degree.price}`}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <Link
                      to={`/auth/login?from=${encodeURIComponent(`/degrees/${degree.id}`)}`}
                      className="inline-flex w-full h-11 items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-6 font-semibold text-sm hover:bg-brand-900 transition-colors"
                    >
                      <span>登录后加入</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  )}

                  <p className="text-[11px] text-neutral-500 text-center">
                    加入路径后可按顺序或自由跳转学习全部阶段课程
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 主体：学习路线图 + 你将掌握的能力 */}
      <section className="py-8 sm:py-10 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* 学习路线图 */}
          <div className="lg:col-span-8">
            <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-neutral-900">
                  学习路线图（{degree.courses.length} 阶段）
                </h2>
              </div>
              <span className="text-xs text-neutral-500">按推荐顺序逐阶推进，点击课程直达详情</span>
            </div>

            {degree.courses.length === 0 ? (
              <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 text-center py-20 text-neutral-500 text-sm">
                <BookOpen className="w-8 h-8 mx-auto mb-2 text-neutral-400" />
                该学习路径下暂无课程
              </div>
            ) : (
              <div className="relative pl-10 sm:pl-12 space-y-4">
                {/* 垂直里程碑脊柱 */}
                <div
                  aria-hidden="true"
                  className="absolute left-4 sm:left-5 top-4 bottom-6 border-l border-neutral-200"
                />

                {degree.courses.map((c, idx) => {
                  const courseEnrolled =
                    enrolled || !!myEnrollments?.some((e) => e.courseId === c.id);
                  const stepLabel = String(c.stepNumber ?? idx + 1).padStart(2, '0');

                  return (
                    <div
                      id={`stage-${c.id}`}
                      key={c.id}
                      className="relative scroll-mt-24"
                    >
                      {/* 里程碑序号节点 */}
                      <span
                        className={cn(
                          'absolute -left-10 sm:-left-12 top-5 w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-mono text-xs sm:text-sm font-semibold ring-4 ring-neutral-50 shadow-sm',
                          theme.nodeClass,
                        )}
                      >
                        {stepLabel}
                      </span>

                      <Link
                        to={`/courses/${c.id}`}
                        className="group block rounded-2xl border border-neutral-200/80 bg-neutral-0 p-4 sm:p-5 hover:border-neutral-300 hover:shadow-sm transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                          <div className="w-full sm:w-32 h-36 sm:h-24 shrink-0 rounded-xl overflow-hidden border border-neutral-200/70 bg-neutral-100">
                            <CourseCoverArt
                              variant="card"
                              title={c.title}
                              thumbnail={c.thumbnail}
                              className="w-full h-full"
                            />
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                              <span className="inline-flex items-center rounded-full bg-brand-50 text-brand-700 px-2.5 py-0.5 text-[11px] font-mono font-semibold">
                                第 {stepLabel} 阶
                              </span>
                              {courseEnrolled && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-semibold">
                                  <CheckCircle2 className="w-3 h-3" /> 已加入
                                </span>
                              )}
                            </div>

                            <h3 className="text-base sm:text-lg font-bold tracking-tight leading-snug text-neutral-900 group-hover:text-brand-700 transition-colors">
                              {c.title}
                            </h3>

                            {c.description && (
                              <p className="mt-1 text-xs sm:text-sm text-neutral-600 line-clamp-2 leading-relaxed">
                                {markdownSummary(c.description ?? '')}
                              </p>
                            )}

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-neutral-200/60">
                              <div className="text-xs text-neutral-500 flex items-center gap-2.5 flex-wrap tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <PlayCircle className="w-3.5 h-3.5" /> {c.lessonCount} 课时
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" /> {c.duration}
                                </span>
                                {c.learnerCount > 0 && (
                                  <span className="inline-flex items-center gap-1">
                                    <Users className="w-3.5 h-3.5" /> {c.learnerCount}
                                  </span>
                                )}
                                <span>· {c.instructor}</span>
                              </div>

                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 shrink-0 group-hover:translate-x-0.5 transition-transform">
                                <span>进入课程</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        </div>
                      </Link>
                    </div>
                  );
                })}

                {/* 最终里程碑：结业达成能力 */}
                <div className="relative pt-1">
                  <span className="absolute -left-10 sm:-left-12 top-5 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-brand-700 text-ink-fg flex items-center justify-center ring-4 ring-neutral-50 shadow-sm">
                    <Award className="w-4 h-4 sm:w-5 sm:h-5" />
                  </span>

                  <div className="rounded-2xl border border-brand-300/60 bg-brand-50/50 p-4 sm:p-5">
                    <div className="text-xs font-semibold text-brand-700">
                      结业达成能力
                    </div>
                    <p className="mt-1.5 text-sm sm:text-base font-bold text-neutral-900 leading-relaxed">
                      {theme.outcome}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 路径核心能力 */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-5">
            <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 sm:p-6 shadow-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-brand-700" />
                <h2 className="text-lg font-bold text-neutral-900">你将掌握的能力</h2>
              </div>
              <p className="mt-1 text-xs text-neutral-500 leading-relaxed">
                完成本路径所有阶段后形成的核心工程能力栈
              </p>

              {learningPoints.length > 0 ? (
                <div className="mt-4 space-y-2.5">
                  {learningPoints.map((p, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-3 rounded-xl border border-neutral-200/70 bg-neutral-50/70 p-3.5"
                    >
                      <div className="shrink-0 w-6 h-6 rounded-lg bg-brand-50 text-brand-700 text-[11px] font-mono font-bold flex items-center justify-center">
                        {String(i + 1).padStart(2, '0')}
                      </div>
                      <span className="text-xs sm:text-sm font-medium leading-relaxed text-neutral-900 pt-0.5">
                        {p}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-neutral-200/70 bg-neutral-50/70 p-4 text-xs text-neutral-600 leading-relaxed">
                  {theme.outcome}
                </div>
              )}

              <div className="mt-5 pt-4 border-t border-neutral-200/70 flex items-center justify-between text-xs text-neutral-500 tabular-nums">
                <span>路径总体量</span>
                <span className="font-semibold text-neutral-900">
                  {courseCount} 门课程 · {totalLessons} 课时 · 约 {estimatedHours}h
                </span>
              </div>
            </div>
          </aside>
        </div>
      </section>

      <PurchaseModal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        type="degree"
        itemId={degree.id}
        title={degree.title}
        price={degree.price}
        costType={degree.costType}
      />
    </div>
  );
}
