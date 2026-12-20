import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, PenSquare, X } from 'lucide-react';
import type { TopicSummary } from '@secondplanet/shared-types';
import type { AuthUser } from '../../stores/authStore';
import { Button } from '../../components/ui/Button';
import { aiCourseCapabilityKeys, getAiCourseCapability } from '../ai-courses/aiCourseCapability';
import { stageTopicQuestion } from '../ai-courses/topicQuestion';

const MAX_QUESTION = 500;

interface TopicLearningProps {
  topic: TopicSummary;
  user: AuthUser | null;
  loginUrl: string;
}

interface TopicLearningPanelProps extends TopicLearningProps {
  onClose: () => void;
}

function TopicLearningPanel({ topic, user, loginUrl, onClose }: TopicLearningPanelProps) {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  // 能力查询只在用户打开本面板后发起，普通话题浏览不会触碰 AI 课程接口。
  const capability = useQuery({
    queryKey: aiCourseCapabilityKeys.all,
    queryFn: getAiCourseCapability,
    staleTime: 30_000,
    retry: 1,
    enabled: Boolean(user),
  });
  const trimmed = question.trim();
  const canUseWorkshop = Boolean(user) && capability.data?.enabled === true;

  async function copyQuestion() {
    if (!trimmed) return;
    try {
      await navigator.clipboard.writeText(trimmed);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  function goWorkshop() {
    if (!user || !trimmed) return;
    stageTopicQuestion({
      userId: user.id,
      question: trimmed,
      topicKey: topic.key,
      topicName: topic.name,
    });
    navigate('/ai-courses/new');
  }

  return (
    <div className="space-y-4 border-t border-neutral-200 pt-4" aria-label="整理私人学习问题">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-neutral-900">整理私人学习问题</h4>
          <p className="mt-1 text-xs leading-5 text-neutral-600">
            手写下你想弄懂的问题。课程工坊只根据这个问题规划课程，不会携带作品标题、正文或原文。
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="收起私人学习问题"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div>
        <label htmlFor="topic-learning-question" className="text-xs font-medium text-neutral-800">
          我的学习问题
        </label>
        <textarea
          id="topic-learning-question"
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value.slice(0, MAX_QUESTION));
            setCopyState('idle');
          }}
          rows={3}
          maxLength={MAX_QUESTION}
          placeholder="例如：我还是不理解并行工作区合并时为什么会冲突……"
          className="mt-1.5 w-full resize-none rounded-xl border border-neutral-200 bg-neutral-0 px-3.5 py-3 text-sm leading-6 text-neutral-900 placeholder:text-neutral-400 focus-visible:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/20"
        />
        <p id="topic-learning-count" className="mt-1 text-right text-xs text-neutral-500">
          {MAX_QUESTION - question.length}
        </p>
      </div>

      {trimmed && (
        <div aria-label="问题预览" className="rounded-xl border border-brand-300/50 bg-brand-50/60 px-3.5 py-3 text-sm text-neutral-800">
          <p className="text-xs font-semibold text-brand-700">预览 · 只根据这个问题规划课程</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{trimmed}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Copy size={14} aria-hidden="true" />}
          disabled={!trimmed}
          onClick={() => void copyQuestion()}
        >
          复制问题
        </Button>
        {user ? (
          capability.isPending ? (
            <span role="status" className="text-xs text-neutral-600">正在确认 AI 课程是否可用…</span>
          ) : canUseWorkshop ? (
            <Button size="sm" disabled={!trimmed} onClick={goWorkshop}>
              去课程工坊
            </Button>
          ) : (
            <span className="text-xs text-neutral-600">
              {capability.isError ? '暂时无法确认 AI 课程是否可用' : 'AI 课程暂未开放'}
              ，可复制问题保留练习。
              {capability.isError && (
                <button
                  type="button"
                  className="ml-2 font-semibold text-brand-700 underline underline-offset-2"
                  onClick={() => void capability.refetch()}
                >
                  重新检查
                </button>
              )}
            </span>
          )
        ) : (
          <Link to={loginUrl} className="text-xs font-semibold text-brand-700 hover:underline">
            登录后去课程工坊 →
          </Link>
        )}
        {copyState === 'copied' && <span role="status" className="text-xs text-success-700">已复制，可粘贴保留</span>}
        {copyState === 'failed' && <span role="alert" className="text-xs text-danger-700">复制失败，请手动选择文本复制</span>}
      </div>
    </div>
  );
}

export function TopicLearning({ topic, user, loginUrl }: TopicLearningProps) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <div className="border-t border-neutral-200 pt-4">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<PenSquare size={15} aria-hidden="true" />}
          onClick={() => setOpen(true)}
        >
          整理私人学习问题
        </Button>
        <p className="mt-2 text-xs text-neutral-600">
          把阅读中的疑问整理成一个私人问题，之后可去课程工坊只根据这个问题规划课程。
        </p>
      </div>
    );
  }

  return <TopicLearningPanel topic={topic} user={user} loginUrl={loginUrl} onClose={() => setOpen(false)} />;
}
