import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { eventFeed, hackathonFeed, usePublicHackathons } from './discovery';
import { useRegistrationClock } from '../hackathons/useRegistrationClock';

const date = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function HackathonPreview() {
  const now = useRegistrationClock();
  const races = usePublicHackathons();
  if (races.isLoading) return <p role="status">正在加载黑客松…</p>;
  if (races.isError)
    return (
      <button type="button" className="py-3" onClick={() => void races.refetch()}>
        黑客松加载失败，点击重试
      </button>
    );
  const feed = hackathonFeed(races.data ?? [], now);
  return feed.length ? (
    <ActivityList feed={feed.slice(0, 3)} now={now} />
  ) : (
    <Link to="/hackathons" className="text-sm text-neutral-600 underline">
      回顾往期黑客松
    </Link>
  );
}

export function ActivityList({ feed, now }: { feed: ReturnType<typeof eventFeed>; now: number }) {
  return (
    <>
      {feed.map((row) => {
        const parts = Object.fromEntries(date.formatToParts(row.time).map((p) => [p.type, p.value]));
        return (
          <Link key={row.href + row.time + row.title} to={row.href} className="og-event">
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
    </>
  );
}
