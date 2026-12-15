import { MarkdownContent } from '../../components/MarkdownContent';
import { Megaphone } from 'lucide-react';
import type { Announcement } from '@secondplanet/shared-types';

interface AnnouncementListProps {
  announcements?: Announcement[];
}

export function AnnouncementList({ announcements }: AnnouncementListProps) {
  if (!announcements?.length) {
    return (
      <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 text-center py-10">
        <Megaphone className="w-6 h-6 mx-auto mb-2.5 text-neutral-500" />
        <p className="text-sm text-neutral-500">暂无公告</p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 divide-y divide-neutral-100 overflow-hidden">
      {announcements.map((a) => (
        <article key={a.id} className="p-4">
          <div className="flex items-start justify-between gap-3">
            <h4 className="text-sm font-semibold text-neutral-900 leading-snug">{a.title}</h4>
            {a.isPinned && (
              <span className="inline-flex items-center rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-900 shrink-0">
                置顶
              </span>
            )}
          </div>
          <div className="mt-2"><MarkdownContent>{a.content}</MarkdownContent></div>
          <div className="mt-2 text-xs text-neutral-500 tabular-nums">
            {new Date(a.createdAt).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
          </div>
        </article>
      ))}
    </div>
  );
}
