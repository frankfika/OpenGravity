import { ArrowUpRight } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useRegistrationClock } from '../hackathons/useRegistrationClock';
import { categories, eventFeed, expired, useDiscovery } from './discovery';
import { useAuthStore } from '../../stores/authStore';
import { Seo } from '../../components/Seo';
import { ActivityList } from './ActivityList';
import './HomePage.css';

export function DiscoveryPage() {
  const { kind = '' } = useParams();
  const [params] = useSearchParams();
  const topic = params.get('topic');
  const admin = useAuthStore(s => s.user?.role === 'admin');
  const now = useRegistrationClock();
  const { entries, settings, invalid } = useDiscovery();
  const title =
    topic || (Object.hasOwn(categories, kind) ? categories[kind as keyof typeof categories] : '社区');
  const events = eventFeed(entries, now);
  const list = entries.filter((e) => (topic ? e.topic === topic : e.kind === kind));
  return (
    <section className="mx-auto max-w-3xl px-5 py-10 min-h-[60vh]">
      <Seo title={title} description="发现开源项目、近期活动与合作机会" path={'/discover/' + kind} />
      <Link className="text-sm text-neutral-600" to="/">
        ← 返回发现
      </Link>
      <div className="mt-6 mb-7 flex flex-wrap items-center justify-between gap-3">
        <h1 className="og-title og-star break-words">{title}</h1>
        {admin && kind === 'event' && !topic && (
          <Link className="hidden md:inline-flex rounded-full bg-brand-700 px-4 py-2 text-sm text-white" to="/admin/events?new=1">＋ 发布活动</Link>
        )}
      </div>
      {kind === 'event' && !topic ? (
        settings.isLoading ? (
          <p role="status">正在加载活动…</p>
        ) : settings.isError || invalid ? (
          <button onClick={() => void settings.refetch()}>活动加载失败，点击重试</button>
        ) : events.length ? (
          <ActivityList feed={events} now={now} />
        ) : (
          <p className="text-neutral-600">近期暂无公开活动。</p>
        )
      ) : (
        <>
          {settings.isLoading ? (
            <p role="status">正在加载…</p>
          ) : settings.isError || invalid ? (
            <button onClick={() => void settings.refetch()}>内容暂不可用，重新加载</button>
          ) : (
            !list.length && <p className="mb-5 text-neutral-600">暂无公开内容，可以先看看近期活动。</p>
          )}
          {list.map((item, i) => {
            const closed = expired(item, now);
            const content = (
              <>
                <span className="text-xs text-neutral-600">
                  {categories[item.kind]} {item.topic}
                  {item.startsAt && ' · ' + new Date(item.startsAt).toLocaleString('zh-CN')}
                  {item.expiresAt && ' · 截止 ' + new Date(item.expiresAt).toLocaleString('zh-CN')}
                </span>
                <h2 className="my-2 flex items-center gap-2 text-lg font-semibold">
                  {item.title}
                  {closed ? <span className="text-sm">已截止</span> : <ArrowUpRight size={16} />}
                </h2>
                <p className="whitespace-pre-line text-sm text-neutral-600">{item.summary}</p>
              </>
            );
            return (
              <article key={i} className="border-t border-neutral-200 py-5 break-words">
                {closed ? (
                  content
                ) : (
                  <Link className="block hover:text-brand-700" to={item.href}>
                    {content}
                  </Link>
                )}
                {!topic && item.topic && (
                  <Link
                    className="mt-3 inline-block text-sm font-semibold text-brand-900"
                    to={'?topic=' + encodeURIComponent(item.topic)}
                  >
                    更多「{item.topic}」相关内容 →
                  </Link>
                )}
              </article>
            );
          })}
          <div className="flex gap-5 mt-6 text-sm font-semibold text-brand-900">
            {kind === 'mentor' && <Link to="/instructors">浏览讲师</Link>}
            <Link to="/discover/event">近期活动 →</Link>
            <Link to="/hackathons">浏览黑客松 →</Link>
          </div>
        </>
      )}
    </section>
  );
}
