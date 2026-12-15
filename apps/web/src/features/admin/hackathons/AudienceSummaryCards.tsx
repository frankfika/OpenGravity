import type { AudienceSegment, AudienceSummary } from '../../../lib/hackathonAudienceApi';

export function formatAudienceRate(numerator: number, denominator: number): string {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return '—';
  }
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

interface AudienceSummaryCardsProps {
  summary: AudienceSummary;
  isSingleSource: boolean;
  targetEventTitle?: string;
  activeSegment: AudienceSegment;
  onSelectSegment: (segment: AudienceSegment) => void;
}

export function AudienceSummaryCards({
  summary,
  isSingleSource,
  targetEventTitle,
  activeSegment,
  onSelectSegment,
}: AudienceSummaryCardsProps) {
  const hasTarget = Boolean(targetEventTitle);
  const checkInRate = formatAudienceRate(summary.checkedIn, summary.active);
  const submitRate = formatAudienceRate(summary.submitted, summary.active);
  const returningRate = formatAudienceRate(summary.returning, summary.active);
  const conversionRate = formatAudienceRate(summary.converted, summary.active);

  return (
    <div className="space-y-3">
      <div
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
        aria-label="报名库汇总指标"
      >
        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-4">
          <div className="text-xs font-medium text-neutral-500">
            {isSingleSource ? '来源有效报名' : '跨届去重有效人数'}
          </div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
            {summary.active}
            <span className="ml-1 text-xs font-medium text-neutral-500">人</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-500 tabular-nums">
            <span>总计 {summary.total}</span>
            <span>已取消 {summary.cancelled}</span>
            <span>重报 {summary.rejoined}</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-4">
          <div className="text-xs font-medium text-neutral-500">签到率</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
            {checkInRate}
          </div>
          <div className="mt-2 text-xs text-neutral-500 tabular-nums">
            已签到 {summary.checkedIn} / 有效 {summary.active} 人
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-4">
          <div className="text-xs font-medium text-neutral-500">作品提交率</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
            {submitRate}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-500 tabular-nums">
            <span>已交作品 {summary.submitted} / {summary.active} 人</span>
            <span>获奖 {summary.winners} 人</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-4">
          <div className="text-xs font-medium text-neutral-500">老参赛者与受邀</div>
          <div className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
            {summary.returning}
            <span className="ml-1 text-xs font-medium text-neutral-500">人</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-neutral-500 tabular-nums">
            <span>占比 {returningRate}</span>
            <span>受邀 {summary.invited} 人</span>
          </div>
        </div>
      </div>

      {hasTarget && (
        <div
          className="rounded-xl border border-brand-300/70 bg-brand-50/60 p-4"
          aria-label="目标活动回流分析"
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 flex-1">
              <div>
                <div className="text-xs font-medium text-brand-900">回流率</div>
                <div className="mt-1 text-2xl font-bold tracking-tight text-brand-900 tabular-nums">
                  {conversionRate}
                </div>
                <div className="mt-0.5 text-xs text-neutral-600 tabular-nums">
                  已回流 {summary.converted} / 来源有效 {summary.active} 人
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-neutral-600">待邀约人数</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-2xl font-bold tracking-tight text-neutral-900 tabular-nums">
                    {summary.prospects}
                  </span>
                  <span className="text-xs text-neutral-500">人</span>
                  {summary.prospects > 0 && activeSegment !== 'prospects' && (
                    <button
                      type="button"
                      onClick={() => onSelectSegment('prospects')}
                      className="text-xs font-semibold text-brand-700 hover:text-brand-900 hover:underline underline-offset-2"
                    >
                      查看名单
                    </button>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-neutral-500">
                  来源有效、目标未报名且未拒绝
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-neutral-600">人工跟进进度</div>
                <div className="mt-1.5 flex flex-wrap gap-2 text-xs tabular-nums">
                  <span className="inline-flex items-center rounded-full bg-info-100 px-2.5 py-0.5 font-semibold text-info-700">
                    已联系 {summary.contacted}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-success-100 px-2.5 py-0.5 font-semibold text-success-700">
                    有意向 {summary.interested}
                  </span>
                  <span className="inline-flex items-center rounded-full bg-neutral-100 px-2.5 py-0.5 font-semibold text-neutral-600">
                    不再联系 {summary.declined}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-neutral-500">
                  目标：{targetEventTitle} · 仅人工记录，不发送消息
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-neutral-500">
        仅统计已发布、未取消、站内报名的活动，作品提交不含草稿；汇总人数按来源、目标与渠道计算，不受下方分群、跟进状态、搜索与分页影响。
      </p>
    </div>
  );
}
