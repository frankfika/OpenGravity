import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ChevronDown, ChevronUp } from 'lucide-react';
import type { TopicSummary, TopicWork } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { topicsApi } from '../../lib/topicsApi';
import {
  getApiErrorMessage,
  getHttpStatus,
  inputStyle,
  publishedTopicWorks,
  topicWorksQueryOptions,
} from './topicWorkUtils';

interface WorkTakedownProps {
  topic: TopicSummary;
  userId: string;
}

interface TakedownTarget {
  topicKey: string;
  workId: string;
  version: number;
  title: string;
  byline: string;
}

export function WorkTakedown({ topic, userId }: WorkTakedownProps) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="work-takedown-heading" className="og-tile p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-danger-700">
            <Archive size={16} aria-hidden="true" />
            <h3 id="work-takedown-heading" className="text-base font-semibold text-neutral-900">
              已发布作品下架
            </h3>
          </div>
          <p className="mt-1 text-xs text-neutral-600">
            仅对已发布作品生效，下架后该版本立即从公开列表移除，需要填写原因。
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          aria-expanded={open}
          rightIcon={open
            ? <ChevronUp size={15} aria-hidden="true" />
            : <ChevronDown size={15} aria-hidden="true" />}
          onClick={() => setOpen(value => !value)}
        >
          {open ? '收起' : '展开'}
        </Button>
      </div>

      {open && (
        <WorkTakedownBody key={`${topic.key}:${userId}`} topic={topic} userId={userId} />
      )}
    </section>
  );
}

function WorkTakedownBody({ topic, userId }: WorkTakedownProps) {
  const client = useQueryClient();
  const [target, setTarget] = useState<TakedownTarget | null>(null);
  const [reason, setReason] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null);
  const submittingRef = useRef(false);

  const worksQuery = useQuery(topicWorksQueryOptions(topic.key, true));
  const works = publishedTopicWorks(worksQuery.data, topic.key);

  const takedownMutation = useMutation({
    mutationFn: (body: TakedownTarget & { reason: string }) =>
      topicsApi.takedownWork(body.topicKey, body.workId, {
        version: body.version,
        reason: body.reason,
      }),
    retry: false,
    onSuccess: (_result, body) => {
      setTarget(null);
      setReason('');
      setLocalError(null);
      setOutcome({
        kind: 'status',
        text: `已下架《${body.title}》v${body.version}，该版本不再公开展示。`,
      });
      void client.invalidateQueries({ queryKey: ['topic-works', topic.key] });
      void client.invalidateQueries({ queryKey: ['topic-works-mine', topic.key, userId] });
      void client.invalidateQueries({ queryKey: ['topic-works-review', topic.key, userId] });
      void client.invalidateQueries({ queryKey: ['topic-works-help', topic.key] });
    },
    onError: (error) => {
      const status = getHttpStatus(error);
      const message = getApiErrorMessage(error);
      if (status === 403) {
        setOutcome({ kind: 'alert', text: message || '当前账号权限不足，无法下架作品。' });
      } else if (status === 404 || status === 409) {
        // The version changed or was already removed; drop the stale selection.
        setTarget(null);
        setReason('');
        setOutcome({
          kind: 'alert',
          text: '该版本已不可下架（可能已被下架或有新版本发布），请刷新列表后重新选择。',
        });
      } else {
        setOutcome({
          kind: 'alert',
          text: message
            ? `下架请求失败：${message}`
            : '下架请求失败，尚未确认结果，请稍后重试。',
        });
      }
    },
    onSettled: () => {
      submittingRef.current = false;
    },
  });

  function resetForm() {
    setTarget(null);
    setReason('');
    setLocalError(null);
  }

  function confirmTakedown() {
    if (!target || submittingRef.current) return;
    if (target.topicKey !== topic.key) {
      resetForm();
      setOutcome({ kind: 'alert', text: '话题已切换，请在当前话题下重新选择要下架的作品。' });
      return;
    }
    const stillListed = works.some(
      work => work.workId === target.workId && work.version === target.version,
    );
    if (!stillListed) {
      resetForm();
      setOutcome({
        kind: 'alert',
        text: '该版本已不在最新已发布列表中（可能已被下架或有新版本发布），请重新选择。',
      });
      return;
    }
    const trimmed = reason.trim();
    if (trimmed.length < 1 || trimmed.length > 500) {
      setLocalError('请填写下架原因（1–500 字）。');
      return;
    }
    setLocalError(null);
    setOutcome(null);
    submittingRef.current = true;
    takedownMutation.mutate({ ...target, reason: trimmed });
  }

  const reasonId = `takedown-reason-${topic.key}`;

  return (
    <div className="mt-4 space-y-4 border-t border-neutral-200 pt-4">
      {worksQuery.isPending ? (
        <p role="status" className="text-sm text-neutral-600">正在加载当前已发布作品…</p>
      ) : worksQuery.isError ? (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-danger-700">
            {getApiErrorMessage(worksQuery.error) || '已发布作品加载失败，请重试。'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void worksQuery.refetch()}>
            重新加载
          </Button>
        </div>
      ) : works.length === 0 ? (
        <p role="status" className="text-sm text-neutral-600">当前话题没有已发布的作品。</p>
      ) : (
        <>
          <ul className="space-y-2" aria-label="可下架的已发布作品">
            {works.map((work: TopicWork) => {
              const selected = target?.workId === work.workId && target.version === work.version;
              return (
                <li
                  key={`${work.workId}@${work.version}`}
                  className={
                    'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 ' +
                    (selected ? 'border-danger-500/60 bg-danger-100' : 'border-neutral-200 bg-neutral-0')
                  }
                >
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-neutral-900">
                      《{work.title}》
                      <span className="ml-2 text-xs text-neutral-600">v{work.version}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-600">
                      署名：{work.byline} · ID {work.workId.slice(0, 8)}
                    </p>
                  </div>
                  <Button
                    variant={selected ? 'ghost' : 'secondary'}
                    size="sm"
                    onClick={() => {
                      setOutcome(null);
                      if (selected) {
                        resetForm();
                      } else {
                        setTarget({
                          topicKey: topic.key,
                          workId: work.workId,
                          version: work.version,
                          title: work.title,
                          byline: work.byline,
                        });
                        setReason('');
                        setLocalError(null);
                      }
                    }}
                  >
                    {selected ? '取消选择' : '选择'}
                  </Button>
                </li>
              );
            })}
          </ul>

          {target && (
            <div className="space-y-3 rounded-xl border border-danger-500/40 bg-neutral-0 p-4">
              <p className="text-sm text-neutral-800">
                即将下架《{target.title}》v{target.version}（署名：{target.byline}）。
                下架后该版本立即从公开作品、关联问题与个人反馈中移除，作者将不会收到自动通知。
              </p>
              <div>
                <label htmlFor={reasonId} className="mb-1.5 block text-sm font-medium text-neutral-800">
                  下架原因（必填，1–500 字）
                </label>
                <textarea
                  id={reasonId}
                  rows={3}
                  maxLength={500}
                  value={reason}
                  onChange={event => {
                    setReason(event.target.value);
                    if (localError) setLocalError(null);
                  }}
                  placeholder="请写明下架原因，将记录到审计日志"
                  className={inputStyle}
                />
              </div>
              {localError && (
                <p role="alert" className="text-sm text-danger-700">{localError}</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="danger"
                  disabled={takedownMutation.isPending}
                  isLoading={takedownMutation.isPending}
                  onClick={confirmTakedown}
                >
                  确认下架 v{target.version}
                </Button>
                <Button
                  variant="secondary"
                  disabled={takedownMutation.isPending}
                  onClick={resetForm}
                >
                  取消
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {outcome && (
        <p
          role={outcome.kind}
          className={
            outcome.kind === 'alert'
              ? 'rounded-xl bg-danger-100 px-3 py-2 text-sm text-danger-700'
              : 'rounded-xl bg-success-100 px-3 py-2 text-sm text-success-700'
          }
        >
          {outcome.text}
        </p>
      )}
    </div>
  );
}
