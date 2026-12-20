import { DocumentTextArea } from '../../components/DocumentTextArea';
import { markdownSummary } from '../../lib/markdownSummary';
import { MarkdownContent } from '../../components/MarkdownContent';
import { buttonClassName } from '../../components/ui/Button';
import { BrandContext } from '../../lib/brand';
import { useContext, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, Link } from 'react-router-dom';
import {
  User as UserIcon,
  BookOpen,
  PlayCircle,
  FileText,
  Code,
  Link as LinkIcon,
  Video,
  Music,
  Lock,
  CheckCircle2,
  Circle,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  Star,
  CircleAlert,
  CheckCircle2 as CheckIcon,
  Clock3,
  MessageSquare,
  PenLine,
} from 'lucide-react';
import api from '../../lib/api';
import { progressApi } from '../../lib/progressApi';
import { practicesApi } from '../../lib/practicesApi';
import { reviewsApi, type Review } from '../../lib/reviewsApi';
import { useAuthStore } from '../../stores/authStore';
import { ProgressRing } from '../../components/ProgressRing';
import { QueryErrorState } from '../../components/QueryErrorState';
import { PurchaseModal } from '../degrees/PurchaseModal';
import { Seo } from '../../components/Seo';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { CourseCoverArt } from '../home/WorkspaceCovers';
import { parseCourseTags, parseStringList } from '../../lib/courseTags';
import { isDirectVideoUrl, normalizeEmbeddedVideoUrl } from '../../lib/videoUrl';
import { extractErrorMessage } from '../../lib/apiError';
import { buildCompletionCelebration, type CompletionReward } from '../../lib/progressCelebration';
import { PracticeSubmissionForm } from './PracticeSubmissionForm';
import type { PracticeCompletion, PracticeProject } from '@secondplanet/shared-types';
import type { CreatePageState } from '../topics/CreatePage';

interface CourseInstructorLink {
  id: string;
  role: 'instructor' | 'mentor';
  isPrimary: boolean;
  instructor: {
    id: string;
    slug: string;
    name: string;
    nameEn?: string | null;
    title?: string | null;
    headline?: string | null;
    avatarUrl?: string | null;
    company?: string | null;
    publishedAt?: string | null;
    expertiseLinks: Array<{ expertise: { id: string; key: string; label: string } }>;
  };
}

interface Course {
  id: string;
  title: string;
  description: string;
  learningPoints: string;
  instructor: string;
  level: string;
  duration: string;
  thumbnail: string;
  tags: string;
  costType: 'free' | 'paid' | 'charity';
  courseType: 'own' | 'partner' | 'public' | 'third_party';
  externalUrl?: string;
  price: number;
  chapters: Chapter[];
  // 2026-08-04: 多讲师/导师挂载 (新表, course.instructor 字符串作为 fallback)
  courseLinks?: CourseInstructorLink[];
}

interface Chapter {
  id: string;
  title: string;
  description?: string;
  orderIndex: number;
  lessons: Lesson[];
}

interface Lesson {
  id: string;
  title: string;
  description?: string;
  videoUrl?: string;
  isPreview: boolean;
  orderIndex: number;
  resources: Resource[];
}

interface Resource {
  id: string;
  title: string;
  url: string;
  type: 'pdf' | 'code' | 'link' | 'video' | 'audio';
  isLocked: boolean;
}

interface Toast {
  id: number;
  /** points = 积分奖励 / badge = 徽章解锁 / success = 通用成功提示 / error = 失败提示 */
  type: 'points' | 'badge' | 'success' | 'error';
  message: string;
}

function resourceIcon(type: Resource['type']) {
  switch (type) {
    case 'pdf':
      return <FileText className="w-4 h-4" />;
    case 'code':
      return <Code className="w-4 h-4" />;
    case 'link':
      return <LinkIcon className="w-4 h-4" />;
    case 'video':
      return <Video className="w-4 h-4" />;
    case 'audio':
      return <Music className="w-4 h-4" />;
  }
}

function resourceLabel(type: Resource['type']) {
  return { pdf: 'PDF', code: '代码', link: '链接', video: '视频', audio: '音频' }[type];
}

function formatCourseLevel(level?: string): string {
  switch (level) {
    case 'Beginner':
      return '入门';
    case 'Intermediate':
      return '进阶';
    case 'Advanced':
      return '高级';
    case 'Expert':
      return '专家';
    default:
      return level || '课程';
  }
}

const joinClass = buttonClassName({ size: 'lg', className: 'w-full md:w-auto md:min-w-[200px]' });
export function CourseDetailPage() {
  const brand = useContext(BrandContext);
  const { id } = useParams<{ id: string }>();
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<
    'overview' | 'syllabus' | 'instructors' | 'resources' | 'practices' | 'reviews'
  >('overview');
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  // 页面内 toast(积分 / 徽章 / 成功提示)。3 秒后自动消失。
  const pushToast = (type: Toast['type'], message: string) => {
    const toastId = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id: toastId, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, 3000);
  };

  // P1-5: 完成课时 / 实践项目后的积分与徽章庆祝提示。
  const celebrate = (result: CompletionReward | null | undefined, fallbackMessage?: string) => {
    const messages = buildCompletionCelebration(result);
    if (messages.length === 0) {
      if (fallbackMessage) pushToast('success', fallbackMessage);
      return;
    }
    for (const message of messages) {
      pushToast(message.includes('徽章') ? 'badge' : 'points', message);
    }
  };

  const { data: course, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['course', id],
    queryFn: async () => {
      const { data } = await api.get<Course>(`/api/v1/courses/${id}`);
      return data;
    },
    enabled: !!id,
  });

  const { data: courseProgress } = useQuery({
    queryKey: ['course-progress', id],
    queryFn: () => progressApi.getCourseProgress(id!),
    enabled: !!id && !!user,
  });

  const { data: myProgress } = useQuery({
    queryKey: ['my-progress'],
    queryFn: () => progressApi.getMyProgress(),
    enabled: !!user,
  });

  const { data: myEnrollments } = useQuery({
    queryKey: ['enrollments', 'me'],
    queryFn: async () => {
      const { data } = await api.get('/api/v1/enrollments/me');
      return data as Array<{ id: string; courseId?: string | null; degreeId?: string | null }>;
    },
    enabled: !!user,
  });

  const enrolled = !!myEnrollments?.some((e) => e.courseId === id);
  const isUnlocked = course?.costType === 'free' || course?.costType === 'charity' || enrolled;

  const { data: publicPracticeProjects = [] } = useQuery<PracticeProject[]>({
    queryKey: ['practices', 'course', id],
    queryFn: () => practicesApi.getProjectsByCourse(id!),
    enabled: !!id,
  });

  const { data: accessiblePracticeProjects } = useQuery<PracticeProject[]>({
    queryKey: ['practices', 'course', id, 'accessible'],
    queryFn: () => practicesApi.getAccessibleProjectsByCourse(id!),
    enabled: !!id && !!user && !!isUnlocked,
  });

  const practiceProjects = accessiblePracticeProjects ?? publicPracticeProjects;

  const { data: practiceProgress = [] } = useQuery<PracticeCompletion[]>({
    queryKey: ['practices', 'progress', id],
    queryFn: () => practicesApi.getUserProgress(id),
    enabled: !!id && !!user && !!isUnlocked,
  });

  const startPracticeMutation = useMutation({
    mutationFn: (projectId: string) => practicesApi.startProject(projectId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['practices', 'progress', id] }),
  });

  const completePracticeMutation = useMutation({
    // P1-3: 之前固定传空对象 —— 学员的成果链接/说明被整个丢掉。
    // 契约 CompletePracticeRequest 本来就有 submissionUrl / notes, 现在真传上去。
    mutationFn: (input: { projectId: string; submissionUrl?: string; notes?: string }) =>
      practicesApi.completeProject(input.projectId, {
        ...(input.submissionUrl ? { submissionUrl: input.submissionUrl } : {}),
        ...(input.notes ? { notes: input.notes } : {}),
      }),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['practices', 'progress', id] });
      queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
      queryClient.invalidateQueries({ queryKey: ['points', 'me'] });
      // P1-5: 实践项目完成接口目前不返回积分/徽章(后端是 fire-and-forget 发奖),
      // 所以按「有就用、没有就退回一句完成提示」处理 —— 后端补上字段这里自动生效。
      celebrate(result as CompletionReward, '实践项目已标记完成');
    },
    onError: (err: unknown) => {
      pushToast('error', extractErrorMessage(err, '提交成果失败，请稍后重试'));
    },
  });

  const completedLessonIds = new Set(
    (myProgress as any[])
      ?.filter((p) => p.status === 'completed')
      .map((p) => p.lessonId) ?? [],
  );

  const completeLessonMutation = useMutation({
    mutationFn: (lessonId: string) => progressApi.completeLesson(lessonId),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['my-progress'] });
      queryClient.invalidateQueries({ queryKey: ['course-progress', id] });
      queryClient.invalidateQueries({ queryKey: ['points', 'me'] });
      queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
      queryClient.invalidateQueries({ queryKey: ['enrollments', 'me'] });
      queryClient.invalidateQueries({ queryKey: ['learning-home'] });

      // P1-5: 积分 / 徽章庆祝提示(文案统一走 progressCelebration)
      celebrate(data);
    },
  });

  // v1.9-alpha.2 (batch-7 A-05 续): Reviews 列表 (新 tab)
  // 公开接口, 登录用户可在 tab 内部提交新评价。
  const reviewsQuery = useQuery({
    queryKey: ['course-reviews', id],
    queryFn: () => reviewsApi.listByCourse(id!, 1, 20),
    enabled: !!id,
    staleTime: 30_000,
  });

  // v1.9-alpha.2 (batch-7 A-05): 相似课程 (public 接口, 也用于未登录访客)
  const similarQuery = useQuery({
    queryKey: ['course-similar', id],
    queryFn: async () => {
      const { data } = await api.get<
        Array<{
          id: string;
          title: string;
          thumbnail: string;
          level: string;
          tags: string;
          category: { id: string; key: string; label: string } | null;
          ratingAvg: number;
          ratingCount: number;
          score: number;
        }>
      >(`/api/v1/courses/${id}/similar?limit=4`);
      return data;
    },
    enabled: !!id,
    staleTime: 5 * 60_000,
  });

  const createReview = useMutation({
    mutationFn: (input: { rating: number; content: string }) => reviewsApi.create(id!, input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['course-reviews', id] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-progress'] });
    },
  });

  const helpfulReview = useMutation({
    mutationFn: (reviewId: string) => reviewsApi.markHelpful(reviewId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['course-reviews', id] });
    },
  });

  if (isLoading) return <div className="text-center py-32 text-neutral-600">加载中...</div>;
  if (isError) {
    // 404 时给"课程不存在"友好提示,其他错误给重试
    const status = (error as any)?.response?.status;
    if (status === 404) {
      return <div className="text-center py-32 text-neutral-600">课程不存在或已下架</div>;
    }
    return (
      <div className="max-w-2xl mx-auto py-16">
        <QueryErrorState error={error} onRetry={refetch} />
      </div>
    );
  }
  if (!course) return <div className="text-center py-32">课程不存在</div>;

  const learningPoints = parseStringList(course.learningPoints);
  const tags = parseCourseTags(course.tags);
  const isFree = course.costType === 'free' || course.costType === 'charity';
  const isCharity = course.costType === 'charity';

  const resourcesByChapter = course.chapters
    .map((chapter) => ({
      chapter,
      lessons: chapter.lessons.filter((l) => l.resources.length > 0),
    }))
    .filter((x) => x.lessons.length > 0);

  const totalResources = course.chapters
    .flatMap((c) => c.lessons)
    .reduce((sum, l) => sum + l.resources.length, 0);

  const totalLessons = course.chapters.reduce((s, c) => s + c.lessons.length, 0);
  const reviewCount = reviewsQuery.data?.total ?? 0;
  const hasInstructors = Boolean(
    (course.courseLinks && course.courseLinks.length > 0) || course.instructor?.trim(),
  );
  const firstPlayableLesson =
    course.chapters.flatMap((c) => c.lessons).find((l) => l.isPreview || isUnlocked) ?? null;
  const resumeLessonId =
    (
      course.chapters.flatMap((c) => c.lessons).find((l) => !completedLessonIds.has(l.id)) ??
      course.chapters.flatMap((c) => c.lessons)[0]
    )?.id ?? null;

  const safeTab =
    (activeTab === 'practices' && practiceProjects.length === 0) ||
    (activeTab === 'resources' && totalResources === 0) ||
    (activeTab === 'instructors' && !hasInstructors)
      ? 'overview'
      : activeTab;

  const metaParts = [
    formatCourseLevel(course.level),
    course.duration,
    `${totalLessons} 课时`,
    totalResources > 0 ? `${totalResources} 份资源` : null,
  ].filter(Boolean);

  return (
    <div className="bg-neutral-50 text-neutral-900 min-h-screen">
      <Seo
        title={course.title}
        description={markdownSummary(course.description ?? '').slice(0,200)}
        path={`/courses/${course.id}`}
        image={course.thumbnail}
        type="article"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'Course',
          name: course.title,
          description: course.description ?? '',
          provider: {
            '@type': 'Organization',
            name: brand,
            sameAs: window.location.origin,
          },
          educationalLevel: course.level,
          timeRequired: course.duration,
          inLanguage: 'zh-CN',
          offers: {
            '@type': 'Offer',
            category: course.costType === 'free' ? 'Free' : 'Paid',
            price: course.costType === 'free' ? 0 : Number(course.price),
            priceCurrency: 'CNY',
            availability: 'https://schema.org/InStock',
          },
          hasCourseInstance: {
            '@type': 'CourseInstance',
            courseMode: 'online',
            instructor: { '@type': 'Person', name: course.instructor },
          },
        }}
      />

      {/* 首屏：左封面 + 右标题 / 一行元信息 / 主报名按钮 */}
      <section className="og-band">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-5 pb-8 sm:pb-10">
          <Link
            to="/courses"
            className="mb-5 inline-flex w-fit items-center gap-1 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回课程</span>
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
            <div className="md:col-span-5">
              <CourseCoverArt
                variant="detail"
                title={course.title}
                thumbnail={course.thumbnail}
                tags={course.tags}
                className="w-full aspect-[16/10] max-h-48 sm:max-h-56 md:max-h-64 h-auto rounded-2xl border border-neutral-200/70"
              />
            </div>

            <div className="md:col-span-7 min-w-0">
              <div className="mb-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-700 text-xs font-medium">
                  {formatCourseLevel(course.level)}
                </span>
                {isFree ? (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 text-xs font-semibold">
                    {isCharity ? '公益' : '免费'}
                  </span>
                ) : (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-neutral-900 text-neutral-0 font-mono text-xs font-semibold">
                    ¥{course.price}
                  </span>
                )}
              </div>

              <h1 className="break-words text-2xl font-bold leading-tight tracking-tight sm:text-3xl text-neutral-900">
                {course.title}
              </h1>
              <p className="mt-2 text-sm text-neutral-500 tabular-nums">{metaParts.join(' · ')}</p>

              <div className="mt-2.5 text-xs text-neutral-500 flex items-center gap-1.5 flex-wrap">
                <UserIcon className="w-3.5 h-3.5 shrink-0" />
                {course.courseLinks && course.courseLinks.length > 0 ? (
                  course.courseLinks.map((link, idx) => (
                    <span key={link.id} className="inline-flex items-center gap-1.5">
                      {idx > 0 && <span className="text-neutral-300">·</span>}
                      <Link
                        to={`/instructors/${link.instructor.slug}`}
                        className="text-neutral-700 hover:text-brand-700 underline-offset-4 hover:underline font-medium"
                      >
                        {link.instructor.name}
                        {link.role === 'mentor' && <span className="ml-1 text-neutral-400">(导师)</span>}
                      </Link>
                    </span>
                  ))
                ) : (
                  <span className="text-neutral-700">{course.instructor}</span>
                )}
              </div>

              {user && courseProgress ? (
                <div className="mt-4 flex items-center gap-3.5 rounded-2xl border border-neutral-200/80 bg-neutral-50 p-3">
                  <ProgressRing percent={courseProgress.percent} size={46} strokeWidth={4} />
                  <div>
                    <div className="text-[11px] font-medium text-neutral-500">学习进度</div>
                    <div className="text-sm font-semibold tracking-tight text-neutral-900 tabular-nums">
                      {courseProgress.completedLessons}/{courseProgress.totalLessons} 课时
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="mt-5">
                {enrolled ? (
                  <Link
                    to={resumeLessonId ? `/dashboard/learning/${id}/lessons/${resumeLessonId}` : `/dashboard/learning/${id}`}
                    className={joinClass}
                  >
                    <CheckIcon className="w-4 h-4" /> 已报名，立即学习
                  </Link>
                ) : course.courseType === 'third_party' && course.externalUrl ? (
                  <a
                    href={course.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={joinClass}
                  >
                    <span>前往学习</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                ) : user ? (
                  <button
                    type="button"
                    onClick={() => setPurchaseOpen(true)}
                    className={joinClass}
                  >
                    <span>{isFree ? '免费加入学习' : `立即购买 ¥${course.price}`}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <Link
                    to={`/auth/login?from=${encodeURIComponent(`/courses/${course.id}`)}`}
                    className={joinClass}
                  >
                    <span>登录后加入课程</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
              </div>

              {/* 次要入口：去创作页写讲解（不影响报名 / 学习主流程） */}
              <div className="mt-3">
                <Link
                  to="/create"
                  state={{ createSource: { type: 'course', id: course.id, title: course.title } } satisfies CreatePageState}
                  className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-900"
                >
                  <PenLine className="w-4 h-4" aria-hidden="true" />
                  为这门课程创作讲解
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs bar */}
      <section className="border-b border-neutral-200/80 bg-neutral-0 og-toolstrip">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex overflow-x-auto scrollbar-hide">
          <Tabs<'overview' | 'syllabus' | 'instructors' | 'resources' | 'practices' | 'reviews'>
            value={safeTab}
            onChange={(k) => setActiveTab(k)}
            ariaLabel="课程详情"
            items={[
              { key: 'overview', label: '课程概览', icon: BookOpen },
              {
                key: 'syllabus',
                label: totalLessons > 0 ? `课程大纲 (${totalLessons})` : '课程大纲',
                icon: PlayCircle,
              },
              ...(hasInstructors
                ? [{ key: 'instructors' as const, label: '讲师介绍', icon: UserIcon }]
                : []),
              ...(totalResources > 0
                ? [{ key: 'resources' as const, label: `学习资源 (${totalResources})`, icon: FileText }]
                : []),
              ...(practiceProjects.length > 0
                ? [{ key: 'practices' as const, label: `实践项目 (${practiceProjects.length})`, icon: Code }]
                : []),
              {
                key: 'reviews',
                label: reviewCount > 0 ? `学员评价 (${reviewCount})` : '学员评价',
                icon: MessageSquare,
              },
            ]}
            idPrefix="course-detail"
            className="flex gap-1"
            itemClassName={(_, active) =>
              `py-3.5 px-4 text-xs sm:text-sm font-medium transition-colors flex items-center gap-2 shrink-0 border-b-2 -mb-px ${
                active
                  ? 'text-neutral-900 border-neutral-900 font-semibold'
                  : 'text-neutral-500 border-transparent hover:text-neutral-900'
              }`
            }
          />
        </div>
      </section>

      {/* Tab content */}
      <section className="border-b border-neutral-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <TabPanel value={safeTab} tabKey="overview" idPrefix="course-detail">
            <div className="max-w-3xl space-y-8">
              <div>
                <h2 className="text-base font-semibold text-neutral-900 mb-2">课程简介</h2>
                <MarkdownContent>{course.description ?? ''}</MarkdownContent>
              </div>

              {learningPoints.length > 0 && (
                <div>
                  <h2 className="text-base font-semibold text-neutral-900 mb-3">你将掌握的能力</h2>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {learningPoints.map((p, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-3 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-3.5 sm:p-4"
                      >
                        <div className="shrink-0 w-7 h-7 rounded-lg bg-brand-50 text-brand-700 text-xs font-mono font-bold flex items-center justify-center">
                          {String(i + 1).padStart(2, '0')}
                        </div>
                        <span className="text-sm font-medium leading-relaxed pt-0.5 text-neutral-900">
                          {p}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-600"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="pt-4 border-t border-neutral-200/70 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('syllabus')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-4 text-xs font-semibold text-neutral-900 hover:bg-neutral-50 transition-colors"
                >
                  <span>查看课程大纲</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {hasInstructors && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('instructors')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-0 px-4 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
                  >
                    <span>了解讲师</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </TabPanel>

          <TabPanel value={safeTab} tabKey="syllabus" idPrefix="course-detail">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              <div className="lg:col-span-7 space-y-4">
                {activeLesson && !activeLesson.isPreview && !isUnlocked ? (
                  <div className="aspect-video rounded-2xl bg-neutral-950 flex items-center justify-center text-ink-fg">
                    <div className="text-center px-6">
                      <Lock className="w-10 h-10 mx-auto mb-3 text-brand-300" />
                      <h3 className="text-xl font-bold tracking-tight mb-2">报名后解锁完整课程</h3>
                      <p className="text-sm text-ink-fg/75 mb-6">加入课程后即可观看全部视频与配套资源</p>
                      {user ? (
                        <button
                          type="button"
                          onClick={() => setPurchaseOpen(true)}
                          className="px-6 py-2.5 rounded-full bg-brand-700 text-ink-fg font-semibold text-sm hover:bg-brand-900 transition-colors"
                        >
                          {isFree ? '免费加入学习' : `立即购买 ¥${course.price}`}
                        </button>
                      ) : (
                        <Link
                          to={`/auth/login?from=${encodeURIComponent(`/courses/${course.id}`)}`}
                          className="inline-flex px-6 py-2.5 rounded-full bg-brand-700 text-ink-fg font-semibold text-sm hover:bg-brand-900 transition-colors"
                        >
                          登录后解锁
                        </Link>
                      )}
                    </div>
                  </div>
                ) : activeLesson?.videoUrl ? (
                  <div className="aspect-video rounded-2xl bg-neutral-950 border border-neutral-200/80 overflow-hidden relative">
                    {isDirectVideoUrl(activeLesson.videoUrl) ? (
                      <video
                        src={activeLesson.videoUrl}
                        title={activeLesson.title}
                        className="w-full h-full"
                        controls
                        playsInline
                      />
                    ) : (
                      <>
                        <iframe
                          src={normalizeEmbeddedVideoUrl(activeLesson.videoUrl)}
                          title={activeLesson.title}
                          className="w-full h-full"
                          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                        />
                        <a
                          href={activeLesson.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="absolute top-3 right-3 z-10 rounded-full bg-neutral-0/95 text-neutral-900 px-3 py-1.5 text-xs font-medium border border-neutral-200 shadow-sm hover:bg-neutral-0"
                        >
                          无法播放？新窗口打开 ↗
                        </a>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="aspect-video rounded-2xl bg-neutral-0 border border-neutral-200/80 flex items-center justify-center text-neutral-500 p-6">
                    <div className="text-center space-y-3">
                      <PlayCircle className="w-10 h-10 mx-auto text-neutral-400" />
                      <div className="text-sm text-neutral-600">
                        {activeLesson ? '该课时暂无视频内容，可阅读课时说明或切换其他课时' : '选择右侧课时开始观看'}
                      </div>
                      {!activeLesson && firstPlayableLesson && (
                        <button
                          type="button"
                          onClick={() => setActiveLesson(firstPlayableLesson)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-4 text-xs font-semibold hover:bg-brand-900 transition-colors"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          <span>开始学习第一节</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {activeLesson && (
                  <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 px-5 py-4">
                    <div className="text-xs font-medium text-brand-700 mb-1">当前课时</div>
                    <h3 className="text-base font-semibold text-neutral-900">{activeLesson.title}</h3>
                    {activeLesson.description && (
                      <MarkdownContent>{activeLesson.description ?? ''}</MarkdownContent>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
                  <div className="px-4 py-3.5 border-b border-neutral-200/70 bg-neutral-50/70 flex items-center justify-between">
                    <div className="text-sm font-semibold text-neutral-900">课程目录</div>
                    <div className="text-xs text-neutral-500 tabular-nums">
                      {course.chapters.length} 个模块 · {totalLessons} 课时
                    </div>
                  </div>
                  {course.chapters.length === 0 ? (
                    <div className="p-8 text-center text-sm text-neutral-500">暂无课程大纲</div>
                  ) : (
                    course.chapters.map((chapter, ci) => (
                      <div key={chapter.id} className="border-b border-neutral-200/70 last:border-b-0">
                        <div className="px-4 py-2.5 bg-neutral-50 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-neutral-800 truncate">
                            模块 {String(ci + 1).padStart(2, '0')} · {chapter.title}
                          </span>
                          <span className="text-[11px] text-neutral-500 shrink-0 tabular-nums">
                            {chapter.lessons.length} 课时
                          </span>
                        </div>
                        {chapter.lessons.map((lesson) => {
                          const isCompleted = completedLessonIds.has(lesson.id);
                          const locked = !lesson.isPreview && !isUnlocked;
                          const active = activeLesson?.id === lesson.id;
                          return (
                            <div
                              key={lesson.id}
                              className={`flex items-center gap-2 px-3.5 py-2.5 border-t border-neutral-200/60 transition-colors ${
                                active ? 'bg-brand-50 text-brand-900' : 'hover:bg-neutral-50'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveLesson(lesson);
                                  setActiveTab('syllabus');
                                }}
                                disabled={locked}
                                className="flex items-center gap-2.5 flex-1 min-w-0 text-left text-sm disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {locked ? (
                                  <Lock className="w-3.5 h-3.5 shrink-0 text-neutral-400" />
                                ) : isCompleted ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-brand-700" />
                                ) : (
                                  <PlayCircle className="w-3.5 h-3.5 shrink-0 text-neutral-500" />
                                )}
                                <span className="line-clamp-1 text-xs sm:text-sm font-medium text-neutral-800">
                                  {lesson.title}
                                </span>
                                {lesson.isPreview && !isUnlocked && (
                                  <span className="shrink-0 rounded-full bg-brand-50 text-brand-700 px-2 py-0.5 text-[10px] font-medium">
                                    试看
                                  </span>
                                )}
                              </button>
                              {user && !locked && (
                                <button
                                  type="button"
                                  onClick={() => completeLessonMutation.mutate(lesson.id)}
                                  disabled={isCompleted || completeLessonMutation.isPending}
                                  className={`shrink-0 p-1 transition-colors ${
                                    isCompleted ? 'text-brand-700' : 'text-neutral-400 hover:text-neutral-900'
                                  }`}
                                  title={isCompleted ? '已完成' : '标记完成'}
                                >
                                  {isCompleted ? (
                                    <CheckCircle2 className="w-4 h-4" />
                                  ) : (
                                    <Circle className="w-4 h-4" />
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </TabPanel>

          <TabPanel value={safeTab} tabKey="instructors" idPrefix="course-detail">
            <div className="max-w-3xl space-y-4">
              {course.courseLinks && course.courseLinks.length > 0 ? (
                course.courseLinks.map((link) => (
                  <Link
                    key={link.id}
                    to={`/instructors/${link.instructor.slug}`}
                    className="group flex items-start gap-4 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 transition-colors hover:border-neutral-300 hover:shadow-sm"
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-700 text-xl font-bold text-ink-fg">
                      {link.instructor.avatarUrl ? (
                        <img
                          src={link.instructor.avatarUrl}
                          alt={`${link.instructor.name} 头像`}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        link.instructor.name.charAt(0)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-base font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors">
                          {link.instructor.name}
                        </span>
                        <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
                          {link.role === 'mentor' ? '导师' : link.isPrimary ? '主讲' : '讲师'}
                        </span>
                      </div>
                      {link.instructor.title && (
                        <p className="mt-1 text-xs text-neutral-500">
                          {[link.instructor.title, link.instructor.company].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {link.instructor.headline && (
                        <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                          {link.instructor.headline}
                        </p>
                      )}
                      {link.instructor.expertiseLinks.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {link.instructor.expertiseLinks.slice(0, 4).map(({ expertise }) => (
                            <span
                              key={expertise.id}
                              className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600"
                            >
                              {expertise.label}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:text-brand-700" />
                  </Link>
                ))
              ) : (
                <div className="flex items-center gap-4 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-700 text-lg font-bold text-ink-fg">
                    {course.instructor.charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-neutral-900">{course.instructor}</div>
                    <div className="text-xs text-neutral-500 mt-0.5">课程主讲人</div>
                  </div>
                </div>
              )}
            </div>
          </TabPanel>

          <TabPanel value={safeTab} tabKey="resources" idPrefix="course-detail">
            <div className="max-w-4xl">
              {resourcesByChapter.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 py-16 text-center text-sm text-neutral-500">
                  暂无附加学习资源
                </div>
              ) : (
                <div className="space-y-4">
                  {resourcesByChapter.map(({ chapter, lessons }, ci) => (
                    <div
                      key={chapter.id}
                      className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden"
                    >
                      <div className="px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/70">
                        <div className="text-[11px] font-mono font-semibold text-brand-700 mb-0.5">
                          模块 {String(ci + 1).padStart(2, '0')}
                        </div>
                        <div className="text-sm font-semibold text-neutral-900">{chapter.title}</div>
                      </div>
                      <div className="divide-y divide-neutral-200/70">
                        {lessons.flatMap((lesson) =>
                          lesson.resources.map((res) => {
                            const locked = res.isLocked && !isUnlocked;
                            const content = (
                              <>
                                <div className="shrink-0 w-9 h-9 rounded-xl bg-neutral-100 text-neutral-700 flex items-center justify-center">
                                  {locked ? <Lock className="w-4 h-4 text-neutral-500" /> : resourceIcon(res.type)}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm font-semibold text-neutral-900 truncate">
                                    {res.title}
                                  </div>
                                  <div className="text-xs text-neutral-500 mt-0.5">
                                    {lesson.title} · {resourceLabel(res.type)}
                                  </div>
                                </div>
                                <span className="text-xs font-medium text-neutral-600 group-hover:text-brand-700 shrink-0">
                                  {locked ? '报名后解锁' : '打开资源 →'}
                                </span>
                              </>
                            );
                            return locked ? (
                              <div
                                key={res.id}
                                className="flex items-center gap-3.5 px-5 py-3.5 bg-neutral-50/50"
                              >
                                {content}
                              </div>
                            ) : (
                              <a
                                key={res.id}
                                href={res.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-3.5 px-5 py-3.5 bg-neutral-0 hover:bg-neutral-50 transition-colors group"
                              >
                                {content}
                              </a>
                            );
                          }),
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </TabPanel>

          <TabPanel value={safeTab} tabKey="practices" idPrefix="course-detail">
            {!isUnlocked ? (
              <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 text-center py-16 px-6 max-w-2xl mx-auto">
                <Lock className="w-10 h-10 mx-auto mb-3 text-neutral-400" />
                <div className="text-lg font-semibold tracking-tight text-neutral-900 mb-2">
                  报名后解锁实践项目
                </div>
                <p className="text-sm text-neutral-600 mb-6">
                  完成真实项目，把课程知识变成可展示的成果。
                </p>
                {user ? (
                  <button
                    type="button"
                    onClick={() => setPurchaseOpen(true)}
                    className="inline-flex h-10 items-center rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-6 text-sm font-semibold hover:bg-brand-900 transition-colors"
                  >
                    {isFree ? '免费加入学习' : `立即购买 ¥${course.price}`}
                  </button>
                ) : (
                  <Link
                    to={`/auth/login?from=${encodeURIComponent(`/courses/${course.id}`)}`}
                    className="inline-flex h-10 items-center rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-6 text-sm font-semibold hover:bg-brand-900 transition-colors"
                  >
                    登录后解锁
                  </Link>
                )}
              </div>
            ) : practiceProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 py-16 text-center text-sm text-neutral-500">
                本课程暂未发布实践项目
              </div>
            ) : (
              <div className="grid gap-5 lg:grid-cols-2">
                {practiceProjects.map((project, index) => {
                  const completion = practiceProgress.find((item) => item.projectId === project.id);
                  const completed = completion?.status === 'completed';
                  const started = !!completion;
                  return (
                    <article
                      key={project.id}
                      className="rounded-2xl border border-neutral-200/80 bg-neutral-0 flex flex-col overflow-hidden"
                    >
                      <div className="p-5 border-b border-neutral-200/70 flex items-start justify-between gap-4">
                        <div>
                          <div className="text-xs font-mono font-semibold text-brand-700 mb-1">
                            项目 {String(index + 1).padStart(2, '0')} · {project.difficulty}
                          </div>
                          <h3 className="text-base sm:text-lg font-bold tracking-tight text-neutral-900">
                            {project.title}
                          </h3>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            completed
                              ? 'bg-brand-50 text-brand-700'
                              : started
                                ? 'bg-cert-100 text-cert-700'
                                : 'bg-neutral-100 text-neutral-600'
                          }`}
                        >
                          {completed ? '已完成' : started ? '进行中' : '未开始'}
                        </span>
                      </div>
                      <div className="p-5 flex-1 space-y-4">
                        <MarkdownContent>{project.description ?? ''}</MarkdownContent>
                        <div className="flex flex-wrap gap-3 text-xs text-neutral-500">
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            <Clock3 className="w-3.5 h-3.5" /> {project.estimatedTime} 分钟
                          </span>
                          <span>{project.projectType.replaceAll('_', ' ')}</span>
                        </div>
                        {project.objectives && (
                          <div>
                            <div className="text-xs font-semibold text-neutral-800 mb-1">目标</div>
                            <p className="text-sm text-neutral-600 whitespace-pre-line">{project.objectives}</p>
                          </div>
                        )}
                        {project.requirements && (
                          <div>
                            <div className="text-xs font-semibold text-neutral-800 mb-1">要求</div>
                            <p className="text-sm text-neutral-600 whitespace-pre-line">{project.requirements}</p>
                          </div>
                        )}
                      </div>
                      <div className="px-5 py-4 border-t border-neutral-200/70 bg-neutral-50/50 flex flex-wrap gap-2">
                        {!user ? (
                          <Link
                            to={`/auth/login?from=${encodeURIComponent(`/courses/${course.id}`)}`}
                            className="inline-flex h-9 items-center rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-4 text-xs font-semibold hover:bg-brand-900 transition-colors"
                          >
                            登录后开始
                          </Link>
                        ) : !started ? (
                          <button
                            type="button"
                            onClick={() => startPracticeMutation.mutate(project.id)}
                            disabled={startPracticeMutation.isPending}
                            className="inline-flex h-9 items-center rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-4 text-xs font-semibold hover:bg-brand-900 transition-colors disabled:opacity-50"
                          >
                            开始实践
                          </button>
                        ) : (
                          <>
                            <a
                              href={project.projectUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-9 items-center rounded-full border border-neutral-300 bg-neutral-0 text-neutral-900 px-4 text-xs font-medium hover:bg-neutral-100 transition-colors"
                            >
                              打开项目 ↗
                            </a>
                            {completed ? (
                              completion?.submissionUrl ? (
                                <a
                                  href={completion.submissionUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex h-9 items-center rounded-full border border-brand-300 bg-brand-50 text-brand-900 px-4 text-xs font-medium hover:bg-brand-100 transition-colors"
                                >
                                  查看已提交成果 ↗
                                </a>
                              ) : null
                            ) : (
                              /* P1-3: 成果提交表单(链接 + 说明)—— 契约里一直有这两个字段,
                                 之前前端从不用, 学员无处交作业。 */
                              <div className="w-full basis-full pt-1">
                                <PracticeSubmissionForm
                                  projectTitle={project.title}
                                  defaultUrl={completion?.submissionUrl ?? ''}
                                  defaultNotes={completion?.notes ?? ''}
                                  submitting={completePracticeMutation.isPending}
                                  onSubmit={(payload) =>
                                    completePracticeMutation.mutate({ projectId: project.id, ...payload })
                                  }
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </TabPanel>

          {/* v1.9-alpha.2 (batch-7 A-05 续): Reviews tab — 列表 + 新评价表单 */}
          <TabPanel value={safeTab} tabKey="reviews" idPrefix="course-detail">
            <ReviewsSection
              reviews={reviewsQuery.data?.items ?? []}
              isLoading={reviewsQuery.isLoading}
              isError={reviewsQuery.isError}
              loggedIn={!!user}
              creating={createReview}
              helpful={helpfulReview}
            />
          </TabPanel>
        </div>
      </section>

      {/* v1.9-alpha.2 (batch-7 A-05 续): 相似课程 */}
      {similarQuery.data && similarQuery.data.length > 0 && (
        <SimilarCoursesSection courses={similarQuery.data} />
      )}

      {/* Toasts */}
      <div className="fixed top-24 right-6 z-50 space-y-2 max-w-xs w-full">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl border shadow-lg animate-in fade-in slide-in-from-right duration-300 ${
              toast.type === 'points'
                ? 'bg-neutral-900 text-neutral-0 border-neutral-900'
                : toast.type === 'error'
                  ? 'bg-danger-100 text-danger-700 border-danger-500/30'
                  : 'bg-neutral-0 text-neutral-900 border-neutral-200'
            }`}
          >
            {toast.type === 'points' ? (
              <Star className="w-4 h-4" />
            ) : toast.type === 'badge' ? (
              <Award className="w-4 h-4" />
            ) : toast.type === 'error' ? (
              <CircleAlert className="w-4 h-4" />
            ) : (
              <CheckCircle2 className="w-4 h-4" />
            )}
            <span className="text-sm font-semibold tracking-tight">{toast.message}</span>
          </div>
        ))}
      </div>

      <PurchaseModal
        open={purchaseOpen}
        onClose={() => setPurchaseOpen(false)}
        type="course"
        itemId={course.id}
        title={course.title}
        price={course.price}
        costType={course.costType}
      />
    </div>
  );
}

// ============================================================================
// v1.9-alpha.2 (batch-7 A-05 续): Reviews tab 内容
// ============================================================================
function ReviewsSection({
  reviews,
  isLoading,
  isError,
  loggedIn,
  creating,
  helpful,
}: {
  reviews: Review[];
  isLoading: boolean;
  isError: boolean;
  loggedIn: boolean;
  creating: { mutate: (input: { rating: number; content: string }) => void; isPending: boolean };
  helpful: { mutate: (id: string) => void; isPending: boolean };
}) {
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed || trimmed.length < 5) return;
    creating.mutate({ rating, content: trimmed });
    setContent('');
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
      <div className="lg:col-span-2 space-y-4">
        {isLoading && <p className="text-sm text-neutral-600">加载中…</p>}
        {isError && (
          <p className="text-sm text-danger-700">评价加载失败,请刷新重试</p>
        )}
        {!isLoading && !isError && reviews.length === 0 && (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 p-6 text-center">
            <p className="text-sm text-neutral-500">暂无评价 — 学完课程后回来分享你的体验</p>
          </div>
        )}
        {reviews.map((r) => (
          <article key={r.id} className="rounded-2xl border border-neutral-200/80 p-5 bg-neutral-0">
            <header className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-full bg-brand-700 text-ink-fg text-xs font-bold uppercase flex items-center justify-center shrink-0">
                  {r.user.name.slice(0, 1)}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{r.user.name}</div>
                  <div className="text-xs text-neutral-500">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>
              <div className="text-xs font-semibold text-cert-700 shrink-0">
                {'★'.repeat(r.rating)}
                <span className="text-neutral-300">{'★'.repeat(5 - r.rating)}</span>
              </div>
            </header>
            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-neutral-700">{r.content}</p>
            <footer className="mt-3 flex items-center gap-2">
              <button
                type="button"
                disabled={helpful.isPending}
                onClick={() => helpful.mutate(r.id)}
                className="text-xs font-medium rounded-full border border-neutral-200 px-3 py-1 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors disabled:opacity-50"
              >
                有用 ({r.helpful})
              </button>
            </footer>
          </article>
        ))}
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-neutral-200/80 p-5 bg-neutral-0">
          <h3 className="text-sm font-semibold text-neutral-900 mb-3">写评价</h3>
          {loggedIn ? (
            <form onSubmit={onSubmit} className="space-y-3">
              <div>
                <span className="block text-xs font-medium text-neutral-500 mb-1">评分</span>
                <div className="flex gap-1" role="radiogroup" aria-label="评分">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      role="radio"
                      aria-checked={rating === n}
                      onClick={() => setRating(n)}
                      className={`text-xl ${n <= rating ? 'text-cert-500' : 'text-neutral-300'} hover:text-cert-500 transition-colors`}
                    >
                      ★
                    </button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="block text-xs font-medium text-neutral-500 mb-1">内容（至少 5 字）</span>
                <DocumentTextArea
                  value={content}
                  onValue={setContent}
                  minLength={5}
                  rows={4}
                  placeholder="说说你对这门课的看法"
                  className="w-full rounded-xl border border-neutral-300 p-2.5 text-sm bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500"
                  data-testid="review-content"
                />
              </label>
              <button
                type="submit"
                disabled={creating.isPending || content.trim().length < 5}
                className="w-full rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 text-xs font-semibold py-2.5 hover:bg-brand-900 transition-colors disabled:opacity-50"
              >
                {creating.isPending ? '提交中…' : '提交评价'}
              </button>
            </form>
          ) : (
            <div className="text-xs text-neutral-600">
              <a href={`/auth/login?from=${encodeURIComponent(window.location.pathname)}`} className="font-medium text-brand-700 underline">
                登录
              </a>{' '}
              后即可写评价
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

// ============================================================================
// v1.9-alpha.2 (batch-7 A-05 续): 相似课程 (来自 /courses/:id/similar)
// ============================================================================
function SimilarCoursesSection({
  courses,
}: {
  courses: Array<{
    id: string;
    title: string;
    thumbnail: string;
    level: string;
    tags?: string;
    ratingAvg: number;
    ratingCount: number;
  }>;
}) {
  return (
    <section className="bg-neutral-50 py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <h3 className="text-base font-semibold text-neutral-900 mb-4">
          相关课程
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {courses.map((c) => (
            <Link
              key={c.id}
              to={`/courses/${c.id}`}
              className="group block rounded-2xl border border-neutral-200/80 bg-neutral-0 p-2.5 hover:border-neutral-300 hover:shadow-sm transition-colors"
            >
              <CourseCoverArt
                variant="card"
                title={c.title}
                thumbnail={c.thumbnail}
                tags={c.tags}
                className="aspect-[16/10] h-auto max-h-32 rounded-xl"
              />
              <div className="pt-2.5 px-1">
                <h4 className="text-xs sm:text-sm font-semibold text-neutral-900 group-hover:text-brand-700 transition-colors line-clamp-2 leading-snug">
                  {c.title}
                </h4>
                <p className="mt-1 text-[11px] text-neutral-500">
                  {c.ratingCount > 0 ? `★ ${c.ratingAvg.toFixed(1)} (${c.ratingCount})` : '推荐课程'}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
