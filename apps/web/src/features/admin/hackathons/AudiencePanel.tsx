import { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Search, X } from 'lucide-react';
import {
  hackathonAudienceApi,
  type AudienceChannel,
  type AudienceEventOption,
  type AudienceFollowUpFilter,
  type AudienceFollowUpStatus,
  type AudienceItem,
  type AudienceSegment,
  type AudienceSummary,
} from '../../../lib/hackathonAudienceApi';
import { extractErrorMessage } from '../../../lib/apiError';
import { QueryErrorState } from '../../../components/QueryErrorState';
import { useToast } from '../../../components/auth/Toast';
import {
  AdminPanel,
  ADMIN_INPUT_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';
import { AudienceSummaryCards } from './AudienceSummaryCards';

const PAGE_SIZE = 20;

const CHANNEL_OPTIONS: ReadonlyArray<{ value: AudienceChannel; label: string }> = [
  { value: 'all', label: '全部渠道' },
  { value: 'invited', label: '受邀报名' },
  { value: 'direct', label: '直接报名' },
];

export const FOLLOW_UP_LABELS: Record<AudienceFollowUpStatus, string> = {
  pending: '待跟进',
  contacted: '已联系',
  interested: '有意向',
  declined: '不再联系',
};

const FOLLOW_UP_STATUS_OPTIONS: ReadonlyArray<{
  value: AudienceFollowUpStatus;
  label: string;
}> = [
  { value: 'pending', label: FOLLOW_UP_LABELS.pending },
  { value: 'contacted', label: FOLLOW_UP_LABELS.contacted },
  { value: 'interested', label: FOLLOW_UP_LABELS.interested },
  { value: 'declined', label: FOLLOW_UP_LABELS.declined },
];

const FOLLOW_UP_FILTER_OPTIONS: ReadonlyArray<{
  value: AudienceFollowUpFilter;
  label: string;
}> = [
  { value: 'all', label: '全部跟进状态' },
  ...FOLLOW_UP_STATUS_OPTIONS,
];

interface SegmentOption {
  value: AudienceSegment;
  label: string;
  requiresTarget?: boolean;
  getCount?: (summary: AudienceSummary) => number;
}

const SEGMENT_OPTIONS: ReadonlyArray<SegmentOption> = [
  { value: 'all', label: '全部', getCount: (s) => s.total },
  { value: 'active', label: '有效报名', getCount: (s) => s.active },
  { value: 'prospects', label: '待邀约', requiresTarget: true, getCount: (s) => s.prospects },
  { value: 'converted', label: '已回流', requiresTarget: true, getCount: (s) => s.converted },
  { value: 'unsubmitted', label: '未交作品' },
  { value: 'submitted', label: '已交作品', getCount: (s) => s.submitted },
  { value: 'checked_in', label: '已签到', getCount: (s) => s.checkedIn },
  { value: 'returning', label: '老参赛者', getCount: (s) => s.returning },
  { value: 'winner', label: '获奖者', getCount: (s) => s.winners },
  { value: 'rejoined', label: '取消后重报', getCount: (s) => s.rejoined },
  { value: 'cancelled', label: '已取消', getCount: (s) => s.cancelled },
];

function parseTime(iso: string): number {
  const ts = new Date(iso).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('zh-CN');
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatEventOptionLabel(event: AudienceEventOption): string {
  const dateText = formatShortDate(event.startDate);
  return dateText ? `${event.title}（${dateText}）` : event.title;
}

function getDisabledFollowUpReason(item: AudienceItem): string {
  if (item.converted) return '已报名目标活动';
  if (!item.active) return '来源未有效报名';
  return '目标已有记录或已取消，不可跟进';
}

export interface AudiencePanelProps {
  initialSourceId?: string;
  initialSourceTitle?: string;
}

export function AudiencePanel({ initialSourceId = '', initialSourceTitle }: AudiencePanelProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const sourceSelectId = useId();
  const targetSelectId = useId();
  const channelSelectId = useId();
  const followUpSelectId = useId();

  const [sourceId, setSourceId] = useState(initialSourceId);
  const [targetId, setTargetId] = useState('');
  const [segment, setSegment] = useState<AudienceSegment>('all');
  const [channel, setChannel] = useState<AudienceChannel>('all');
  const [followUp, setFollowUp] = useState<AudienceFollowUpFilter>('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const [cachedEvents, setCachedEvents] = useState<AudienceEventOption[]>([]);

  const effectiveTargetId = sourceId ? targetId : '';
  const effectiveFollowUp: AudienceFollowUpFilter = effectiveTargetId ? followUp : 'all';
  const effectiveSegment: AudienceSegment =
    !effectiveTargetId && (segment === 'converted' || segment === 'prospects')
      ? 'all'
      : segment;

  const queryParams = useMemo(
    () => ({
      sourceId: sourceId || undefined,
      targetId: effectiveTargetId || undefined,
      search: search || undefined,
      segment: effectiveSegment,
      channel,
      followUp: effectiveFollowUp,
      page,
      limit: PAGE_SIZE,
    }),
    [sourceId, effectiveTargetId, search, effectiveSegment, channel, effectiveFollowUp, page],
  );

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['admin-hackathon-audience', queryParams],
    queryFn: () => hackathonAudienceApi.getAudience(queryParams),
  });

  useEffect(() => {
    if (data?.events) {
      setCachedEvents(data.events);
    }
  }, [data?.events]);

  const events = data?.events ?? cachedEvents;
  const sourceEvent = useMemo(
    () => (sourceId ? events.find((item) => item.id === sourceId) : undefined),
    [events, sourceId],
  );

  const targetEvents = useMemo(() => {
    if (!sourceEvent) return [];
    const sourceStart = parseTime(sourceEvent.startDate);
    return events
      .filter((item) => item.id !== sourceEvent.id && parseTime(item.startDate) > sourceStart)
      .sort((a, b) => parseTime(a.startDate) - parseTime(b.startDate));
  }, [events, sourceEvent]);

  const selectedTargetEvent = useMemo(
    () => (effectiveTargetId ? targetEvents.find((item) => item.id === effectiveTargetId) : undefined),
    [targetEvents, effectiveTargetId],
  );

  useEffect(() => {
    if (!data || !targetId) return;
    if (!sourceId || !targetEvents.some((item) => item.id === targetId)) {
      setTargetId('');
      setFollowUp('all');
      if (segment === 'converted' || segment === 'prospects') {
        setSegment('all');
      }
    }
  }, [data, sourceId, targetId, targetEvents, segment]);

  const total = data?.total ?? 0;
  const limit = data?.limit || PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / limit));

  useEffect(() => {
    if (data && page > totalPages) {
      setPage(totalPages);
    }
  }, [data, page, totalPages]);

  const followUpMutation = useMutation({
    mutationFn: (payload: {
      userId: string;
      status: AudienceFollowUpStatus;
      userLabel: string;
    }) => {
      if (!sourceId || !effectiveTargetId) {
        return Promise.reject(new Error('请先选择来源活动与目标活动'));
      }
      return hackathonAudienceApi.updateFollowUp({
        sourceId,
        targetId: effectiveTargetId,
        userId: payload.userId,
        status: payload.status,
      });
    },
    onMutate: (variables) => {
      setPendingUserId(variables.userId);
      setFollowUpError(null);
    },
    onSuccess: (res, variables) => {
      queryClient.invalidateQueries({ queryKey: ['admin-hackathon-audience'] });
      const resolvedStatus = res?.status ?? variables.status;
      showToast(
        `已更新「${variables.userLabel}」跟进状态为「${FOLLOW_UP_LABELS[resolvedStatus]}」`,
        'success',
      );
    },
    onError: (err, variables) => {
      const reason = extractErrorMessage(err, '更新跟进状态失败，请稍后重试');
      setFollowUpError(`更新「${variables.userLabel}」跟进状态失败：${reason}`);
      showToast(reason, 'error');
    },
    onSettled: () => {
      setPendingUserId(null);
    },
  });

  function handleSourceChange(nextSourceId: string) {
    setSourceId(nextSourceId);
    const nextSource = events.find((item) => item.id === nextSourceId);
    const currentTarget = events.find((item) => item.id === targetId);
    const targetStillValid =
      Boolean(nextSourceId) &&
      Boolean(nextSource) &&
      Boolean(currentTarget) &&
      parseTime(currentTarget!.startDate) > parseTime(nextSource!.startDate);

    if (!targetStillValid) {
      setTargetId('');
      setFollowUp('all');
      if (segment === 'converted' || segment === 'prospects') {
        setSegment('all');
      }
    }
    setPage(1);
    setFollowUpError(null);
  }

  function handleTargetChange(nextTargetId: string) {
    setTargetId(nextTargetId);
    if (!nextTargetId) {
      setFollowUp('all');
      if (segment === 'converted' || segment === 'prospects') {
        setSegment('all');
      }
    }
    setPage(1);
    setFollowUpError(null);
  }

  function handleSegmentChange(nextSegment: AudienceSegment) {
    setSegment(nextSegment);
    setPage(1);
  }

  function handleChannelChange(nextChannel: AudienceChannel) {
    setChannel(nextChannel);
    setPage(1);
  }

  function handleFollowUpFilterChange(nextFollowUp: AudienceFollowUpFilter) {
    setFollowUp(nextFollowUp);
    setPage(1);
  }

  function handleSearchSubmit(nextSearch: string) {
    setSearch(nextSearch.trim());
    setPage(1);
  }

  function handleResetFilters() {
    setSegment('all');
    setChannel('all');
    setFollowUp('all');
    setSearchInput('');
    setSearch('');
    setPage(1);
  }

  const hasActiveFilters =
    effectiveSegment !== 'all' ||
    channel !== 'all' ||
    effectiveFollowUp !== 'all' ||
    Boolean(search);

  const items = data?.items ?? [];
  const summary = data?.summary;
  const sourceNotInEvents = Boolean(sourceId) && Boolean(data) && !sourceEvent;

  return (
    <AdminPanel
      title="报名库"
      subtitle="按跨届总库或来源活动分析转化与回流，选择更晚开赛的目标活动后可记录人工跟进。"
      action={
        isFetching && !isLoading ? (
          <span role="status" className="text-xs font-medium text-neutral-500">
            更新中…
          </span>
        ) : undefined
      }
    >
      <div className="space-y-5">
        {/* ─── 来源 / 目标 / 渠道 / 跟进筛选 ─── */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          <div>
            <label
              htmlFor={sourceSelectId}
              className="block text-xs font-medium text-neutral-700 mb-1.5"
            >
              来源活动
            </label>
            <select
              id={sourceSelectId}
              value={sourceId}
              onChange={(event) => handleSourceChange(event.target.value)}
              disabled={isLoading && events.length === 0}
              className={ADMIN_INPUT_CLASS}
            >
              <option value="">全部活动（跨届总库）</option>
              {sourceNotInEvents && (
                <option value={sourceId}>
                  {initialSourceTitle ? `${initialSourceTitle}（未纳入统计）` : `${sourceId}（未纳入统计）`}
                </option>
              )}
              {events.map((event) => (
                <option key={event.id} value={event.id}>
                  {formatEventOptionLabel(event)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={targetSelectId}
              className="block text-xs font-medium text-neutral-700 mb-1.5"
            >
              目标活动
            </label>
            <select
              id={targetSelectId}
              value={effectiveTargetId}
              onChange={(event) => handleTargetChange(event.target.value)}
              disabled={!sourceId || targetEvents.length === 0}
              className={ADMIN_INPUT_CLASS}
            >
              <option value="">
                {!sourceId
                  ? '请先选择来源活动'
                  : targetEvents.length === 0
                    ? '暂无更晚开赛的目标活动'
                    : '不指定目标活动'}
              </option>
              {targetEvents.map((event) => (
                <option key={event.id} value={event.id}>
                  {formatEventOptionLabel(event)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={channelSelectId}
              className="block text-xs font-medium text-neutral-700 mb-1.5"
            >
              报名渠道
            </label>
            <select
              id={channelSelectId}
              value={channel}
              onChange={(event) => handleChannelChange(event.target.value as AudienceChannel)}
              className={ADMIN_INPUT_CLASS}
            >
              {CHANNEL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={followUpSelectId}
              className="block text-xs font-medium text-neutral-700 mb-1.5"
            >
              跟进状态
            </label>
            <select
              id={followUpSelectId}
              value={effectiveFollowUp}
              onChange={(event) =>
                handleFollowUpFilterChange(event.target.value as AudienceFollowUpFilter)
              }
              disabled={!effectiveTargetId}
              className={ADMIN_INPUT_CLASS}
            >
              {FOLLOW_UP_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* ─── 搜索与一键分群 ─── */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <form
              className="flex flex-1 gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                handleSearchSubmit(searchInput);
              }}
            >
              <input
                aria-label="搜索姓名或邮箱"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="搜索姓名或邮箱"
                className={ADMIN_INPUT_CLASS}
              />
              <button type="submit" className={ADMIN_OUTLINE_BUTTON_CLASS}>
                <Search className="w-4 h-4" />
                搜索
              </button>
            </form>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className={ADMIN_OUTLINE_BUTTON_CLASS}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                重置筛选
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="人群分群筛选"
            className="flex flex-wrap items-center gap-2"
          >
            {SEGMENT_OPTIONS.map((option) => {
              const disabled = Boolean(option.requiresTarget && !effectiveTargetId);
              const active = effectiveSegment === option.value;
              const count = summary && option.getCount ? option.getCount(summary) : undefined;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  title={disabled ? '选择目标活动后可按该分群筛选' : undefined}
                  onClick={() => handleSegmentChange(option.value)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? 'border-brand-700 bg-brand-700 text-ink-fg dark:text-neutral-950'
                      : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50'
                  }`}
                >
                  <span>{option.label}</span>
                  {typeof count === 'number' && !disabled && (
                    <span
                      className={`tabular-nums text-[11px] ${
                        active ? 'opacity-90' : 'text-neutral-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* ─── 汇总与转化率 ─── */}
        {summary && (
          <AudienceSummaryCards
            summary={summary}
            isSingleSource={Boolean(sourceId)}
            targetEventTitle={selectedTargetEvent?.title}
            activeSegment={effectiveSegment}
            onSelectSegment={handleSegmentChange}
          />
        )}

        {/* ─── 跟进更新失败提示 ─── */}
        {followUpError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-xl border border-danger-500/30 bg-danger-100 px-4 py-3 text-xs font-medium text-danger-700"
          >
            <span>{followUpError}</span>
            <button
              type="button"
              aria-label="关闭错误提示"
              onClick={() => setFollowUpError(null)}
              className="shrink-0 rounded-md p-0.5 hover:bg-danger-500/10"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ─── 名单表格 / 加载 / 失败 / 空态 ─── */}
        {isError ? (
          <QueryErrorState
            error={error}
            onRetry={refetch}
            className="border-0 py-10"
          />
        ) : isLoading ? (
          <div
            role="status"
            className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 py-12 text-center text-sm text-neutral-500"
          >
            正在加载报名库数据…
          </div>
        ) : items.length > 0 ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
              <span className="tabular-nums">
                筛选结果 <strong className="text-neutral-900">{total}</strong> 人
              </span>
              {effectiveTargetId && (
                <span className="text-neutral-500">
                  仅来源有效且目标无报名记录（含已取消）的参赛者可记录人工跟进
                </span>
              )}
            </div>

            <div className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-neutral-0">
              <table
                aria-label="黑客松报名库名单"
                className={`w-full border-collapse text-left ${
                  effectiveTargetId ? 'min-w-[760px]' : 'min-w-[640px]'
                }`}
              >
                <thead>
                  <tr className="border-b border-neutral-200/80 bg-neutral-50 text-xs font-semibold text-neutral-500">
                    <th scope="col" className="px-4 py-3 w-[26%]">
                      参赛者
                    </th>
                    <th scope="col" className="px-4 py-3 w-[28%]">
                      参与记录
                    </th>
                    <th scope="col" className="px-4 py-3">
                      状态与标签
                    </th>
                    {effectiveTargetId && (
                      <th scope="col" className="px-4 py-3 w-[200px]">
                        人工跟进
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 text-sm">
                  {items.map((item) => {
                    const userLabel = item.name || item.email || item.userId;
                    const isRowSaving =
                      followUpMutation.isPending && pendingUserId === item.userId;
                    const selectDisabled = !item.canFollowUp || isRowSaving;

                    return (
                      <tr
                        key={item.userId}
                        className="hover:bg-neutral-50/70 transition-colors align-top"
                      >
                        <td className="px-4 py-3.5 max-w-[220px]">
                          <div className="font-semibold text-neutral-900 truncate" title={item.name}>
                            {item.name || '未命名用户'}
                          </div>
                          <div
                            className="mt-0.5 text-xs text-neutral-500 truncate"
                            title={item.email}
                          >
                            {item.email || item.userId}
                          </div>
                        </td>

                        <td className="px-4 py-3.5 max-w-[240px]">
                          <div
                            className="text-xs font-medium text-neutral-800 truncate"
                            title={item.eventTitle}
                          >
                            {item.eventTitle || '—'}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 tabular-nums">
                            <span>历届有效 {item.eventCount} 场</span>
                            <span>·</span>
                            <span>{formatDateTime(item.registeredAt)}</span>
                          </div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                item.active
                                  ? 'bg-brand-50 text-brand-900'
                                  : 'bg-neutral-100 text-neutral-500'
                              }`}
                            >
                              {item.active ? '有效报名' : '已取消'}
                            </span>
                            {item.checkedIn && (
                              <span className="inline-flex items-center rounded-full bg-info-100 px-2 py-0.5 text-[11px] font-semibold text-info-700">
                                已签到
                              </span>
                            )}
                            {item.submitted && (
                              <span className="inline-flex items-center rounded-full bg-success-100 px-2 py-0.5 text-[11px] font-semibold text-success-700">
                                已交作品
                              </span>
                            )}
                            {item.winner && (
                              <span className="inline-flex items-center rounded-full bg-cert-100 px-2 py-0.5 text-[11px] font-semibold text-cert-700">
                                获奖
                              </span>
                            )}
                            {item.returning && (
                              <span className="inline-flex items-center rounded-full bg-xp-100 px-2 py-0.5 text-[11px] font-semibold text-xp-700">
                                老参赛者
                              </span>
                            )}
                            {item.invited ? (
                              <span className="inline-flex items-center rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-semibold text-brand-900">
                                受邀
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                                直接
                              </span>
                            )}
                            {item.rejoined && (
                              <span className="inline-flex items-center rounded-full bg-warning-100 px-2 py-0.5 text-[11px] font-semibold text-warning-700">
                                重报
                              </span>
                            )}
                            {effectiveTargetId && item.converted && (
                              <span className="inline-flex items-center rounded-full bg-success-100 px-2 py-0.5 text-[11px] font-semibold text-success-700">
                                已回流
                              </span>
                            )}
                          </div>
                        </td>

                        {effectiveTargetId && (
                          <td className="px-4 py-3.5">
                            <div className="space-y-1">
                              <select
                                aria-label={`跟进状态 · ${userLabel}`}
                                value={item.followUp}
                                disabled={selectDisabled}
                                title={
                                  !item.canFollowUp
                                    ? getDisabledFollowUpReason(item)
                                    : undefined
                                }
                                onChange={(event) =>
                                  followUpMutation.mutate({
                                    userId: item.userId,
                                    status: event.target.value as AudienceFollowUpStatus,
                                    userLabel,
                                  })
                                }
                                className="w-full rounded-lg border border-neutral-200 bg-neutral-50/70 px-2.5 py-1.5 text-xs font-medium text-neutral-900 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {FOLLOW_UP_STATUS_OPTIONS.map((option) => (
                                  <option key={option.value} value={option.value}>
                                    {option.label}
                                  </option>
                                ))}
                              </select>
                              {isRowSaving ? (
                                <div className="text-[11px] text-brand-700">保存中…</div>
                              ) : !item.canFollowUp ? (
                                <div className="text-[11px] text-neutral-500">
                                  {getDisabledFollowUpReason(item)}
                                </div>
                              ) : null}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                <span className="tabular-nums">
                  第 {page} / {totalPages} 页 · 共 {total} 人
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="上一页"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                    className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    上一页
                  </button>
                  <button
                    type="button"
                    aria-label="下一页"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                    className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40 disabled:cursor-not-allowed`}
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/50 py-12 px-4 text-center space-y-3">
            <p className="text-sm text-neutral-500">
              {events.length === 0
                ? '暂无纳入统计的黑客松（仅统计已发布、未取消、站内报名的活动）'
                : hasActiveFilters
                  ? '当前筛选条件下暂无符合条件的参赛者'
                  : '当前范围内暂无报名记录'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className={ADMIN_OUTLINE_BUTTON_CLASS}
              >
                重置筛选
              </button>
            )}
          </div>
        )}
      </div>
    </AdminPanel>
  );
}
