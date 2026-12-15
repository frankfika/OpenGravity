import { registrationClosedLabel, formatRegistrationDeadline, eventAction } from './registrationAvailability';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { HackathonChannel, HackathonStatus } from '@secondplanet/shared-types';
import { cn } from '../../lib/cn';
import { HackathonChannelBadge } from './HackathonChannelBadge';
import {
  posterImage, isRealCoverImage,
  resolveHackathonArtwork,
  resolveHackathonPortraitArtwork,
} from '../home/WorkspaceCovers';

export interface HackathonPosterItem {
  id: string;
  title: string;
  tagline?: string | null;
  description?: string | null;
  bannerUrl?: string | null;
  portraitBannerUrl?: string | null;
  status: HackathonStatus;
  channel?: HackathonChannel;
  startDate: string | Date;
  endDate: string | Date;
  registrationMode?: string;
  registerStartAt?: string | Date | null;
  registerDeadline?: string | Date | null;
  location?: string | null;
  eventFormat?: 'online' | 'offline' | 'hybrid' | null;
  isFeatured?: boolean;
  featuredOrder?: number;
  prizes?: string | null;
  _count?: { registrations?: number };
  myRegistration?: { id?: string; status: string; reviewStatus?: string | null } | null;
}

export function formatHackathonLocation(hackathon: Pick<HackathonPosterItem, 'eventFormat' | 'location'>): string {
  const labels = { online: '线上', offline: '线下', hybrid: '线上 + 线下' };
  const format = hackathon.eventFormat ? labels[hackathon.eventFormat] : '';
  const location = hackathon.location?.trim();
  if (!format) return location || '线上';
  return location && location !== format ? `${format} · ${location}` : format;
}


/** 活动 id → 稳定的非负整数种子（同 id 永远同一张兜底图）。 */
function hashHackathonId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash % 1000;
}

export function HackathonPosterTicket({
  hackathon,
  seed,
  className,
}: {
  hackathon: HackathonPosterItem;
  seed?: number;
  className?: string;
}) {
  const [landscapeFallback, setLandscapeFallback] = useState(false);
  const [portraitFallback, setPortraitFallback] = useState(false);

  // 兜底封面按活动 id 取稳定的图：原先列表传「当前页内序号」，翻页/切页签/筛选后
  // 同一活动的封面会变。
  const artworkSeed = seed ?? hashHackathonId(hackathon.id);

  useEffect(() => {
    setLandscapeFallback(false);
    setPortraitFallback(false);
  }, [hackathon.bannerUrl, hackathon.portraitBannerUrl, hackathon.id]);

  const customBanner = isRealCoverImage(hackathon.bannerUrl) ? posterImage(hackathon.bannerUrl.trim()) : null;
  const customPortrait = isRealCoverImage(hackathon.portraitBannerUrl)
    ? posterImage(hackathon.portraitBannerUrl.trim())
    : null;
  const portraitSrc =
    !portraitFallback && customPortrait
      ? customPortrait
      : resolveHackathonPortraitArtwork(hackathon.title, artworkSeed);
  const landscapeSrc =
    !landscapeFallback && customBanner ? customBanner : customPortrait && !portraitFallback ? portraitSrc : resolveHackathonArtwork(hackathon.title, artworkSeed);

  const startDate = new Date(hackathon.startDate);
  const endDate = new Date(hackathon.endDate);
  // 日历角标原先用设备本地时区，正文用北京时间 —— 跨时区访问会出现「角标和正文差一天」。
  const shanghaiParts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: '2-digit',
  }).formatToParts(startDate);
  const calMonth = `${shanghaiParts.find((part) => part.type === 'month')?.value ?? ''}月`;
  const calDay = shanghaiParts.find((part) => part.type === 'day')?.value ?? '';
  const dateRange = `${startDate.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })} – ${endDate.toLocaleDateString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: 'numeric', day: 'numeric' })}`;

  const { joined: registered, open: isOpen, href: ctaHref, label } = eventAction(hackathon);
  const registrations = hackathon._count?.registrations ?? 0;
  const detailHref = `/hackathons/${hackathon.id}`;
  const metaParts = [
    `比赛时间：${dateRange}`,
    formatHackathonLocation(hackathon),
    registrations > 0 ? `${registrations} 人已报名` : null,
  ].filter(Boolean);

  return (
    <article
      className={cn(
        'og-tile group p-3 flex flex-col',
        className,
      )}
    >
      {/* 列表统一横版比例，移动端优先展示活动名称与报名动作。 */}
      <Link
        to={detailHref}
        aria-label={`查看赛事：${hackathon.title}`}
        className="block relative aspect-[16/9] rounded-2xl overflow-hidden bg-brand-50"
      >
          <img
            src={landscapeSrc}
            alt={hackathon.title}
            onError={() => {
              // 两个 fallback 拆开：横版 banner 挂掉不应该连带把竖版海报也降级。
              // 只有当前渲染的就是竖版图时，竖版才跟着降级。
              if (landscapeSrc === portraitSrc) {
                if (!portraitFallback && customPortrait) setPortraitFallback(true);
                if (!landscapeFallback && customBanner) setLandscapeFallback(true);
                return;
              }
              if (!landscapeFallback) setLandscapeFallback(true);
            }}
            className="w-full h-full object-cover"
          />

        <div className="absolute left-3 top-3 rounded-xl bg-neutral-0/95 backdrop-blur-sm px-2.5 py-1 text-center shadow-sm">
          <div className="text-[10px] font-bold text-brand-900 leading-none">{calMonth}</div>
          <div className="text-sm font-bold font-mono text-neutral-900 leading-tight mt-0.5">{calDay}</div>
        </div>

        <div className="absolute right-3 top-3">
          {registered ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg/90" aria-hidden="true" />
              已报名
            </span>
          ) : !isOpen && (hackathon.status === 'active' || hackathon.status === 'upcoming') ? (
            <span className="rounded-full bg-neutral-0 px-2.5 py-1 text-xs text-neutral-700">{registrationClosedLabel(hackathon)}</span>
          ) : hackathon.status === 'active' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg" aria-hidden="true" />
              报名中
            </span>
          ) : hackathon.status === 'upcoming' ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 text-brand-900 px-2.5 py-0.5 text-[11px] font-semibold shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-ink-fg" aria-hidden="true" />
              即将开赛
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-neutral-0/90 backdrop-blur-sm text-neutral-600 px-2.5 py-0.5 text-[11px] font-medium shadow-sm">
              {hackathon.status === 'judging' ? '评审中' : hackathon.status === 'cancelled' ? '已取消' : '已结束'}
            </span>
          )}
        </div>
      </Link>

      {/* 2. 标题 + 倒计时与元信息 + 3. 高亮入场票 CTA */}
      <div className="px-2 pt-4 pb-2 flex-1 flex flex-col justify-between gap-4">
        <div>
          <Link to={detailHref} className="block">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-neutral-900 group-hover:text-brand-900 transition-colors line-clamp-2">
              {hackathon.title}
            </h3>
          </Link>
          <div className="mt-1.5">
            {(isOpen || hackathon.channel === 'partner') && <HackathonChannelBadge channel={hackathon.channel} />}
          </div>
          {hackathon.tagline?.trim() && (
            <p className="mt-2 text-sm text-neutral-600 leading-relaxed line-clamp-2">
              <span>{hackathon.tagline.trim()}</span>
            </p>
          )}
          <p className="mt-3 text-xs text-neutral-600 leading-relaxed tabular-nums">{metaParts.join(' · ')}</p>
          {isOpen && !registered && <p className="mt-1 text-xs text-brand-900">{formatRegistrationDeadline(hackathon)}</p>}
        </div>

        {registered ? (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-11 items-center justify-center rounded-full bg-brand-50 text-brand-900 hover:bg-brand-100 text-sm font-semibold transition-colors motion-reduce:transition-none"
          >
            已报名 · 查看详情
          </Link>
        ) : isOpen ? (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-11 items-center justify-center rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 hover:bg-brand-900 text-sm font-semibold transition-colors motion-reduce:transition-none"
          >
            {label}
          </Link>
        ) : (
          <Link
            to={ctaHref}
            className="inline-flex w-full h-11 items-center justify-center rounded-full bg-neutral-100 text-neutral-700 hover:bg-neutral-200 text-sm font-semibold transition-colors motion-reduce:transition-none"
          >
            查看详情
          </Link>
        )}
      </div>
    </article>
  );
}
