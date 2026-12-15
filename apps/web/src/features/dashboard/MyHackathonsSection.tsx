/**
 * MyHackathonsSection —— 「我的黑客松」区块
 *
 * 数据来源:GET /api/v1/hackathons/registrations/mine(后端已排除已取消/软删,
 * 并按报名时间倒序), 本组件只负责渲染, 不发请求 —— 这样「我的学习」页和
 * 个人中心可以共用同一份 UI。
 *
 * 三态:加载中(Skeleton) / 加载失败(QueryErrorState + 重试) / 空态(去报名)。
 */
import { useRegistrationClock } from '../hackathons/useRegistrationClock';
import { participation } from './nextAction';
import type { ReactNode } from 'react';
import { ArrowRight, Calendar, MapPin, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { MyHackathonRegistration } from '@secondplanet/shared-types';
import { QueryErrorState } from '../../components/QueryErrorState';
import { Skeleton } from '../../components/ui/Skeleton';
import { HackathonChannelBadge } from '../hackathons/HackathonChannelBadge';
import { formatHackathonLocation } from '../hackathons/HackathonPosterTicket';
import { HackathonStatusBadge } from '../hackathons/HackathonStatusBadge';
import { posterImage, isRealCoverImage, resolveHackathonArtwork } from '../home/WorkspaceCovers';

export interface MyHackathonsSectionProps {
  registrations: MyHackathonRegistration[];
  isLoading?: boolean;
  isError?: boolean;
  error?: unknown;
  onRetry?: () => void;
  /** 详情链接, 默认进入活动详情 */
  buildHref?: (hackathonId: string) => string;
  /** 追加在列表上方的主体内容(个人中心的「我收到的邀请」用) */
  children?: ReactNode;
}

/** 报名表答案 -> 展示用的 label/value 列表 */
export function extractAnswerEntries(
  registration: MyHackathonRegistration,
): Array<{ label: string; value: string }> {
  const answers = registration.answers;
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return [];

  const rawSnapshot = registration.formSnapshot;
  const snapshotObj =
    rawSnapshot && !Array.isArray(rawSnapshot) && typeof rawSnapshot === 'object' ? rawSnapshot : null;
  const snapshotFields = Array.isArray(rawSnapshot)
    ? rawSnapshot
    : Array.isArray(snapshotObj?.fields)
      ? snapshotObj.fields
      : [];
  const baseFields = Array.isArray(registration.hackathon.registrationFields)
    ? registration.hackathon.registrationFields
    : [];
  const labelMap = new Map<string, string>();
  for (const field of [...baseFields, ...snapshotFields]) {
    if (field?.id && field?.label) labelMap.set(field.id, field.label);
  }

  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, raw] of Object.entries(answers)) {
    if (raw === null || raw === undefined || raw === '') continue;
    let formatted = '';
    if (Array.isArray(raw)) {
      formatted = raw
        .map((item) =>
          typeof item === 'object' && item !== null && 'name' in item
            ? String((item as { name: unknown }).name)
            : String(item),
        )
        .filter(Boolean)
        .join('、');
    } else if (typeof raw === 'object') {
      if ('name' in raw && (raw as { name?: unknown }).name) {
        formatted = String((raw as { name: unknown }).name);
      }
    } else {
      formatted = String(raw).trim();
    }
    if (!formatted) continue;
    rows.push({ label: labelMap.get(key) ?? key, value: formatted });
  }
  return rows;
}

/** 报名状态文案 */
export function getRegistrationStatusLabel(status?: string | null): string {
  if (status === 'checked_in') return '已签到';
  if (status === 'cancelled') return '已取消';
  return '已报名';
}

/** 2026-10-01 -> 10月1日(不依赖 locale, 保证服务端/客户端一致) */
export function formatShortDate(value: string | Date): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatShortDateRange(start: string | Date, end: string | Date): string {
  const s = formatShortDate(start);
  const e = formatShortDate(end);
  if (!s || !e) return '';
  return `${s} – ${e}`;
}

export function MyHackathonsSection({
  registrations,
  isLoading = false,
  isError = false,
  error,
  onRetry,
  buildHref = (hackathonId) => `/hackathons/${hackathonId}`,
  children,
}: MyHackathonsSectionProps) {
  const now = useRegistrationClock();
  const list = Array.isArray(registrations) ? registrations : [];

  return (
    <section className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden">
      <div className="flex flex-wrap gap-3 items-center justify-between border-b border-neutral-200/70 px-5 py-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-brand-700" aria-hidden="true" />
          <h2 className="text-base font-semibold tracking-tight text-neutral-900">我的黑客松</h2>
          {list.length > 0 && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-mono text-neutral-600">
              {list.length}
            </span>
          )}
        </div>
        <Link
          to="/hackathons"
          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 hover:text-neutral-900"
        >
          全部黑客松 <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {children}
        {isLoading ? (
          <div className="space-y-4" aria-hidden="true">
            <Skeleton className="h-28 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
        ) : isError ? (
          <QueryErrorState
            error={error}
            onRetry={onRetry}
            title="黑客松报名记录加载失败"
            description="暂时无法获取黑客松记录，请稍后重试。"
            className="border-0 py-8 bg-transparent"
          />
        ) : list.length === 0 ? (
          <div className="py-8 text-center">
            <p className="mb-3 text-sm text-neutral-600">还没有报名黑客松</p>
            <Link
              to="/hackathons"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-700 px-4 text-xs font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors"
            >
              去看看 →
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {list.map((registration) => (
              <MyHackathonCard
                key={registration.id}
                now={now}
                registration={registration}
                href={buildHref(registration.hackathonId)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function MyHackathonCard({
  registration,
  href,
  now,
}: {
  now: number;
  registration: MyHackathonRegistration;
  href: string;
}) {
  const { hackathon } = registration;
  const posterSrc = isRealCoverImage(hackathon.bannerUrl)
    ? posterImage(hackathon.bannerUrl.trim())
    : resolveHackathonArtwork(hackathon.title);
  const action = participation(registration, now);
  const answers = extractAnswerEntries(registration);
  const registeredAt = registration.registeredAt ? formatShortDate(registration.registeredAt) : '';

  return (
    <article className="border-b border-neutral-200 pb-5 last:border-b-0 last:pb-0">
      <Link
        to={href}
        className="group block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
      >
        <div className="flex flex-col sm:flex-row items-start gap-3.5 sm:gap-4">
          <div className="hidden sm:block sm:w-32 sm:h-20 shrink-0 rounded-xl overflow-hidden bg-neutral-100">
            <img src={posterSrc} alt="" aria-hidden="true" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <HackathonChannelBadge channel={hackathon.channel} />
              <HackathonStatusBadge status={hackathon.status} />
            </div>
            <h3 className="mt-1.5 text-base font-bold tracking-tight text-neutral-900 transition-colors motion-reduce:transition-none group-hover:text-brand-700 line-clamp-2">
              {hackathon.title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-500">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="text-neutral-400">活动时间</span>
                <span className="tabular-nums text-neutral-700">
                  {formatShortDateRange(hackathon.startDate, hackathon.endDate)}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                {formatHackathonLocation(hackathon)}
              </span>
              <span>报名状态：{getRegistrationStatusLabel(registration.status)}</span>
              {registeredAt && <span>报名于 {registeredAt}</span>}
            </div>
          </div>
          {!registration.submissionState && (
            <span className="shrink-0 text-xs font-semibold text-brand-700">查看活动与报名 →</span>
          )}
        </div>
      </Link>
      {registration.submissionState && (
        <Link
          to={action.href}
          className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-900"
        >
          {action.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
      {answers.length > 0 && (
        <details className="group/answers">
          <summary className="cursor-pointer py-2 text-xs text-neutral-600 hover:text-neutral-900 focus-visible:outline-brand-500">
            查看完整报名信息（{answers.length} 项）
          </summary>
          <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
            {answers.map((row, idx) => (
              <div key={`${row.label}-${idx}`} className="min-w-0">
                <dt className="text-xs text-neutral-600">{row.label}</dt>
                <dd className="text-neutral-800 break-words whitespace-pre-wrap">{row.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </article>
  );
}
