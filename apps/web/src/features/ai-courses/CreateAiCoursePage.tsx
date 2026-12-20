import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { CourseQuestionComposer } from './CourseQuestionComposer';
import { aiCoursesApi } from './aiCoursesApi';
import type { CreateLearningProjectInput } from './aiCourses.types';
import { aiCourseKeys, learningHomeKeys } from './queryKeys';
import { mapAiCourseError } from './aiCourseErrors';
import { peekTopicQuestion, takeTopicQuestion } from './topicQuestion';
import { Button } from '../../components/ui/Button';
import { useAuthStore } from '../../stores/authStore';

export function CreateAiCoursePage() {
  const userId = useAuthStore((state) => state.user?.id);
  // 整页内容按账号 id 隔离：切换账号立即重置全部本地状态，
  // 不显示也不写入上个账号的交接问题或表单数据。
  return <CreateAiCoursePageContent key={userId ?? 'anonymous'} />;
}

function CreateAiCoursePageContent() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const onboarding = searchParams.get('onboarding') === '1';
  const user = useAuthStore((state) => state.user);
  // 话题阅读交接来的私人问题：模块内一次性内存读取，绑定当前账号，
  // 不进 URL/历史/持久存储；读取后本页以外无法再取。
  // 初始化只读快照（StrictMode 双调用初始化器也安全，禁止渲染时删除 pending）；
  // 挂载提交后在 effect 里一次性清除，且仅当 pending 仍是同账号同一条快照时才消耗。
  const [stagedQuestion] = useState(() => peekTopicQuestion(user?.id));
  useEffect(() => {
    if (stagedQuestion && peekTopicQuestion(stagedQuestion.userId) === stagedQuestion) {
      takeTopicQuestion(stagedQuestion.userId);
    }
  }, [stagedQuestion]);
  const createRequest = useRef<{ canonicalInput: string; key: string } | null>(null);
  const [retryAt, setRetryAt] = useState<Date | null>(null);
  const create = useMutation({
    mutationFn: (input: CreateLearningProjectInput) => {
      const canonicalInput = JSON.stringify(input);
      if (!createRequest.current || createRequest.current.canonicalInput !== canonicalInput) {
        createRequest.current = { canonicalInput, key: crypto.randomUUID() };
      }
      return aiCoursesApi.createProject(input, createRequest.current.key);
    },
    onSuccess: (project) => {
      // The 202 response is intentionally not a LearningProjectDetail. Putting
      // it under the detail key would keep the incomplete shape fresh for five
      // minutes and crash the plan page when it reads course.title.
      queryClient.removeQueries({ queryKey: aiCourseKeys.detail(project.projectId), exact: true });
      void queryClient.invalidateQueries({ queryKey: aiCourseKeys.listRoot() });
      navigate(`/ai-courses/${project.projectId}/plan`);
    },
  });
  const error = create.isError ? mapAiCourseError(create.error) : null;
  useEffect(() => {
    if (error?.retryAfterSeconds) setRetryAt(new Date(Date.now() + error.retryAfterSeconds * 1000));
  }, [error?.retryAfterSeconds]);

  // C-07 方案 A: 注册后 onboarding。如果用户**名下已有 LearningProject**,
  // 直接落首页,跳过 onboarding。getLearningHome 的 items 是混合 ai_personal /
  // platform 的"我的首页"流,长度 > 0 即视为"名下有项目"。
  const learningHome = useQuery({
    queryKey: learningHomeKeys.all,
    queryFn: () => aiCoursesApi.getLearningHome(),
    enabled: onboarding,
    retry: false,
  });
  const [hasRedirected, setHasRedirected] = useState(false);
  useEffect(() => {
    if (!onboarding) return;
    if (hasRedirected) return;
    if (learningHome.isSuccess && learningHome.data.items.length > 0) {
      setHasRedirected(true);
      navigate('/', { replace: true });
    }
  }, [onboarding, hasRedirected, learningHome.isSuccess, learningHome.data, navigate]);

  const handleSkip = () => {
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-[calc(100vh-72px)] bg-neutral-100 px-4 py-8 dark:bg-neutral-950 dark:text-neutral-900 md:px-8 md:py-14 [&_.bg-neutral-0]:dark:bg-neutral-100 [&_.bg-white]:dark:bg-neutral-100 [&_.border-neutral-200]:dark:border-neutral-400 [&_.text-neutral-950]:dark:text-neutral-900 [&_.text-neutral-600]:dark:text-neutral-800 [&_.text-neutral-500]:dark:text-neutral-800 [&_.text-neutral-700]:dark:text-neutral-800 [&_.text-neutral-800]:dark:text-neutral-900">
      <div className="mx-auto max-w-4xl">
        <Link to="/ai-courses" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-neutral-600 hover:text-neutral-950">
          <ArrowLeft className="h-4 w-4" /> 返回课程工坊
        </Link>
        <div className="mb-8 mt-5">
          {onboarding && (
            <p className="text-sm font-semibold text-neutral-500">
              欢迎，先告诉 AI 你想学什么
            </p>
          )}
          <h1 className="mt-2 max-w-3xl text-4xl font-semibold tracking-[-0.04em] text-neutral-950 md:text-6xl">
            从一个真实问题开始。
          </h1>
          {onboarding && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-neutral-500">
                可随时跳过，之后从首页也能开始。
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleSkip}
                data-testid="onboarding-skip"
              >
                跳过
              </Button>
            </div>
          )}
        </div>
        {stagedQuestion && (
          <div role="note" className="mb-6 rounded-2xl border border-brand-300/50 bg-brand-50/60 p-4 text-sm text-neutral-800">
            <p className="font-semibold text-brand-700">来自「{stagedQuestion.topicName}」话题的私人问题</p>
            <p className="mt-1 leading-6">
              只根据这个问题规划课程，不携带作品正文或原文。请在下方核对并明确提交后才会创建课程。
            </p>
            <Link
              to={`/labs/topics/${stagedQuestion.topicKey}`}
              className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
            >
              回到「{stagedQuestion.topicName}」话题继续创作 →
            </Link>
          </div>
        )}
        <CourseQuestionComposer
          key={stagedQuestion ? 'staged-topic-question' : 'default'}
          initialQuestion={stagedQuestion?.question ?? searchParams.get('q') ?? ''}
          persistDraft={!stagedQuestion}
          submitting={create.isPending || Boolean(retryAt)}
          error={error?.message ?? null}
          errorActionHref={error?.feedbackHref}
          retryAt={retryAt}
          onRetryReady={() => setRetryAt(null)}
          onSubmit={(input) => create.mutate(input)}
        />
      </div>
    </div>
  );
}