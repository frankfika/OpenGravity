import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight, BookOpen, GitFork, PenSquare, ThumbsUp } from 'lucide-react';
import type { TopicQuestion, TopicSummary, TopicWork } from '@secondplanet/shared-types';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Button } from '../../components/ui/Button';
import { topicsApi, type TopicWorkHelpItem } from '../../lib/topicsApi';
import type { AuthUser } from '../../stores/authStore';
import { WorkComposer } from './WorkComposer';
import { WorkSceneReader } from './WorkSceneReader';
import { TopicLearning } from './TopicLearning';
import {
  TOPICS_ROOT,
  WORK_STATUS_META,
  createNewDraft,
  createRemixDraft,
  createRevisionDraft,
  getApiErrorMessage,
  repoUrl,
  topicWorksQueryOptions,
  workButtonId,
  workVersionKey,
  type WorkDraft,
} from './topicWorkUtils';

interface TopicWorksSectionProps {
  topic: TopicSummary;
  user: AuthUser | null;
  questions: TopicQuestion[];
  questionsError: boolean;
}

interface TopicWorksInnerProps extends TopicWorksSectionProps {
  publishedWorks: TopicWork[];
  worksPending: boolean;
  worksError: boolean;
  onRetryWorks: () => void;
}

function TopicWorksInner({
  topic,
  user,
  questions,
  questionsError,
  publishedWorks,
  worksPending,
  worksError,
  onRetryWorks,
}: TopicWorksInnerProps) {
  const client = useQueryClient();
  const [selectedWorkId, setSelectedWorkId] = useState<string | null>(null);
  const [composerSession, setComposerSession] = useState<{ id: number; draft: WorkDraft } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<WorkDraft | null | undefined>();
  const [previewMyWorkId, setPreviewMyWorkId] = useState<string | null>(null);
  const [helpError, setHelpError] = useState<{ key: string; message: string } | null>(null);

  const loginUrl = '/auth/login?from=' + encodeURIComponent(TOPICS_ROOT + '/' + topic.key);
  const worksOpen = topic.allowWorks === true;
  const helpQueryKey = ['topic-works-help', topic.key, user?.id ?? 'guest'] as const;

  const myWorksQuery = useQuery({
    queryKey: ['topic-works-mine', topic.key, user?.id ?? 'guest'],
    queryFn: () => topicsApi.myWorks(topic.key),
    enabled: Boolean(user) && worksOpen,
    retry: false,
  });

  const helpfulQuery = useQuery({
    queryKey: helpQueryKey,
    queryFn: () => topicsApi.myHelpfulWorks(topic.key),
    enabled: Boolean(user) && worksOpen,
    retry: false,
  });

  const helpfulSet = useMemo(
    () => new Set((helpfulQuery.data ?? []).map(item => workVersionKey(item))),
    [helpfulQuery.data],
  );

  const helpMutation = useMutation({
    mutationFn: (input: { workId: string; version: number; helpful: boolean }) =>
      topicsApi.helpWork(topic.key, input.workId, { version: input.version, helpful: input.helpful }),
    retry: false,
    onSuccess: (res, variables) => {
      if (user) {
        client.setQueryData<TopicWorkHelpItem[]>(helpQueryKey, prev => {
          const list = prev ?? [];
          const filtered = list.filter(
            item => !(item.workId === variables.workId && item.version === variables.version),
          );
          return res.helpful
            ? [...filtered, { workId: variables.workId, version: variables.version }]
            : filtered;
        });
      }
      setHelpError(null);
    },
    onError: (error, variables) => {
      const key = `${variables.workId}@${variables.version}`;
      setHelpError({
        key,
        message: getApiErrorMessage(error) || '反馈提交失败，请稍后重试。',
      });
    },
  });

  const questionMap = useMemo(
    () => new Map(questions.map(item => [item.number, item])),
    [questions],
  );

  const activeWork = useMemo(() => {
    if (publishedWorks.length === 0) return null;
    if (selectedWorkId) {
      const found = publishedWorks.find(w => w.workId === selectedWorkId);
      if (found) return found;
    }
    return publishedWorks[0];
  }, [publishedWorks, selectedWorkId]);

  const myWorks = myWorksQuery.data ?? [];

  function replaceComposer(draft: WorkDraft | null) {
    setDirty(false);
    setComposerSession(prev => draft ? { id: (prev?.id ?? 0) + 1, draft } : null);
  }

  function openComposer(draft: WorkDraft | null) {
    if (dirty) setPendingDraft(draft);
    else replaceComposer(draft);
  }

  function handleSubmitted(work: TopicWork) {
    setDirty(false);
    if (user) {
      void client.invalidateQueries({ queryKey: ['topic-works-mine', topic.key, user.id] });
      if (user.role === 'admin') {
        void client.invalidateQueries({ queryKey: ['topic-works-review', topic.key, user.id] });
      }
    }
    if (work.status === 'published') {
      void client.invalidateQueries({ queryKey: ['topic-works', topic.key] });
    }
  }

  const latestMyWorkForComposer = composerSession
    ? myWorks.find(item => item.workId === composerSession.draft.workId)
    : undefined;

  const activeVersionKey = activeWork ? workVersionKey(activeWork) : '';
  const activeHelpful = activeVersionKey ? helpfulSet.has(activeVersionKey) : false;

  return (
    <section id="topic-works" aria-labelledby="topic-works-heading" className="mt-10 scroll-mt-24 space-y-6 border-t border-neutral-200 pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="topic-works-heading" className="text-xl font-semibold text-neutral-900">
            社区共创作品
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            阅读社区讲解，也可以直接写新作，或在「投稿新作品」中导入 OpenGravity Studio 讲解。
          </p>
        </div>
        {user ? (
          <Button
            leftIcon={<PenSquare size={16} aria-hidden="true" />}
            onClick={() => openComposer(createNewDraft(user.name))}
          >
            投稿新作品
          </Button>
        ) : (
          <Link
            to={loginUrl}
            className="inline-flex min-h-11 items-center rounded-full border border-neutral-200 bg-neutral-0 px-4 text-sm font-semibold text-brand-700 hover:border-brand-300 hover:bg-neutral-50"
          >
            登录后投稿或改编作品 →
          </Link>
        )}
      </div>

      <ConfirmDialog open={pendingDraft !== undefined} title="放弃当前草稿？"
        description="尚未送审的修改会丢失。" confirmText="放弃修改"
        onClose={() => setPendingDraft(undefined)} onConfirm={() => replaceComposer(pendingDraft ?? null)} />
      {composerSession && user && (
        <WorkComposer
          key={composerSession.id}
          topic={topic}
          initialDraft={composerSession.draft}
          defaultByline={user.name}
          myWorks={myWorks}
          dirty={dirty}
          onEdit={() => setDirty(true)}
          questions={questions}
          questionsError={questionsError}
          latestMyWork={latestMyWorkForComposer}
          onSubmitted={handleSubmitted}
          onRefreshMine={() => void myWorksQuery.refetch()}
          onClose={() => openComposer(null)}
        />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="space-y-3 min-w-0">
          <h3 className="text-base font-semibold text-neutral-900">
            已发布作品{publishedWorks.length > 0 ? `（${publishedWorks.length}）` : ''}
          </h3>

          {worksPending ? (
            <p role="status" className="text-sm text-neutral-600">正在加载社区作品…</p>
          ) : worksError ? (
            <div role="alert" className="og-tile space-y-3 p-4">
              <p className="text-sm text-danger-700">作品列表加载失败。</p>
              <Button variant="secondary" size="sm" onClick={onRetryWorks}>
                作品加载失败，重试
              </Button>
            </div>
          ) : publishedWorks.length === 0 ? (
            <div className="og-tile p-5 text-sm text-neutral-600">
              还没有已发布的作品。{user ? '点击「投稿新作品」分享你的讲解。' : '登录后可以率先投稿。'}
            </div>
          ) : (
            <ul className="space-y-2.5" aria-label="已发布作品列表">
              {publishedWorks.map(work => {
                const isSelected = activeWork?.workId === work.workId;
                return (
                  <li key={workVersionKey(work)}>
                    <button
                      type="button"
                      id={workButtonId(work)}
                      data-work-id={work.workId}
                      data-work-version={work.version}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedWorkId(work.workId)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        isSelected
                          ? 'border-brand-500 bg-brand-50/70'
                          : 'border-neutral-200 bg-neutral-0 hover:border-brand-300'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                        <span className="font-medium text-neutral-800">{work.byline}</span>
                        <span>v{work.version}</span>
                        <span>{Array.isArray(work.scenes) ? `${work.scenes.length} 页` : '场景异常'}</span>
                        {work.derivedFrom && (
                          <span className="rounded-full bg-brand-100 px-2 py-0.5 text-brand-700">改编作品</span>
                        )}
                        {work.allowRemix && (
                          <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-neutral-700">允许改编</span>
                        )}
                      </div>
                      <p className="mt-1.5 break-words font-semibold text-neutral-900">{work.title}</p>
                      {work.questionNumbers.length > 0 && (
                        <p className="mt-1 text-xs text-neutral-600">
                          关联问题：{work.questionNumbers.map(n => `#${n}`).join(' ')}
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          {activeWork ? (
            <article className="og-tile p-5 sm:p-6 space-y-4" aria-labelledby="active-work-title">
              <div className="space-y-2 border-b border-neutral-200 pb-4">
                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                  <span className="inline-flex items-center gap-1 font-medium text-brand-700">
                    <BookOpen size={14} aria-hidden="true" />
                    正在阅读
                  </span>
                  <span>v{activeWork.version}</span>
                  <span>署名：{activeWork.byline}</span>
                  <span>{activeWork.allowRemix ? '允许基于发布版本改编' : '暂不开放改编'}</span>
                </div>
                <h3 id="active-work-title" className="break-words text-lg font-semibold text-neutral-900 sm:text-xl">
                  {activeWork.title}
                </h3>

                {activeWork.derivedFrom && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-xs text-brand-700">
                    <span>
                      改编自 {activeWork.sourceByline ?? '原作者'} 的版本（v{activeWork.derivedFrom.version}）
                    </span>
                    {publishedWorks.some(item => item.workId === activeWork.derivedFrom?.workId) && (
                      <button
                        type="button"
                        onClick={() => setSelectedWorkId(activeWork.derivedFrom!.workId)}
                        className="font-semibold underline underline-offset-2 hover:text-brand-900"
                      >
                        查看来源作品
                      </button>
                    )}
                  </div>
                )}

                {activeWork.questionNumbers.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-neutral-600">关联讨论：</span>
                    {activeWork.questionNumbers.map(num => {
                      const q = questionMap.get(num);
                      return (
                        <a
                          key={num}
                          href={repoUrl(topic.repository) + '/issues/' + num}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-neutral-800 hover:border-brand-300 hover:text-brand-700"
                        >
                          <span>
                            #{num}
                            {q ? ` ${q.title}（${q.state === 'closed' ? '讨论已结束' : '讨论中'}）` : ''}
                          </span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </a>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-600">独立分享作品（未关联 Scion 问题）</p>
                )}
              </div>

              <WorkSceneReader
                scenes={activeWork.scenes}
                readerKey={workVersionKey(activeWork)}
                label={`阅读《${activeWork.title}》`}
              />

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-4">
                <div className="space-y-1">
                  {user ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant={activeHelpful ? 'primary' : 'secondary'}
                        size="sm"
                        aria-pressed={activeHelpful}
                        leftIcon={<ThumbsUp size={15} aria-hidden="true" />}
                        disabled={helpMutation.isPending || helpfulQuery.isPending || helpfulQuery.isError}
                        onClick={() => {
                          setHelpError(null);
                          helpMutation.mutate({
                            workId: activeWork.workId,
                            version: activeWork.version,
                            helpful: !activeHelpful,
                          });
                        }}
                      >
                        {activeHelpful ? '已标记有帮助' : '有帮助'}
                      </Button>
                      {helpfulQuery.isError && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={helpfulQuery.isFetching}
                          onClick={() => void helpfulQuery.refetch()}
                        >
                          重新加载反馈状态
                        </Button>
                      )}
                      <span className="text-xs text-neutral-600">仅记录你的个人反馈，不会关闭关联问题</span>
                    </div>
                  ) : (
                    <Link to={loginUrl} className="text-xs font-semibold text-brand-700 hover:underline">
                      登录后可标记「有帮助」（仅本人反馈，不关题）
                    </Link>
                  )}
                  {helpfulQuery.isError && (
                    <p role="alert" className="text-xs text-danger-700">
                      {getApiErrorMessage(helpfulQuery.error) || '个人反馈状态加载失败，请重试。'}
                    </p>
                  )}
                  {helpError?.key === activeVersionKey && (
                    <p role="alert" className="text-xs text-danger-700">{helpError.message}</p>
                  )}
                </div>

                {activeWork.status === 'published' && activeWork.allowRemix && (
                  user ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      leftIcon={<GitFork size={15} aria-hidden="true" />}
                      onClick={() => openComposer(createRemixDraft(activeWork, user.name))}
                    >
                      基于此版本改编
                    </Button>
                  ) : (
                    <Link
                      to={loginUrl}
                      className="inline-flex min-h-10 items-center text-sm font-semibold text-brand-700 hover:underline"
                    >
                      登录后基于此版本改编 →
                    </Link>
                  )
                )}
              </div>

              <TopicLearning topic={topic} user={user} loginUrl={loginUrl} />
            </article>
          ) : !worksPending && !worksError ? (
            <div className="og-tile p-6 text-sm text-neutral-600">
              选择一部已发布作品后，可在此逐页阅读纯文本内容。
            </div>
          ) : null}
        </div>
      </div>

      {user && (
        <section aria-labelledby="my-works-heading" className="space-y-3 border-t border-neutral-200 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="my-works-heading" className="text-base font-semibold text-neutral-900">
              我的投稿{myWorks.length > 0 ? `（${myWorks.length}）` : ''}
            </h3>
            <span className="text-xs text-neutral-600">展示你每部作品的最新版本与审核回执</span>
          </div>

          {myWorksQuery.isPending ? (
            <p role="status" className="text-sm text-neutral-600">正在加载我的投稿…</p>
          ) : myWorksQuery.isError ? (
            <div role="alert" className="og-tile space-y-3 p-4">
              <p className="text-sm text-danger-700">我的投稿加载失败。</p>
              <Button variant="secondary" size="sm" onClick={() => void myWorksQuery.refetch()}>
                重新加载我的投稿
              </Button>
            </div>
          ) : myWorks.length === 0 ? (
            <div className="og-tile p-5 text-sm text-neutral-600">
              你还没有在这个话题下投稿作品。
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {myWorks.map(work => {
                const statusMeta = WORK_STATUS_META[work.status];
                const isPreviewing = previewMyWorkId === work.workId;
                return (
                  <article key={workVersionKey(work)} className="og-tile p-4 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                        <span className="text-xs text-neutral-600">v{work.version}</span>
                      </div>
                      <span className="text-xs text-neutral-500">ID {work.workId.slice(0, 8)}</span>
                    </div>

                    <div className="space-y-1">
                      <h4 className="break-words font-semibold text-neutral-900">{work.title}</h4>
                      <p className="text-xs text-neutral-600">
                        署名：{work.byline} · {work.allowRemix ? '允许改编' : '不开放改编'}
                      </p>
                      {work.derivedFrom && (
                        <p className="text-xs text-brand-700">
                          改编来源：{work.sourceByline ?? '原作者'}（v{work.derivedFrom.version}）
                        </p>
                      )}
                      {work.questionNumbers.length > 0 && (
                        <p className="text-xs text-neutral-600">
                          关联问题：{work.questionNumbers.map(n => `#${n}`).join('、')}
                        </p>
                      )}
                    </div>

                    {work.status === 'returned' && work.reviewNote && (
                      <div
                        role="note"
                        className="rounded-xl border border-warning-500/40 bg-warning-100 px-3 py-2 text-xs text-warning-700"
                      >
                        <p className="font-semibold">退回意见</p>
                        <p className="mt-1 whitespace-pre-wrap break-words">{work.reviewNote}</p>
                      </div>
                    )}

                    {work.status === 'failed' && (
                      <div
                        role="alert"
                        className="rounded-xl border border-danger-500/40 bg-danger-100 px-3 py-2 text-xs text-danger-700"
                      >
                        <p className="font-semibold">发布失败</p>
                        <p className="mt-1 break-words">
                          {work.reviewNote || '该版本在发布阶段失败，等待管理员重试发布，或你可以继续修改后重新提交。'}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => openComposer(createRevisionDraft(work))}
                      >
                        继续修改
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-expanded={isPreviewing}
                        onClick={() => setPreviewMyWorkId(isPreviewing ? null : work.workId)}
                      >
                        {isPreviewing ? '收起预览' : '预览内容'}
                      </Button>
                    </div>

                    {isPreviewing && (
                      <WorkSceneReader
                        scenes={work.scenes}
                        readerKey={`mine-${workVersionKey(work)}`}
                        label={`预览我的投稿《${work.title}》`}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </section>
  );
}

export function TopicWorksSection({ topic, user, questions, questionsError }: TopicWorksSectionProps) {
  const worksQuery = useQuery(topicWorksQueryOptions(topic.key, true));

  return (
    <TopicWorksInner
      key={user?.id ?? 'guest'}
      topic={topic}
      user={user}
      questions={questions}
      questionsError={questionsError}
      publishedWorks={worksQuery.data ?? []}
      worksPending={worksQuery.isPending}
      worksError={worksQuery.isError}
      onRetryWorks={() => void worksQuery.refetch()}
    />
  );
}
