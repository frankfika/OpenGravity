import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { PenLine } from 'lucide-react';
import { discoveryEntry, discoveryPath } from '@secondplanet/shared-types';
import api from '../../lib/api';
import { markdownSummary } from '../../lib/markdownSummary';
import { MarkdownContent } from '../../components/MarkdownContent';
import { Seo } from '../../components/Seo';
import { categories, expired } from './discovery';
import { useRegistrationClock } from '../hackathons/useRegistrationClock';
import type { CreatePageState } from '../topics/CreatePage';
import './HomePage.css';

export default function DiscoveryArticlePage() {
  const { articleId = '', kind = '' } = useParams();
  const now = useRegistrationClock();
  const article = useQuery({
    queryKey: ['discovery-article', articleId],
    retry: false,
    queryFn: async () =>
      discoveryEntry.parse((await api.get('/api/v1/discovery/' + encodeURIComponent(articleId))).data),
  });
  const row = article.data;
  const category = Object.hasOwn(categories, kind) ? categories[kind as keyof typeof categories] : '发现';
  const closed = row && expired(row, now);
  const date = (time: string) =>
    new Date(time).toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      dateStyle: 'long',
      timeStyle: 'short',
      hourCycle: 'h23',
    });
  const [first, ...rest] = (row?.body || '').split('\n');
  const body =
    rest.join('\n').trim() && !first.includes('![') && markdownSummary(first) === row?.title
      ? rest.join('\n').trimStart()
      : row?.body;
  return (
    <section className="mx-auto min-h-[60vh] max-w-3xl px-5 py-10">
      <Link className="text-sm text-neutral-600" to={category === '发现' ? '/' : '/discover/' + kind}>
        ← {category}
      </Link>
      {article.isPending ? (
        <p role="status" className="mt-8">
          正在加载正文…
        </p>
      ) : !row?.body || row.kind !== kind || row.articleId !== articleId ? (
        <div className="mt-8">
          <p>内容不存在或暂时无法读取。</p>
          <button onClick={() => void article.refetch()} className="mt-4 text-brand-700">
            重新加载
          </button>
        </div>
      ) : (
        <article className="mt-6 min-w-0 [overflow-wrap:anywhere]">
          <Seo title={row.title} description={row.summary} path={discoveryPath(kind, articleId)} />
          <h1 className="text-3xl font-bold leading-tight">{row.title}</h1>
          <header className="mb-7 mt-4 flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-6">
            <div className="space-y-1 text-sm text-neutral-600">
              {row.startsAt && (
                <p>
                  <time dateTime={row.startsAt}>{date(row.startsAt)}</time>（北京时间）
                </p>
              )}
              {row.expiresAt && <p>截止于 {date(row.expiresAt)}（北京时间）</p>}
              {row.topic && <p>{row.topic}</p>}
            </div>
            {closed ? (
              <span className="text-sm text-neutral-500">已截止</span>
            ) : (
              row.href && (
                <a
                  className="rounded-full bg-brand-700 px-5 py-2 text-sm font-semibold text-white"
                  href={row.href}
                >
                  {kind === 'event' ? '活动链接 ↗' : '查看相关链接 ↗'}
                </a>
              )
            )}
          </header>
          <div className="[&>div]:text-base [&>div]:leading-8 [&_img]:my-5">
            <MarkdownContent>{body || row.body}</MarkdownContent>
          </div>
          {/* 次要入口：去创作页写讲解，只带来源枚举 + 文章 ID + 标题，不抓取仓库 */}
          <footer className="mt-10 border-t border-neutral-200 pt-5">
            <Link
              to="/create"
              state={
                { createSource: { type: 'discovery', kind, id: articleId, title: row.title } } satisfies CreatePageState
              }
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-700 transition-colors hover:text-brand-900"
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              为这篇{category}创作讲解
            </Link>
          </footer>
        </article>
      )}
    </section>
  );
}
