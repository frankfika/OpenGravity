import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Clock3, MoreHorizontal, Plus, Sparkles } from 'lucide-react';
import { aiCoursesApi } from './aiCoursesApi';
import { aiCourseKeys } from './queryKeys';
import type { LearningProjectListItem } from './aiCourses.types';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { CourseQuestionComposer } from './CourseQuestionComposer';
import type { CreateLearningProjectInput } from './aiCourses.types';
import { trackAiCourseEvent } from './trackAiCourseEvent';
import { mapAiCourseError } from './aiCourseErrors';
import { TOPICS_ROOT } from '../topics/topicWorkUtils';

const statusLabel: Record<LearningProjectListItem['status'], string> = {
  planning: '正在设计蓝图',
  plan_ready: '蓝图待确认',
  generating_first_lesson: '正在准备第一节',
  ready: '可以开始',
  learning: '学习中',
  completed: '已完成',
  failed: '生成失败',
  archived: '已归档',
};

function ProjectCard({ project, onArchive }: { project: LearningProjectListItem; onArchive(id: string): void }) {
  const progress = Math.max(0, Math.min(100, project.totalLessons > 0
    ? Math.round((project.completedLessons / project.totalLessons) * 100)
    : 0));
  const destination = project.status === 'planning' || project.status === 'plan_ready' || project.status === 'generating_first_lesson' || project.status === 'failed'
    ? `/ai-courses/${project.id}/plan`
    : project.continueHref;
  const displayTitle = project.status === 'failed' && project.course.title.startsWith('正在创建：')
    ? project.seedText
    : project.course.title;
  const actionLabel = project.status === 'failed'
    ? '查看失败原因并重试'
    : project.status === 'plan_ready'
      ? '查看课程蓝图'
      : project.status === 'planning' || project.status === 'generating_first_lesson'
        ? '查看生成进度'
        : '继续学习';

  return (
    <article className="group flex h-full flex-col rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm transition-[border-color,box-shadow] hover:border-brand-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-4">
        <span className={project.status === 'failed'
          ? 'rounded-full bg-danger-100 px-3 py-1 text-xs font-semibold text-danger-700'
          : 'rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700'}>{statusLabel[project.status]}</span>
        <button
          type="button"
          onClick={() => onArchive(project.id)}
          className="flex h-11 w-11 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-950"
          aria-label={`归档 ${displayTitle}`}
          title="归档课程"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>
      </div>
      <h2 className="mt-5 line-clamp-2 text-xl font-semibold tracking-tight text-neutral-950">{displayTitle}</h2>
      <p className="mt-2 line-clamp-2 text-sm leading-6 text-neutral-600">{project.seedText}</p>
      <div className="mt-auto pt-6">
        <div className="flex items-center justify-between text-xs text-neutral-500">
          <span>{project.completedLessons}/{project.totalLessons || '—'} 节</span>
          <span>{project.masteryLabel ?? `${progress}%`}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-100">
          <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${progress}%` }} />
        </div>
        <Link
          to={destination}
          className="mt-5 flex min-h-11 items-center justify-between border-t border-neutral-200/80 pt-4 text-sm font-semibold text-brand-700"
        >
          {actionLabel}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </article>
  );
}

export function AiCourseHubPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showArchived, setShowArchived] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<LearningProjectListItem | null>(null);
  const [undoProject, setUndoProject] = useState<LearningProjectListItem | null>(null);
  const [retryAt, setRetryAt] = useState<Date | null>(null);
  const createRequest = useRef<{ key: string; input: string } | null>(null);
  const projects = useInfiniteQuery({
    queryKey: aiCourseKeys.list({ archived: showArchived }),
    queryFn: ({ pageParam }) => aiCoursesApi.listProjects({ cursor: pageParam, limit: 12, archived: showArchived }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
  const archive = useMutation({
    mutationFn: (projectId: string) => aiCoursesApi.archiveProject(projectId),
    onSuccess: (_, projectId) => {
      const archived = items.find((item) => item.id === projectId) ?? null;
      setUndoProject(archived);
      void queryClient.invalidateQueries({ queryKey: aiCourseKeys.listRoot() });
    },
  });
  const restore = useMutation({
    mutationFn: (projectId: string) => aiCoursesApi.restoreProject(projectId),
    onSuccess: () => {
      setUndoProject(null);
      void queryClient.invalidateQueries({ queryKey: aiCourseKeys.listRoot() });
    },
  });
  const create = useMutation({
    mutationFn: (input: CreateLearningProjectInput) => {
      const canonical = JSON.stringify(input);
      if (!createRequest.current || createRequest.current.input !== canonical) {
        createRequest.current = { key: crypto.randomUUID(), input: canonical };
      }
      return aiCoursesApi.createProject(input, createRequest.current.key);
    },
    onSuccess: (result) => {
      queryClient.removeQueries({ queryKey: aiCourseKeys.detail(result.projectId), exact: true });
      void queryClient.invalidateQueries({ queryKey: aiCourseKeys.listRoot() });
      navigate(`/ai-courses/${result.projectId}/plan`);
    },
  });
  const items = useMemo(() => {
    const merged = projects.data?.pages.flatMap((page) => page.items) ?? [];
    return [...new Map(merged.map((item) => [item.id, item])).values()];
  }, [projects.data?.pages]);
  const continueProject = !showArchived ? items[0] : undefined;
  const createError = create.isError ? mapAiCourseError(create.error) : null;

  useEffect(() => {
    if (!undoProject) return;
    const timer = window.setTimeout(() => setUndoProject(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undoProject]);
  useEffect(() => {
    if (createError?.retryAfterSeconds) setRetryAt(new Date(Date.now() + createError.retryAfterSeconds * 1000));
  }, [createError?.retryAfterSeconds]);

  return (
    <div className="min-h-screen bg-neutral-50 pb-24 text-neutral-900">
      <section className="border-b border-neutral-200/70 bg-gradient-to-b from-brand-50/70 via-neutral-0 to-neutral-0 px-4 py-12 md:px-8 md:py-16">
        <div className="mx-auto max-w-5xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200/80 bg-neutral-0/80 px-3.5 py-1 text-xs font-medium text-brand-700 shadow-sm">
            <Sparkles className="h-3.5 w-3.5" /> AI 私教课工坊
          </div>
          <h1 className="mt-5 text-4xl font-normal tracking-tight text-neutral-950 sm:text-5xl md:text-6xl leading-[1.15]">
            把每一个好问题，<span className="text-brand-700">变成专属课程。</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-neutral-600">
            AI 先为你规划可编辑路径，再逐节生成深度讲义、理解小测与一对一追问辅导。
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-10 md:px-8">
        {!showArchived && continueProject && (
          <Link onClick={() => trackAiCourseEvent({ eventType: 'personal_next_step_clicked', metadata: { projectId: continueProject.id, action: 'hub_continue' } })} to={continueProject.status === 'planning' || continueProject.status === 'plan_ready' || continueProject.status === 'generating_first_lesson' || continueProject.status === 'failed' ? `/ai-courses/${continueProject.id}/plan` : continueProject.continueHref} className="mb-8 block rounded-3xl border border-brand-300/50 bg-gradient-to-r from-brand-50 via-neutral-0 to-neutral-0 p-6 text-neutral-900 shadow-sm hover:border-brand-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 md:p-7">
            <p className="text-xs font-medium text-brand-700">继续上次的学习</p>
            <div className="mt-2 flex items-end justify-between gap-4"><div><h2 className="text-xl font-medium md:text-2xl text-neutral-900">{continueProject.course.title}</h2><p className="mt-1 text-sm text-neutral-600">{continueProject.activeLesson?.title ?? statusLabel[continueProject.status]}</p></div><ArrowRight className="h-5 w-5 shrink-0 text-brand-700" aria-hidden="true" /></div>
          </Link>
        )}
        {!showArchived && (
          <div className="mb-10">
            <CourseQuestionComposer compact submitting={create.isPending || Boolean(retryAt)} error={createError?.message ?? null} errorActionHref={createError?.feedbackHref} retryAt={retryAt} onRetryReady={() => setRetryAt(null)} onSubmit={(input) => create.mutate(input)} />
          </div>
        )}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium text-neutral-500"><Clock3 className="h-4 w-4" />你的学习空间</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-neutral-950">{showArchived ? '已归档课程' : '我的 AI 课程'}</h2>
          </div>
          <div className="flex flex-wrap gap-4"><button type="button" className="min-h-11 rounded-full px-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-100" onClick={() => setShowArchived((value) => !value)}>{showArchived ? '返回进行中课程' : '查看归档'}</button>{!showArchived && <Link to="/ai-courses/new" className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-brand-700 hover:bg-brand-50"><Plus className="h-4 w-4" /> 新建课程</Link>}<Link to={TOPICS_ROOT} className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-semibold text-neutral-700 hover:bg-neutral-100">回到 AI 话题继续创作</Link></div>
        </div>

        {projects.isPending ? (
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="正在加载课程">
            {Array.from({ length: 6 }).map((_, index) => <Skeleton key={index} className="h-72 rounded-2xl" />)}
          </div>
        ) : projects.isError ? (
          <div role="alert" className="mt-8 rounded-2xl border border-danger-500/30 bg-neutral-0 p-8 shadow-sm">
            <h3 className="font-semibold text-neutral-950">课程列表暂时无法加载</h3>
            <p className="mt-2 text-sm text-neutral-600">网络恢复后可以继续，不会影响已经创建的课程。</p>
            <Button variant="secondary" className="mt-5" onClick={() => void projects.refetch()}>重新加载</Button>
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 px-6 py-14 text-center">
            <Sparkles className="mx-auto h-8 w-8 text-brand-700" />
            <h3 className="mt-5 text-2xl font-semibold text-neutral-950">{showArchived ? '还没有归档课程' : '你的第一门课程，从一个困惑开始'}</h3>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-neutral-600">{showArchived ? '归档后的课程会出现在这里，并且可以随时恢复。' : '不需要先整理成完整主题。告诉 AI 你哪里不懂、为什么想学，它会先帮你搭好路径。'}</p>
            {!showArchived && <Button className="mt-6" onClick={() => navigate('/ai-courses/new')} rightIcon={<ArrowRight className="h-4 w-4" />}>开始创建</Button>}
          </div>
        ) : (
          <>
            <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {items.map((project) => showArchived
                ? <article key={project.id} className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm"><h3 className="text-xl font-semibold">{project.course.title}</h3><p className="mt-2 text-sm text-neutral-600">{project.seedText}</p><Button variant="secondary" className="mt-5" isLoading={restore.isPending} onClick={() => restore.mutate(project.id)}>恢复课程</Button></article>
                : <ProjectCard key={project.id} project={project} onArchive={() => setArchiveTarget(project)} />)}
            </div>
            {projects.hasNextPage && (
              <div className="mt-8 flex justify-center">
                <Button variant="secondary" isLoading={projects.isFetchingNextPage} onClick={() => void projects.fetchNextPage()}>加载更多</Button>
              </div>
            )}
          </>
        )}
        {(archive.isError || restore.isError) && <p role="alert" className="mt-5 rounded-2xl border border-danger-500/30 bg-danger-100 p-4 text-sm text-danger-700">{mapAiCourseError(archive.error ?? restore.error).message}</p>}
      </section>
      <ConfirmDialog open={Boolean(archiveTarget)} onClose={() => setArchiveTarget(null)} onConfirm={() => archiveTarget ? archive.mutateAsync(archiveTarget.id) : undefined} title="归档这门课程？" description="归档会停止正在排队的生成任务，你可以稍后从归档列表恢复。" confirmText="确认归档" />
      {undoProject && <div role="status" className="fixed bottom-20 left-1/2 z-40 flex w-[min(92vw,440px)] -translate-x-1/2 items-center justify-between gap-4 rounded-2xl bg-neutral-950 px-4 py-3 text-sm text-ink-fg shadow-xl"><span className="truncate">已归档 {undoProject.course.title}</span><button type="button" className="min-h-11 shrink-0 font-semibold underline" onClick={() => restore.mutate(undoProject.id)}>撤销</button></div>}
    </div>
  );
}
