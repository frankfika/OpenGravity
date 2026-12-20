import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { topicReview, type TopicReview, type TopicSummary, type TopicWork } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { topicsApi } from '../../lib/topicsApi';
import { WorkSceneReader } from './WorkSceneReader';
import { WorkTakedown } from './WorkTakedown';
import {
  WORK_STATUS_META,
  getApiErrorMessage,
  getHttpStatus,
  inputStyle,
  workVersionKey,
} from './topicWorkUtils';

interface WorkReviewPanelProps {
  topic: TopicSummary;
  userId: string;
  myWorkIds: Set<string>;
  checkingOwnership?: boolean;
  onBack: () => void;
}

interface ReviewItemCardProps {
  topic: TopicSummary;
  work: TopicWork;
  isSelfAuthored: boolean;
  checkingOwnership: boolean;
  onReviewed: (result: TopicWork) => void;
}

function ReviewItemCard({ topic, work, isSelfAuthored, checkingOwnership, onReviewed }: ReviewItemCardProps) {
  const [note, setNote] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);
  const noteInputRef = useRef<HTMLTextAreaElement>(null);

  const reviewMutation = useMutation({
    mutationFn: (body: TopicReview) => topicsApi.reviewWork(topic.key, work.workId, body),
    retry: false,
    onSuccess: (result) => {
      setLocalError(null);
      if (result.status === 'failed') {
        setLastOutcome({
          kind: 'alert',
          text: `发布失败：《${result.title}》v${result.version} 未能完成发布${result.reviewNote ? `（${result.reviewNote}）` : ''}，请稍后重试发布或退回修改。`,
        });
      } else if (result.status === 'published') {
        setLastOutcome({
          kind: 'status',
          text: `已批准发布《${result.title}》v${result.version}。`,
        });
        setNote('');
      } else if (result.status === 'returned') {
        setLastOutcome({
          kind: 'status',
          text: `已退回《${result.title}》v${result.version}，退回意见已记录。`,
        });
        setNote('');
      }
      onReviewed(result);
    },
    onError: (error) => {
      const status = getHttpStatus(error);
      const message = getApiErrorMessage(error);
      if (status === 403) {
        setLastOutcome({
          kind: 'alert',
          text: message || '不能审核自己提交的作品，或当前账号权限不足。',
        });
      } else if (status === 409) {
        setLastOutcome({
          kind: 'alert',
          text: message || '该作品版本已更新（409），请刷新审核队列后再操作。',
        });
      } else {
        setLastOutcome({
          kind: 'alert',
          text: message
            ? `发布或审核请求失败：${message}`
            : '发布或审核请求失败，尚未确认结果，请稍后重试。',
        });
      }
    },
  });

  function submitDecision(decision: 'publish' | 'return') {
    if (isSelfAuthored) return;
    const parsed = topicReview.safeParse({
      version: work.version,
      decision,
      note,
    });
    if (!parsed.success) {
      setLocalError(decision === 'return' ? '退回作品必须填写原因（1–500 字）。' : '审核备注不能超过 500 字。');
      noteInputRef.current?.focus();
      return;
    }
    setLocalError(null);
    setLastOutcome(null);
    reviewMutation.mutate(parsed.data);
  }

  const meta = WORK_STATUS_META[work.status];
  const noteId = `review-note-${work.workId}-${work.version}`;

  return (
    <article className="og-tile p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-neutral-200 pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
              {meta.label}
            </span>
            <span className="text-xs text-neutral-600">v{work.version}</span>
            <span className="text-xs text-neutral-500">ID {work.workId.slice(0, 8)}</span>
          </div>
          <h3 className="mt-2 break-words text-lg font-semibold text-neutral-900">{work.title}</h3>
          <p className="mt-1 text-sm text-neutral-700">
            署名：{work.byline} · {work.allowRemix ? '允许改编' : '不允许改编'}
          </p>
          {work.derivedFrom && (
            <p className="mt-1 text-xs text-brand-700">
              改编来源：{work.sourceByline ?? '原作者'}（v{work.derivedFrom.version}）
            </p>
          )}
          <p className="mt-1 text-xs text-neutral-600">
            {work.questionNumbers.length > 0
              ? `关联问题：${work.questionNumbers.map(n => `#${n}`).join('、')}`
              : '未关联问题（独立分享）'}
          </p>
        </div>
      </div>

      {work.status === 'failed' && (
        <div
          role="alert"
          className="rounded-xl border border-danger-500/40 bg-danger-100 px-4 py-3 text-sm text-danger-700"
        >
          <p className="font-semibold">上次发布失败（可重试发布）</p>
          {work.reviewNote && <p className="mt-1 break-words text-xs">{work.reviewNote}</p>}
        </div>
      )}

      <WorkSceneReader
        scenes={work.scenes}
        readerKey={`review-${workVersionKey(work)}`}
        label={`待审核作品《${work.title}》场景预览`}
      />

      {isSelfAuthored ? (
        <div
          role="note"
          className="rounded-xl border border-warning-500/40 bg-warning-100 px-4 py-3 text-sm text-warning-700"
        >
          不能审核自己提交的作品，请由其他管理员进行审核。
        </div>
      ) : (
        <div className="space-y-3">
          <div>
            <label htmlFor={noteId} className="mb-1.5 block text-sm font-medium text-neutral-800">
              审核意见（退回时必填）
            </label>
            <textarea
              ref={noteInputRef}
              id={noteId}
              rows={3}
              maxLength={500}
              value={note}
              onChange={event => {
                setNote(event.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="批准时可选填备注；退回时请写明具体修改建议（最多 500 字）"
              className={inputStyle}
            />
          </div>

          {localError && (
            <p role="alert" className="text-sm text-danger-700">{localError}</p>
          )}

          {lastOutcome && (
            <p
              role={lastOutcome.kind}
              className={
                lastOutcome.kind === 'alert'
                  ? 'rounded-xl bg-danger-100 px-3 py-2 text-sm text-danger-700'
                  : 'rounded-xl bg-success-100 px-3 py-2 text-sm text-success-700'
              }
            >
              {lastOutcome.text}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={reviewMutation.isPending || checkingOwnership}
              isLoading={reviewMutation.isPending}
              onClick={() => submitDecision('publish')}
            >
              {work.status === 'failed' ? '重试发布' : '批准发布'}
            </Button>
            <Button
              variant="secondary"
              disabled={reviewMutation.isPending || checkingOwnership}
              onClick={() => submitDecision('return')}
            >
              退回修改
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}

export function WorkReviewPanel({
  topic,
  userId,
  myWorkIds,
  checkingOwnership = false,
  onBack,
}: WorkReviewPanelProps) {
  const client = useQueryClient();
  const [recentNotice, setRecentNotice] = useState<string | null>(null);

  const reviewQuery = useQuery({
    queryKey: ['topic-works-review', topic.key, userId],
    queryFn: () => topicsApi.reviewWorks(topic.key),
    retry: false,
  });

  const errorStatus = getHttpStatus(reviewQuery.error);

  function handleReviewed(result: TopicWork) {
    if (result.status === 'published') {
      setRecentNotice(`已发布《${result.title}》v${result.version}。`);
    } else if (result.status === 'returned') {
      setRecentNotice(`已退回《${result.title}》v${result.version}。`);
    } else if (result.status === 'failed') {
      setRecentNotice(`《${result.title}》v${result.version} 发布失败，已保留在队列中可重试。`);
    }
    void client.invalidateQueries({ queryKey: ['topic-works-review', topic.key, userId] });
    void client.invalidateQueries({ queryKey: ['topic-works', topic.key] });
    void client.invalidateQueries({ queryKey: ['topic-works-mine', topic.key, userId] });
  }

  return (
    <section aria-labelledby="admin-review-heading" className="space-y-5">
      <div className="og-tile flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-brand-700">
            <ShieldCheck size={18} aria-hidden="true" />
            <span className="text-xs font-semibold">管理员独立审核入口</span>
          </div>
          <h2 id="admin-review-heading" className="mt-1 text-xl font-semibold text-neutral-900">
            {topic.name} · 作品审核台
          </h2>
          <p className="mt-1 text-xs text-neutral-600">
            展示待审核与发布失败可重试的作品。退回时必须填写原因，且不能审核自己提交的作品。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={15} aria-hidden="true" />}
            onClick={() => void reviewQuery.refetch()}
          >
            刷新队列
          </Button>
          <Button variant="ghost" size="sm" onClick={onBack}>
            ← 返回话题页
          </Button>
        </div>
      </div>

      {recentNotice && (
        <p role="status" className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-800">
          {recentNotice}
        </p>
      )}

      {reviewQuery.isPending ? (
        <p role="status" className="text-sm text-neutral-600">正在加载待审核作品…</p>
      ) : reviewQuery.isError ? (
        errorStatus === 403 ? (
          <div role="alert" className="og-tile p-5 text-sm text-danger-700">
            <p className="font-semibold">权限不足</p>
            <p className="mt-1">仅管理员可访问此话题的作品审核队列。</p>
          </div>
        ) : (
          <div role="alert" className="og-tile space-y-3 p-5">
            <p className="text-sm text-danger-700">
              {getApiErrorMessage(reviewQuery.error) || '审核队列加载失败，请重试。'}
            </p>
            <Button variant="secondary" onClick={() => void reviewQuery.refetch()}>
              重新加载审核队列
            </Button>
          </div>
        )
      ) : reviewQuery.data.length === 0 ? (
        <div className="og-tile p-6 text-sm text-neutral-600">
          当前没有待审核或发布失败的作品。
        </div>
      ) : (
        <div className="space-y-4">
          {reviewQuery.data.map(work => (
            <ReviewItemCard
              key={workVersionKey(work)}
              topic={topic}
              work={work}
              isSelfAuthored={myWorkIds.has(work.workId)}
              checkingOwnership={checkingOwnership}
              onReviewed={handleReviewed}
            />
          ))}
        </div>
      )}

      <WorkTakedown topic={topic} userId={userId} />
    </section>
  );
}
