import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Announcement } from '@secondplanet/shared-types';
import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { useToast } from '../../../components/auth/Toast';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { AdminField, ADMIN_ACTION_BUTTON_CLASS } from '../components/AdminForm';

const empty = { id: '', title: '', content: '', isPinned: false };

export function AnnouncementsPanel({
  active,
  hackathonId,
  onBusyChange,
}: {
  active: boolean;
  hackathonId: string;
  onBusyChange: (busy: boolean) => void;
}) {
  const client = useQueryClient();
  const { showToast } = useToast();
  const [draft, setDraft] = useState(empty);
  const [uploading, setUploading] = useState(false);
  const nextBusy = useCallback(
    (busy: boolean) => {
      setUploading(busy);
      onBusyChange(busy);
    },
    [onBusyChange],
  );
  const queryKey = ['admin-hackathon-announcements', hackathonId];
  const news = useQuery({
    enabled: active,
    queryKey,
    queryFn: () => hackathonsApi.getAnnouncements(hackathonId),
  });
  const save = useMutation({
    mutationFn: () => {
      const { id, title, content, isPinned } = draft;
      const payload = { title: title.trim(), content, isPinned };
      return id
        ? hackathonsApi.updateAnnouncement(hackathonId, id, payload)
        : hackathonsApi.createAnnouncement(hackathonId, payload);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey });
      void client.invalidateQueries({ queryKey: ['hackathon-announcements', hackathonId] });
      setDraft(empty);
      showToast(draft.id ? '公告已更新' : '公告已发布', 'success');
    },
    onError: () => showToast('公告保存失败，请重试', 'error'),
  });
  const busy = uploading || save.isPending;
  function edit(item: Announcement) {
    setDraft({ id: item.id, title: item.title, content: item.content, isPinned: item.isPinned });
  }
  return (
    <div className="space-y-5">
      <AdminField
        label="公告标题"
        required
        disabled={save.isPending}
        value={draft.title}
        onChange={(title) => setDraft((prev) => ({ ...prev, title: title.slice(0, 200) }))}
      />
      <MarkdownEditor
        key={draft.id}
        required
        label="公告正文"
        value={draft.content}
        publicImages
        disabled={save.isPending}
        onBusyChange={nextBusy}
        onChange={(content) => setDraft((prev) => ({ ...prev, content }))}
      />
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex gap-2">
          <input
            type="checkbox"
            disabled={save.isPending}
            checked={draft.isPinned}
            onChange={(e) => setDraft({ ...draft, isPinned: e.target.checked })}
          />
          置顶公告
        </label>
        <button
          type="button"
          className={ADMIN_ACTION_BUTTON_CLASS}
          onClick={() => save.mutate()}
          disabled={busy || !draft.title.trim() || !draft.content.trim()}
        >
          {draft.id ? '保存公告' : '发布公告'}
        </button>
        {draft !== empty && (
          <button type="button" disabled={busy} onClick={() => setDraft(empty)}>
            {draft.id ? '取消编辑' : '清空草稿'}
          </button>
        )}
      </div>
      {news.isError && (
        <button type="button" onClick={() => void news.refetch()}>
          公告获取失败，点击重试
        </button>
      )}
      {news.data?.map((item) => (
        <div
          key={item.id}
          className="flex items-center justify-between gap-4 border-t border-neutral-200 py-3 text-sm"
        >
          <strong className="break-words">
            {item.isPinned ? '置顶 · ' : ''}
            {item.title}
          </strong>
          <button
            className="shrink-0 text-brand-700 disabled:opacity-50"
            disabled={busy || draft !== empty}
            type="button"
            onClick={() => edit(item)}
          >
            编辑公告
          </button>
        </div>
      ))}
    </div>
  );
}
