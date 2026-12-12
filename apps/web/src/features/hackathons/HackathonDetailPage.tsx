import { BrandContext } from '../../lib/brand';
import { useRegistrationClock } from './useRegistrationClock';
import { formatRegistrationDeadline, isHackathonRegistrationOpen } from './registrationAvailability';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowUpRight, CalendarDays, MapPin, Users, Share2, UserPlus, X } from 'lucide-react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { AnnouncementList } from './AnnouncementList';
import { HackathonInviteDrawer } from './HackathonInviteDrawer';
import {
  posterImage,
  isRealCoverImage,
  resolveHackathonArtwork,
  resolveHackathonPortraitArtwork,
} from '../home/WorkspaceCovers';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { useI18n } from '../../lib/cms';
import { MarkdownContent } from '../../components/MarkdownContent';
import { markdownSummary } from '../../lib/markdownSummary';
import { Seo } from '../../components/Seo';
import { QueryErrorState } from '../../components/QueryErrorState';
import { useAuthStore } from '../../stores/authStore';
import { useToast } from '../../components/auth/Toast';
import { RegistrationFlow } from './RegistrationFlow';
import { formatHackathonLocation } from './HackathonPosterTicket';
import { SubmissionSection } from './SubmissionSection';
import { HackathonChannelBadge } from './HackathonChannelBadge';
import { isActiveRegistration, participantApi } from './participantApi';

function parsePrizeDescriptions(raw?: string | null): { title?: string; body: string }[] {
  const lines = (raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*\d.、\s]+(?=\S)/, '').trim())
    .filter(Boolean);
  return lines.map((line) => {
    const m = line.match(/^(.+?)[：:]\s*(.+)$/);
    return m ? { title: m[1].trim(), body: m[2].trim() } : { body: line };
  });
}

function splitLines(raw?: string | null): string[] {
  return (raw ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-•*]|\d+[.、)])\s*/, '').trim())
    .filter(Boolean);
}

export function HackathonDetailPage() {
  const brand = useContext(BrandContext);
  useRegistrationClock();
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [posterFallback, setPosterFallback] = useState(false);
  const [posterZoomOpen, setPosterZoomOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const copyShareLink = async () => {
    const url = `${window.location.origin}/hackathons/${hackathon.id}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      document.body.appendChild(textarea);
      textarea.select();
      try {
        if (!document.execCommand('copy')) throw new Error();
      } catch {
        showToast('复制失败，请检查剪贴板权限', 'error');
        return;
      } finally {
        textarea.remove();
      }
    }
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2000);
    showToast('赛事链接已复制', 'success');
  };
  const [zoomVariant, setZoomVariant] = useState<'portrait' | 'landscape'>('portrait');
  const [searchParams] = useSearchParams();
  const inviteToken = searchParams.get('invite')?.trim() || '';

  const {
    data: hackathon,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<HackathonWithDetails>({
    queryKey: ['hackathon', id],
    queryFn: () => hackathonsApi.getById(id!),
    enabled: !!id,
    retry: 0,
  });

  const { data: announcements } = useQuery({
    queryKey: ['hackathon-announcements', id],
    queryFn: () => hackathonsApi.getAnnouncements(id!),
    enabled: !!id,
  });

  const { data: invitePreview } = useQuery({
    queryKey: ['hackathon-invite-preview', inviteToken],
    queryFn: () =>
      typeof hackathonsApi.getInvitationByToken === 'function'
        ? hackathonsApi.getInvitationByToken(inviteToken)
        : Promise.resolve(null),
    enabled: !!inviteToken,
    retry: 0,
  });

  const user = useAuthStore((state) => state.user);
  const { data: registration } = useQuery({
    queryKey: ['hackathon-registration', id, user?.id],
    queryFn: () => participantApi.getMyRegistration(id!),
    enabled: !!user && !!id,
  });
  const registered = isActiveRegistration(registration);

  useEffect(() => {
    setPosterFallback(false);
    setBannerFailed(false);
    setPosterZoomOpen(false);
  }, [hackathon?.portraitBannerUrl, hackathon?.bannerUrl, id]);

  useEffect(() => {
    if (!posterZoomOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPosterZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [posterZoomOpen]);

  const { t } = useI18n();
  const prizeItems = useMemo(() => parsePrizeDescriptions(hackathon?.prizes), [hackathon?.prizes]);

  if (isError) {
    // 404 = 活动不存在或已下架（后端对已下架活动一律 404），不能显示成「请检查网络」。
    // 其余错误交给 QueryErrorState 按 status 分流（401/403/429/5xx/网络异常）。
    const status = (error as { response?: { status?: number } } | null | undefined)?.response?.status;
    if (status === 404) {
      return (
        <div className="text-center py-32">
          <p className="text-2xl font-bold tracking-tight">{t('hackathon.not_found', '黑客松不存在')}</p>
          <p className="mt-2 text-sm text-neutral-600">该赛事可能已下架，或链接已失效。</p>
          <Link
            to="/hackathons"
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-brand-900 hover:underline"
          >
            返回黑客松列表
          </Link>
        </div>
      );
    }
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <QueryErrorState error={error} onRetry={() => refetch()} title="无法加载黑客松详情" />
      </div>
    );
  }

  if (isLoading) {
    return <div className="text-center py-32 text-neutral-600">{t('common.loading', '加载中...')}</div>;
  }

  if (!hackathon) {
    return (
      <div className="text-center py-32">
        <p className="text-2xl font-bold tracking-tight">{t('hackathon.not_found', '黑客松不存在')}</p>
        <Link
          to="/hackathons"
          className="mt-4 inline-flex items-center gap-1.5 text-sm text-brand-900 hover:underline"
        >
          返回黑客松列表
        </Link>
      </div>
    );
  }

  const canInvite = Boolean(
    hackathon.allowInvitations &&
      hackathon.registrationMode !== 'external' &&
      hackathon.status !== 'cancelled',
  );
  const startDate = new Date(hackathon.startDate);
  const endDate = new Date(hackathon.endDate);
  const regUrl = hackathon.registrationUrl;
  const regLabel = (hackathon.registrationLabel || '').trim() || '前往外部页面报名';
  const deadline = new Date(hackathon.registerDeadline || hackathon.endDate);
  const registrationOpenNow = isHackathonRegistrationOpen(hackathon);
  const registrations = hackathon._count?.registrations ?? 0;
  const submissionItems = splitLines(hackathon.submissionRequirements);
  const rulesItems = splitLines(hackathon.rules);

  const customPortrait = isRealCoverImage(hackathon.portraitBannerUrl)
    ? posterImage(hackathon.portraitBannerUrl.trim())
    : null;
  const posterSrc =
    !posterFallback && customPortrait ? customPortrait : resolveHackathonPortraitArtwork(hackathon.title);
  const customBanner = isRealCoverImage(hackathon.bannerUrl) ? posterImage(hackathon.bannerUrl.trim()) : null;
  const landscapePosterSrc =
    customBanner && !bannerFailed ? customBanner : resolveHackathonArtwork(hackathon.title);

  const dateRange = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).formatRange(startDate, endDate);
  const hasNews = !!announcements?.length;
  const hasRules = rulesItems.length > 0 || submissionItems.length > 0 || prizeItems.length > 0;
  const sections = [
    ...(registered ? [{ id: 'participation', label: '我的参赛' }] : []),
    { id: 'overview', label: '赛事介绍' },
    ...(hasRules ? [{ id: 'rules', label: '规则与奖项' }] : []),
    ...(hasNews ? [{ id: 'announcements', label: '公告' }] : []),
  ];
  const active = sections.find(({ id }) => id === searchParams.get('tab'))?.id ?? sections[0].id;
  const registrationControl = (
    <RegistrationFlow
      key={hackathon.id + ':' + user?.id}
      hackathon={hackathon}
      open={registrationOpen}
      onOpenChange={setRegistrationOpen}
      inviteToken={inviteToken || undefined}
    />
  );
  const news = hasNews && (
    <section>
      <h2 className="text-base font-semibold text-neutral-900 mb-2.5">公告</h2>
      <AnnouncementList announcements={announcements} />
    </section>
  );

  return (
    <div className="og-detail text-neutral-900 min-h-screen">
      <Seo
        title={hackathon.title}
        description={
          hackathon.description ? markdownSummary(hackathon.description).slice(0, 200) : '黑客松详情'
        }
        path={`/hackathons/${hackathon.id}`}
        image={hackathon.bannerUrl || undefined}
        type="article"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'Event',
          name: hackathon.title,
          description: hackathon.description,
          startDate: startDate.toISOString(),
          endDate: endDate.toISOString(),
          eventStatus:
            hackathon.status === 'cancelled'
              ? 'https://schema.org/EventCancelled'
              : 'https://schema.org/EventScheduled',
          eventAttendanceMode:
            hackathon.eventFormat === 'offline'
              ? 'https://schema.org/OfflineEventAttendanceMode'
              : hackathon.eventFormat === 'hybrid'
                ? 'https://schema.org/MixedEventAttendanceMode'
                : hackathon.eventFormat === 'online' || !hackathon.location
                  ? 'https://schema.org/OnlineEventAttendanceMode'
                  : // eventFormat 未设置时按「填了地点 = 线下」推断，避免线下活动被标成纯线上
                    'https://schema.org/OfflineEventAttendanceMode',
          location: hackathon.location
            ? { '@type': 'Place', name: hackathon.location }
            : { '@type': 'VirtualLocation', url: hackathon.registrationUrl || undefined },
          organizer: { '@type': 'Organization', name: brand },
        }}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-16">
        <Link
          to="/hackathons"
          className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition-colors mb-4"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>全部黑客松</span>
        </Link>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start">
          <div className="max-md:contents md:col-span-4 md:col-start-1 md:row-start-1 min-w-0">
            <button
              type="button"
              onClick={() => {
                setZoomVariant('portrait');
                setPosterZoomOpen(true);
              }}
              aria-label={`查看大图海报：${hackathon.title}`}
              className={`group relative block md:w-full md:aspect-[3/4] md:max-h-[400px] rounded-2xl overflow-hidden bg-brand-50 border border-neutral-200/70 text-left focus:outline-none focus:ring-2 focus:ring-brand-500/40 shadow-sm ${registered ? 'max-md:h-20 w-full' : 'w-full aspect-[16/9] max-h-[185px]'}`}
            >
              <picture>
                <source media="(max-width: 767px)" srcSet={landscapePosterSrc} />
                <img
                  src={posterSrc}
                  alt={hackathon.title}
                  onError={(e) => {
                    if (
                      customBanner &&
                      !bannerFailed &&
                      e.currentTarget.currentSrc === new URL(customBanner, document.baseURI).href
                    ) {
                      setBannerFailed(true);
                      return;
                    }
                    if (!posterFallback && customPortrait) setPosterFallback(true);
                  }}
                  className={`w-full h-full md:object-cover transition-transform duration-300 group-hover:scale-[1.02] ${registered ? 'object-cover' : 'object-contain'}`}
                />
              </picture>
              <span
                className={`absolute right-2.5 bottom-2.5 rounded-full bg-neutral-950/75 text-ink-fg px-3 py-1 text-[11px] font-medium ${registered ? 'max-md:hidden' : ''}`}
              >
                查看横 / 竖海报
              </span>
            </button>
            <aside
              aria-label="赛事报名"
              className="order-2 md:mt-4 py-3 px-4 rounded-2xl bg-neutral-0 border border-neutral-200"
            >
              {registered || hackathon.registrationMode === 'internal' ? (
                registrationControl
              ) : regUrl && registrationOpenNow ? (
                <a
                  href={regUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full h-11 items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-6 font-semibold text-sm hover:bg-brand-900 transition-colors"
                >
                  <span>{regLabel}</span>
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              ) : (
                <p className="text-sm font-semibold text-neutral-700">
                  {!registrationOpenNow
                    ? hackathon.registerStartAt && new Date(hackathon.registerStartAt).getTime() > Date.now()
                      ? '报名尚未开始，请留意报名开始时间。'
                      : deadline && deadline.getTime() <= Date.now()
                        ? '报名已截止'
                        : '报名已关闭，请留意主办方公告。'
                    : '报名入口暂未开放，请留意公告。'}
                </p>
              )}

              {!registered && (
                <p className="mt-2 text-xs text-neutral-600 leading-relaxed tabular-nums">
                  {formatRegistrationDeadline(hackathon)}
                </p>
              )}
            </aside>
          </div>

          <div className="og-detail-panel max-md:contents md:col-span-8 md:col-start-5 md:row-start-1 md:space-y-6 min-w-0">
            <div className="order-1 min-w-0">
              {!registered && invitePreview && invitePreview.hackathon?.id === hackathon.id && (
                <div className="mb-4 rounded-2xl border border-brand-300/80 bg-brand-50/80 px-4 py-3 flex items-start gap-2.5">
                  <UserPlus className="w-4 h-4 text-brand-900 shrink-0 mt-0.5" />
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-neutral-900">
                      {invitePreview.inviter.name} 邀请你参加这场黑客松
                    </p>
                    {invitePreview.message && (
                      <p className="mt-0.5 text-xs text-neutral-600 leading-relaxed">
                        “{invitePreview.message}”
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="og-title break-words">{hackathon.title}</h1>
                {!registered && (registrationOpenNow || hackathon.channel === 'partner') && (
                  <HackathonChannelBadge channel={hackathon.channel} />
                )}
                <button
                  type="button"
                  onClick={() => (canInvite ? setInviteOpen(true) : void copyShareLink())}
                  title={canInvite ? '分享与邀请' : '复制赛事链接'}
                  className="ml-auto inline-flex items-center gap-1.5 py-2 text-sm font-medium text-neutral-600 hover:text-brand-700 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {linkCopied ? '链接已复制' : canInvite ? '分享 / 邀请' : '分享'}
                </button>
              </div>
              {hackathon.tagline?.trim() && (
                <p className="mt-3 text-sm sm:text-base text-neutral-700 leading-relaxed">
                  {hackathon.tagline.trim()}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-y-2 gap-x-4 text-xs sm:text-sm text-neutral-600">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays size={16} aria-hidden="true" />
                  {dateRange}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={16} aria-hidden="true" />
                  {formatHackathonLocation(hackathon)}
                </span>
                {registrations > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={16} aria-hidden="true" />
                    {registrations} 人已报名
                  </span>
                )}
              </div>
            </div>

            {sections.length > 1 && (
              <nav
                aria-label="赛事导航"
                className="order-3 flex flex-wrap gap-x-3 sm:gap-x-6 border-b border-neutral-200"
              >
                {sections.map(({ id, label }) => {
                  const params = new URLSearchParams(searchParams);
                  params.set('tab', id);
                  return (
                    <Link
                      key={id}
                      to={'?' + params.toString()}
                      preventScrollReset
                      aria-current={active === id ? 'page' : undefined}
                      className={`py-3 text-sm sm:text-base whitespace-nowrap font-semibold border-b-2 -mb-px hover:text-brand-700 ${active === id ? 'border-brand-700 text-brand-700' : 'border-transparent text-neutral-600'}`}
                    >
                      {label}
                      {id === 'announcements' && (
                        <span className="ml-1 text-xs">{announcements?.length}</span>
                      )}
                    </Link>
                  );
                })}
              </nav>
            )}

            <div className="order-4 min-w-0">
              {active === 'announcements' && news}
              {user && active === 'participation' && (
                <div id="participation">
                  <SubmissionSection
                    key={hackathon.id + ':' + user.id}
                    hackathonId={hackathon.id}
                    deadline={
                      new Date(
                        Math.min(
                          endDate.getTime(),
                          new Date(hackathon.submissionDeadline || hackathon.endDate).getTime(),
                        ),
                      )
                    }
                    submissionConfig={hackathon.submissionConfig}
                    activityStatus={hackathon.status}
                  />
                </div>
              )}

              {active === 'overview' && (
                <section>
                  <h2 className="sr-only">赛事介绍</h2>
                  <MarkdownContent>{hackathon.description}</MarkdownContent>
                </section>
              )}
              {active === 'rules' && (
                <div className="space-y-6">
                  {(rulesItems.length > 0 || submissionItems.length > 0) && (
                    <section>
                      <h2 className="text-base font-semibold text-neutral-900 mb-2">规则与交付</h2>
                      {rulesItems.length > 0 && (
                        <ol className="space-y-1.5 text-sm text-neutral-600 leading-relaxed list-decimal pl-5 marker:text-neutral-500">
                          {rulesItems.map((rule, i) => (
                            <li key={`${rule}-${i}`}>{rule}</li>
                          ))}
                        </ol>
                      )}
                      {submissionItems.length > 0 && (
                        <ul className="mt-2.5 space-y-1.5 text-sm text-neutral-600 leading-relaxed list-disc pl-5 marker:text-neutral-300">
                          {submissionItems.map((item, i) => (
                            <li key={`${item}-${i}`}>{item}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}

                  {prizeItems.length > 0 && (
                    <section>
                      <h2 className="text-base font-semibold text-neutral-900 mb-3">奖项说明</h2>
                      <div className="space-y-3">
                        {prizeItems.map((item, i) => (
                          <div key={`${item.body}-${i}`} className="border-l-2 border-neutral-200 pl-3">
                            {item.title && (
                              <div className="text-sm font-medium text-neutral-900">{item.title}</div>
                            )}
                            <p
                              className={
                                item.title
                                  ? 'mt-0.5 text-sm text-neutral-600 leading-relaxed'
                                  : 'text-sm text-neutral-600 leading-relaxed'
                              }
                            >
                              {item.body}
                            </p>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {canInvite && (
        <HackathonInviteDrawer hackathon={hackathon} open={inviteOpen} onClose={() => setInviteOpen(false)} />
      )}

      {posterZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${hackathon.title} 赛事海报`}
          onClick={() => setPosterZoomOpen(false)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-neutral-950/85 p-4 sm:p-8 backdrop-blur-sm gap-4"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="flex items-center gap-2 rounded-full bg-neutral-900/95 border border-neutral-800 p-1 shadow-lg"
          >
            <button
              type="button"
              onClick={() => setZoomVariant('portrait')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                zoomVariant === 'portrait' ? 'bg-brand-700 text-ink-fg' : 'text-ink-fg/75 hover:text-ink-fg'
              }`}
            >
              竖版海报 (3:4)
            </button>
            <button
              type="button"
              onClick={() => setZoomVariant('landscape')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                zoomVariant === 'landscape' ? 'bg-brand-700 text-ink-fg' : 'text-ink-fg/75 hover:text-ink-fg'
              }`}
            >
              横版海报 (16:10)
            </button>
          </div>
          <a
            href={zoomVariant === 'portrait' ? posterSrc : landscapePosterSrc}
            download={`${hackathon.title}-${zoomVariant}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(event) => event.stopPropagation()}
            className="rounded-full bg-neutral-0 px-4 py-2 text-sm font-semibold text-neutral-900"
          >
            保存海报 / 打开原图
          </a>
          <p className="text-xs text-neutral-0">
            若浏览器打开原图，请右键或长按保存，再发送给好友或发布朋友圈。
          </p>
          <button
            type="button"
            onClick={() => setPosterZoomOpen(false)}
            aria-label="关闭海报预览"
            className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-brand-700/90 text-ink-fg dark:text-neutral-950 hover:bg-brand-900 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={zoomVariant === 'portrait' ? posterSrc : landscapePosterSrc}
            alt={hackathon.title}
            onClick={(event) => event.stopPropagation()}
            className="max-h-[65vh] max-w-full sm:max-w-4xl w-auto rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
