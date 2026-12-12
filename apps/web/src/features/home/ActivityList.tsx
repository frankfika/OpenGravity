import type { DiscoveryEntry } from '@secondplanet/shared-types';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { eventFeed, usePublicEvents } from './discovery';
import { useRegistrationClock } from '../hackathons/useRegistrationClock';

const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function ActivityList({
  entries,
  expanded = false,
}: {
  entries: DiscoveryEntry[];
  expanded?: boolean;
}) {
  const now = useRegistrationClock();
  const events = usePublicEvents();
  const feed = eventFeed(events.data ?? [], entries, now);
  return (
    <>
      {events.isLoading && <p role="status">正在加载活动…</p>}
      {events.isError && (
        <button type="button" className="py-3" onClick={() => void events.refetch()}>
          黑客松加载失败，点击重试
        </button>
      )}
      {events.isSuccess && !feed.length && (
        <p className="text-sm text-neutral-600">
          近期暂无活动，
          <Link to="/hackathons" className="underline">
            回顾往期黑客松
          </Link>
        </p>
      )}
      {(expanded ? feed : feed.slice(0, 3)).map((row) => {
        const parts = Object.fromEntries(date.formatToParts(row.time).map((p) => [p.type, p.value]));
        return (
          <Link key={row.href} to={row.href} className="og-event">
            <time dateTime={new Date(row.time).toISOString()}>
              <small>{parts.month} 月</small>
              <b>{parts.day}</b>
            </time>
            <span>
              <strong>{row.title}</strong>
              <small>
                {row.info} · {row.time <= now ? '进行中' : parts.hour + ':' + parts.minute} · {row.action}
              </small>
            </span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        );
      })}
      {expanded && (
        <Link className="inline-block mt-6 font-semibold text-brand-900" to="/hackathons">
          全部黑客松 →
        </Link>
      )}
    </>
  );
}
