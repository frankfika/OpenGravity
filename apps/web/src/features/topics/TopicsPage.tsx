import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, BookOpen, MessagesSquare, ShieldCheck } from 'lucide-react';
import { topicQuestionTitle, type PublicTopicQuestion, type TopicQuestion, type TopicSummary, type TopicWork } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { Seo } from '../../components/Seo';
import { topicsApi } from '../../lib/topicsApi';
import { useAuthStore } from '../../stores/authStore';
import { TopicWorksSection } from './TopicWorksSection';
import { WorkReviewPanel } from './WorkReviewPanel';
import {
  TOPICS_ROOT,
  focusTopicWorkButton,
  inputStyle,
  normalizeText,
  publishedTopicWorks,
  repoUrl,
  topicWorksQueryOptions,
  workVersionKey,
  worksForQuestion,
} from './topicWorkUtils';

const root = TOPICS_ROOT;
const normalize = normalizeText;
const keyFor = (topic: TopicSummary) => ['topic-questions', topic.key, topic.repository] as const;

function IssueLink({ topic, item }: { topic: TopicSummary; item: TopicQuestion }) {
  return (
    <a className="flex items-center justify-between gap-3 border-t border-neutral-200 py-4 hover:text-brand-700"
      href={repoUrl(topic.repository) + '/issues/' + item.number} target="_blank" rel="noopener noreferrer">
      <span className="min-w-0 break-words">
        <span className="block text-xs text-neutral-600">#{item.number} · {item.state === 'closed' ? '讨论已结束' : '讨论中'}</span>
        <span className="mt-1 block font-semibold">{item.title}</span>
      </span>
      <ArrowUpRight className="shrink-0" size={18} aria-label="在 Scion 查看" />
    </a>
  );
}

function QuestionWorkLinks({ works }: { works: TopicWork[] }) {
  if (works.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-1 pb-4">
      <span className="text-xs text-neutral-600">已有讲解：</span>
      {works.map(work => (
        <button
          key={workVersionKey(work)}
          type="button"
          data-question-work={workVersionKey(work)}
          onClick={() => focusTopicWorkButton(work)}
          className="inline-flex min-h-9 items-center gap-1 rounded-full border border-neutral-200 bg-neutral-0 px-3 py-1 text-xs font-semibold text-brand-700 hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <BookOpen size={13} aria-hidden="true" />
          阅读讲解《{work.title}》 · {work.byline}
        </button>
      ))}
    </div>
  );
}

function Ask({ topic, questions }: { topic: TopicSummary; questions: TopicQuestion[] }) {
  const [title, setTitle] = useState('');
  const [preview, setPreview] = useState<PublicTopicQuestion | null>(null);
  const client = useQueryClient();
  const post = useMutation({
    mutationFn: (input: PublicTopicQuestion) => topicsApi.create(topic.key, input),
    retry: false,
    onSuccess: () => { void client.invalidateQueries({ queryKey: keyFor(topic) }); },
  });
  const existing = questions.find(item => normalize(item.title) === normalize(title) && normalize(title));
  const valid = topicQuestionTitle.safeParse(title);
  function reset() {
    setPreview(null);
    post.reset();
  }

  return (
    <section id="ask-community" className="og-tile scroll-mt-24 p-5 sm:p-6" aria-labelledby="ask-title">
      <h2 id="ask-title" className="text-lg font-semibold">
        {post.data ? '问题已公开' : preview ? '确认公开内容' : '请社区补充'}
      </h2>
      {post.data ? (
        <div role="status" className="mt-4">
          <IssueLink topic={topic} item={post.data} />
          <Button variant="secondary" onClick={() => { reset(); setTitle(''); }}>再提一个问题</Button>
        </div>
      ) : preview ? (
        <>
          <p className="my-3 break-words font-semibold">{preview.title}</p>
          <p className="mb-4 break-words text-sm text-neutral-600">
            将由 OpenGravity 代为发布到 Scion 公开仓库 {topic.repository}。所有人都能看到这个标题，不附带私聊或本地文件。
          </p>
          {post.isError && <p role="alert" className="mb-4 text-sm text-danger-700">尚未确认提交结果。请先查看问题列表，或用原请求重试。</p>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={post.isPending} isLoading={post.isPending} onClick={() => post.mutate(preview)}>
              {post.isError ? '重试原请求' : '确认公开提问'}
            </Button>
            <Button variant="ghost" disabled={post.isPending} onClick={reset}>返回修改</Button>
          </div>
        </>
      ) : (
        <>
          <label htmlFor="topic-question" className="my-3 block text-sm text-neutral-600">写下可以公开的问题，不要填写私人信息。</label>
          <textarea id="topic-question" className={inputStyle} value={title} rows={3}
            onChange={event => setTitle(event.target.value)} maxLength={120} placeholder="希望大家讲清楚什么？" />
          <p className="mb-4 text-xs text-neutral-600">单行标题，4–120 个字符</p>
          {existing && <div className="mb-4 text-sm">已有类似讨论，可以先看看。<IssueLink topic={topic} item={existing} /></div>}
          <Button disabled={!valid.success} onClick={() => {
            if (valid.success) setPreview({ title: valid.data, requestId: crypto.randomUUID(), confirmPublic: true });
          }}>预览公开内容</Button>
        </>
      )}
    </section>
  );
}

function AdminReviewGate({
  topic,
  userId,
  onBack,
}: {
  topic: TopicSummary;
  userId: string;
  onBack: () => void;
}) {
  const myWorksQuery = useQuery({
    queryKey: ['topic-works-mine', topic.key, userId],
    queryFn: () => topicsApi.myWorks(topic.key),
    retry: false,
  });
  const myWorkIds = useMemo(
    () => new Set((myWorksQuery.data ?? []).map(item => item.workId)),
    [myWorksQuery.data],
  );
  return (
    <WorkReviewPanel
      key={userId}
      topic={topic}
      userId={userId}
      myWorkIds={myWorkIds}
      checkingOwnership={myWorksQuery.isPending}
      onBack={onBack}
    />
  );
}

function Discussion({ topic }: { topic: TopicSummary }) {
  const user = useAuthStore(state => state.user);
  const [search, setSearch] = useState('');
  const [searchParams, setSearchParams] = useSearchParams();
  const worksEnabled = topic.allowWorks === true;
  const isReviewView = worksEnabled && searchParams.get('view') === 'review';

  const query = useQuery({
    queryKey: keyFor(topic),
    queryFn: () => topicsApi.questions(topic.key),
    enabled: !isReviewView,
    retry: false,
  });
  const questions = query.data?.questions ?? [];
  const matches = questions.filter(item => normalize(item.title).includes(normalize(search)));

  const worksQuery = useQuery(topicWorksQueryOptions(topic.key, worksEnabled && !isReviewView));
  const publishedWorks = useMemo(
    () => publishedTopicWorks(worksQuery.data, topic.key),
    [worksQuery.data, topic.key],
  );

  function openReviewView() {
    const next = new URLSearchParams(searchParams);
    next.set('view', 'review');
    setSearchParams(next);
  }

  function closeReviewView() {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    setSearchParams(next);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to={root} className="text-sm text-brand-700">← 全部 AI 话题</Link>
        {worksEnabled && user?.role === 'admin' && (
          <nav aria-label="话题视图切换" className="flex flex-wrap items-center gap-2">
            <Button
              variant={!isReviewView ? 'secondary' : 'ghost'}
              size="sm"
              aria-current={!isReviewView ? 'page' : undefined}
              onClick={closeReviewView}
            >
              话题讨论与作品
            </Button>
            <Button
              variant={isReviewView ? 'primary' : 'secondary'}
              size="sm"
              leftIcon={<ShieldCheck size={15} aria-hidden="true" />}
              aria-current={isReviewView ? 'page' : undefined}
              onClick={openReviewView}
            >
              管理员审核入口
            </Button>
          </nav>
        )}
      </div>

      <h1 className="og-title og-star my-5">{topic.name}</h1>

      {isReviewView ? (
        user?.role === 'admin' ? (
          <AdminReviewGate key={user.id} topic={topic} userId={user.id} onBack={closeReviewView} />
        ) : (
          <div role="alert" className="og-tile space-y-4 p-6">
            <p className="text-base font-semibold text-danger-700">权限不足</p>
            <p className="text-sm text-neutral-700">
              仅管理员可访问作品审核台。
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={closeReviewView}>返回话题内容</Button>
              {!user && (
                <Link
                  to={'/auth/login?from=' + encodeURIComponent(root + '/' + topic.key + '?view=review')}
                  className="inline-flex min-h-10 items-center px-3 text-sm font-semibold text-brand-700 hover:underline"
                >
                  使用管理员账号登录 →
                </Link>
              )}
            </div>
          </div>
        )
      ) : (
        <>
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <section className="min-w-0" aria-labelledby="question-list">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold" id="question-list">大家在问</h2>
                <div className="flex flex-wrap items-center gap-3">
                  {worksEnabled && (
                    <a href="#topic-works" className="py-2 text-sm font-semibold text-brand-700">社区作品 ↓</a>
                  )}
                  {topic.allowQuestions && query.data && !query.isError && (
                    <a href="#ask-community" className="py-2 text-sm font-semibold text-brand-700 lg:hidden">向社区提问 ↓</a>
                  )}
                </div>
              </div>
              {query.isPending ? <p role="status">正在读取 Scion 讨论…</p> : query.isError ? (
                <Button variant="secondary" onClick={() => void query.refetch()}>话题暂不可用，重新加载</Button>
              ) : (
                <>
                  <input type="search" className={inputStyle} aria-label="查找已有问题" placeholder="在最近的问题中查找"
                    value={search} onChange={event => setSearch(event.target.value)} />
                  <p className="my-3 text-xs text-neutral-600">
                    {query.data.hasMore && '仅展示最近 50 条。'}在 Scion 打开问题，查看完整讨论。
                  </p>
                  {!matches.length && <p>{search ? '最近的问题中没有匹配项。' : '还没有公开问题。'}</p>}
                  {matches.map(item => (
                    <div key={item.number}>
                      <IssueLink topic={topic} item={item} />
                      <QuestionWorkLinks works={worksForQuestion(publishedWorks, item.number)} />
                    </div>
                  ))}
                  <a className="mt-4 inline-block text-sm font-semibold text-brand-700" href={repoUrl(topic.repository) + '/issues'}
                    target="_blank" rel="noopener noreferrer">查看仓库全部讨论 ↗</a>
                </>
              )}
            </section>
            {!query.isError && query.data && (topic.allowQuestions ? (
              user ? <Ask key={user.id} topic={topic} questions={questions} /> :
                <Link id="ask-community" className="og-tile scroll-mt-24 p-5 font-semibold text-brand-700" to={'/auth/login?from=' + encodeURIComponent(root + '/' + topic.key)}>登录后向社区提问 →</Link>
            ) : <p className="og-tile p-5 text-neutral-600">这个话题暂时只开放阅读。</p>)}
          </div>

          {worksEnabled && (
            <TopicWorksSection
              topic={topic}
              user={user}
              questions={questions}
              questionsError={query.isError}
            />
          )}
        </>
      )}
    </>
  );
}

export default function TopicsPage() {
  const { key } = useParams();
  const topics = useQuery({ queryKey: ['topics'], queryFn: topicsApi.list, retry: false });
  const topic = topics.data?.find(t => t.key === key);
  return (
    <section className="mx-auto min-h-[60vh] max-w-5xl px-5 py-10">
      <Seo title={topic?.name ?? 'AI 话题'} description="阅读话题讨论，向社区提出问题或共创作品。" path={key ? root + '/' + key : root} />
      {topics.isPending ? <p role="status">正在加载话题…</p> : topics.isError ? (
        <Button onClick={() => void topics.refetch()}>话题加载失败，重试</Button>
      ) : key ? (
        topic ? <Discussion key={topic.key + topic.repository} topic={topic} /> :
          <Link to={root}>没有找到这个话题，返回话题目录</Link>
      ) : (
        <>
          <p className="text-sm font-semibold text-brand-700">OpenGravity 实验室</p>
          <h1 className="og-title og-star my-5">AI 话题</h1>
          {!topics.data.length && <p className="text-neutral-600">还没有开放的话题。</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {topics.data.map(t => (
              <Link className="og-tile min-w-0 p-6" key={t.key} to={root + '/' + t.key}>
                <MessagesSquare size={22} className="mb-4 text-brand-700" />
                <h2 className="break-words text-xl font-semibold">{t.name}</h2>
                <p className="mt-3 text-sm text-neutral-600">
                  {t.allowWorks === true
                    ? t.allowQuestions ? '查看讨论、作品或参与共创' : '查看讨论与共创作品'
                    : t.allowQuestions ? '查看讨论或提问' : '查看讨论'} →
                </p>
              </Link>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
