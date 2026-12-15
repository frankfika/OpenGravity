import {
  DISCOVERY_KEY,
  discoveryList,
  type DiscoveryEntry,
  type HackathonListItem,
} from '@secondplanet/shared-types';
import { useQuery } from '@tanstack/react-query';
import { useSiteSettings } from '../../lib/cms';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { formatHackathonLocation } from '../hackathons/HackathonPosterTicket';
import { eventAction } from '../hackathons/registrationAvailability';

export const categories = {
  project: '开源项目',
  event: '近期活动',
  ranking: '作品榜单',
  mentor: '找导师',
  alliance: '开源联盟',
  company: '生态企业',
  fund: '基金支持',
} satisfies Record<DiscoveryEntry['kind'], string>;

// Existing CMS links may point back to a competition. Keep other published entries usable.
export function isHackathonLink(href: string) {
  const url = new URL(href, window.location.origin);
  return (
    (url.origin === window.location.origin || /^(www\.)?secondplanet\.cc$/i.test(url.hostname)) &&
    /^\/hackathons(?:\/|$)/i.test(url.pathname)
  );
}

export function useDiscovery() {
  const settings = useSiteSettings();
  const parsed = discoveryList.safeParse(settings.data?.[DISCOVERY_KEY] ?? []);
  const entries = parsed.success
    ? parsed.data.filter((item) => item.kind !== 'event' || !isHackathonLink(item.href))
    : [];
  return { settings, entries, invalid: !parsed.success };
}

export function usePublicHackathons(search = '') {
  const id = useAuthStore((s) => s.user?.id);
  return useQuery({
    queryKey: ['hackathons', 'public', id, search],
    queryFn: () => hackathonsApi.getAll(search ? { search } : {}),
    staleTime: 30_000,
  });
}

export function expired(entry: DiscoveryEntry, now: number) {
  const end = entry.expiresAt || (entry.kind === 'event' ? entry.startsAt : null);
  return !!end && Date.parse(end) <= now;
}

export function hackathonFeed(events: HackathonListItem[], now: number) {
  return events
    .filter(
      (h) =>
        ['active', 'upcoming'].includes(h.status) &&
        new Date(h.endDate).getTime() > now &&
        Number.isFinite(new Date(h.startDate).getTime()),
    )
    .map((h) => {
      const { label: action, open, href } = eventAction(h);
      return {
        title: h.title,
        time: new Date(h.startDate).getTime(),
        info: formatHackathonLocation(h),
        action,
        href,
        priority: h.isFeatured ? (h.featuredOrder ?? 0) : Infinity,
        open,
      };
    })
    .sort((a, b) => a.priority - b.priority || Number(b.open) - Number(a.open) || a.time - b.time);
}

export function eventFeed(entries: DiscoveryEntry[], now: number) {
  return entries
    .flatMap((entry) =>
      entry.kind === 'event' && entry.startsAt && !expired(entry, now)
        ? [
            {
              title: entry.title,
              time: Date.parse(entry.startsAt),
              info: entry.summary,
              action: '查看活动',
              href: entry.href,
            },
          ]
        : [],
    )
    .sort((a, b) => a.time - b.time);
}
