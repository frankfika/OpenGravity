import { MarkdownEditor } from '../../components/MarkdownEditor';
import { articleFields } from '../../lib/documentImport';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  DISCOVERY_KEY,
  DISCOVERY_MAX_BYTES,
  discoveryList,
  discoveryPath,
  type DiscoveryEntry,
} from '@secondplanet/shared-types';
import api from '../../lib/api';
import { useApiMutation } from '../../hooks/useApiMutation';
import { Button } from '../../components/ui/Button';
import { categories, isHackathonLink } from '../home/discovery';

const path = '/api/v1/admin/cms/site-settings';
const field = 'mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm bg-neutral-0';

function localTime(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(+date - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function useAdminSiteSettings() {
  return useQuery({
    retry: 0,
    queryKey: ['cms-admin', 'site-settings-list'],
    queryFn: async () => {
      type Row = { key: string; value: unknown };
      const { data } = await api.get<Row[] | { data: Row[] }>(path);
      return Array.isArray(data) ? data : (data?.data ?? []);
    },
  });
}

const blankEvent: DiscoveryEntry = { kind: 'event', title: '', summary: '', href: '' };

export function EventAdminPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <a className="text-sm text-brand-700" href="/discover/event">
        ← 近期活动
      </a>
      <h1 className="my-5 text-2xl font-semibold">活动管理</h1>
      <DiscoverySettings eventsOnly />
    </div>
  );
}

export function DiscoverySettings({ eventsOnly = false }: { eventsOnly?: boolean }) {
  const [creating, setCreating] = useState(
    eventsOnly && new URLSearchParams(location.search).get('new') === '1',
  );
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState<number | null>(null);
  const [published, setPublished] = useState('');
  const settings = useAdminSiteSettings();
  const [draft, setDraft] = useState<DiscoveryEntry[]>();
  // 活动页单独确认移除，不能把删除混进下一次发布的整份列表。
  const [removal, setRemoval] = useState<{ index: number; title: string; source: unknown }>();
  const [error, setError] = useState('');
  const existing = settings.data?.find((row) => row.key === DISCOVERY_KEY);
  const listChanged = !!removal && removal.source !== existing?.value;
  const original = discoveryList.safeParse(existing ? existing.value : []);
  const save = useApiMutation({
    mutationFn: (valueJson: DiscoveryEntry[]) =>
      existing
        ? api.patch(path + '/' + DISCOVERY_KEY, { valueJson })
        : api.post(path, { key: DISCOVERY_KEY, valueJson }),
    successMessage: '已发布，首页与发现页同步更新',
    invalidateKeys: [['cms-admin', 'site-settings-list'], ['cms', 'site-settings'], ['discovery-article']],
    onSuccess: (_, items) => {
      const item = selected === null ? undefined : items[selected];
      setPublished(item?.articleId ? discoveryPath(item.kind, item.articleId) : '');
      setCreating(false);
      if (eventsOnly) history.replaceState(history.state, '', location.pathname);
      setOpened(null);
      setDraft(undefined);
      setRemoval(undefined);
      setError('');
    },
  });
  if (settings.isPending) return <p role="status">正在加载内容…</p>;
  if (settings.isError)
    return <button onClick={() => void settings.refetch()}>无法读取内容，点击重试</button>;
  if (!original.success) return <p role="alert">已有内容格式错误，请先在全局设置中检查 {DISCOVERY_KEY}。</p>;
  const rows = draft ?? (creating ? [...original.data, blankEvent] : original.data);
  const selected = opened ?? (creating ? rows.length - 1 : null);
  function add() {
    setRemoval(undefined);
    setPublished('');
    setDraft([...rows, eventsOnly ? blankEvent : { kind: 'project', title: '', summary: '', href: '' }]);
    setOpened(rows.length);
    setError('');
  }
  function update(i: number, changes: Partial<DiscoveryEntry>) {
    setPublished('');
    setDraft(rows.map((row, index) => (index === i ? { ...row, ...changes } : row)));
    setError('');
  }
  function publish() {
    if (busy || save.isPending || settings.isFetching || listChanged) return;
    if (removal) {
      save.mutate(rows.filter((_, index) => index !== removal.index));
      return;
    }
    const result = discoveryList.safeParse(
      rows.map((row) => {
        if (!row.body?.trim()) return { ...row, body: undefined, articleId: undefined };
        const fields = articleFields(row.body);
        return {
          ...row,
          title: row.title.trim() || fields.title,
          summary: row.summary.trim() || fields.summary,
        };
      }),
    );
    if (!result.success) {
      const issue = result.error.issues[0];
      const index = Number(issue.path[0]);
      if (Number.isInteger(index)) setOpened(index);
      setError(
        (Number.isInteger(index) && !eventsOnly ? '第 ' + (index + 1) + ' 条内容 · ' : '') + issue.message,
      );
      return;
    }
    const misplaced = result.data.findIndex((item) => item.kind === 'event' && isHackathonLink(item.href));
    if (misplaced !== -1) {
      setError('第 ' + (misplaced + 1) + ' 条是黑客松链接，请在「黑客松管理」发布。');
      return;
    }
    if (new TextEncoder().encode(JSON.stringify(result.data)).length > DISCOVERY_MAX_BYTES) {
      setError('所有发现内容合计超过 768 KB，请精简正文后重试');
      return;
    }
    save.mutate(result.data);
  }
  return (
    <fieldset disabled={save.isPending || busy || (save.isSuccess && settings.isFetching)} className="min-w-0 space-y-4">
      <legend className="font-semibold">{eventsOnly ? '分享会、工作坊与线下聚会' : '首页与发现'}</legend>
      <div className="flex flex-wrap items-center gap-4">
        {selected === null && (
          <Button variant="secondary" disabled={rows.length >= 60} onClick={add}>
            {eventsOnly ? '＋ 发布活动' : '添加内容'}
          </Button>
        )}
        {published && (
          <a href={published} className="text-brand-700">
            查看已发布内容 →
          </a>
        )}
        {!eventsOnly && (
          <p className="text-sm text-neutral-600">第一条有效项目作为本周精选。赛事请在「黑客松管理」发布。</p>
        )}
      </div>
      {rows.map((row, i) => {
        if (eventsOnly && row.kind !== 'event') return null;
        if (eventsOnly && selected !== null && selected !== i) return null;
        if (selected !== i)
          return (
            <button
              key={i}
              type="button"
              onClick={() => {
                setRemoval(undefined);
                setOpened(i);
              }}
              className="flex w-full items-center justify-between gap-4 rounded-xl bg-neutral-0 p-4 text-left"
            >
              <span>
                <span className="mr-3 text-sm text-neutral-500">
                  {row.startsAt ? localTime(row.startsAt).replace('T', ' ') : categories[row.kind]}
                </span>
                {row.title || '未命名'}
              </span>
              <span className="shrink-0 text-sm text-brand-700">编辑</span>
            </button>
          );
        return (
          <div key={i} className="grid gap-4 rounded-2xl bg-neutral-0 p-5 text-sm sm:grid-cols-2">
            {!eventsOnly && (
              <label>
                类型
                <select
                  className={field}
                  value={row.kind}
                  onChange={(e) =>
                    update(i, { kind: e.target.value as DiscoveryEntry['kind'], startsAt: undefined })
                  }
                >
                  {Object.entries(categories).map(([kind, label]) => (
                    <option key={kind} value={kind}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="sm:col-span-2">
              <MarkdownEditor
                label={row.kind === 'event' ? '活动正文' : '图文正文'}
                value={row.body || ''}
                publicImages
                imageScope="editor-image"
                onBusyChange={setBusy}
                placeholder="粘贴 Word 图文，或点击上方「导入 Word / 文稿」。标题和介绍会自动填写。"
                onChange={(body, imported) => {
                  const fields = imported ? articleFields(body) : undefined;
                  update(i, {
                    body,
                    articleId: row.articleId || crypto.randomUUID(),
                    title: row.title || fields?.title || '',
                    summary: row.summary || fields?.summary || '',
                  });
                }}
              />
            </div>
            <label>
              标题
              <input
                className={field}
                value={row.title}
                maxLength={80}
                onChange={(e) => update(i, { title: e.target.value })}
              />
            </label>
            {row.kind === 'event' && (
              <label>
                活动时间
                <input
                  type="datetime-local"
                  className={field}
                  value={localTime(row.startsAt)}
                  onChange={(e) =>
                    update(i, {
                      startsAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                    })
                  }
                />
              </label>
            )}
            <label className="sm:col-span-2">
              介绍
              <textarea
                className={field}
                maxLength={240}
                value={row.summary}
                onChange={(e) => update(i, { summary: e.target.value })}
              />
            </label>
            <label>
              {eventsOnly ? '活动或报名链接（选填）' : '公开链接'}
              <input
                className={field}
                placeholder="有正文时可留空，填写报名或相关链接"
                value={row.href}
                onChange={(e) => update(i, { href: e.target.value })}
              />
            </label>
            <details className="sm:col-span-2" open={!eventsOnly || !!row.expiresAt || !!row.topic}>
              <summary className="cursor-pointer text-neutral-600">关联主题与截止时间</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {' '}
                <label>
                  关联主题（选填）
                  <input
                    className={field}
                    maxLength={40}
                    value={row.topic ?? ''}
                    onChange={(e) => update(i, { topic: e.target.value })}
                  />
                </label>
                <label>
                  截止时间（选填）
                  <input
                    type="datetime-local"
                    className={field}
                    value={localTime(row.expiresAt)}
                    onChange={(e) =>
                      update(i, {
                        expiresAt: e.target.value ? new Date(e.target.value).toISOString() : undefined,
                      })
                    }
                  />
                </label>
              </div>
            </details>
            <div className="flex gap-5 sm:col-span-2">
              {!eventsOnly && i > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft([row, ...rows.filter((r) => r !== row)]);
                    setOpened(0);
                  }}
                >
                  置顶
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (eventsOnly) {
                    const event = original.data[i];
                    if (event) setRemoval({ index: i, title: event.title, source: existing?.value });
                    setDraft(undefined);
                    setError('');
                    setPublished('');
                  } else {
                    setDraft(rows.filter((_, index) => index !== i));
                  }
                  setOpened(null);
                  setCreating(false);
                }}
              >
                {i >= original.data.length ? '放弃新增' : '移除'}
              </button>
            </div>
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-danger-700">
          {error}
        </p>
      )}
      {(draft || removal || selected !== null) && (
        <div className="sticky bottom-0 flex flex-wrap gap-3 bg-neutral-0 p-3 rounded-xl">
          {removal && (
            <p role={listChanged ? 'alert' : 'status'} className="w-full break-words text-sm text-danger-700">
              {listChanged
                ? '列表已更新，请重新选择要移除的活动。'
                : `确认后，「${removal.title}」将从首页和发现页移除。编辑或新增活动会撤销本次移除。`}
            </p>
          )}
          <button
            type="button"
            onClick={() => {
              setDraft(undefined);
              setRemoval(undefined);
              if (eventsOnly) history.replaceState(history.state, '', location.pathname);
              setCreating(false);
              setOpened(null);
              setError('');
            }}
          >
            撤销修改
          </button>
          <Button
            variant={removal ? 'danger' : 'primary'}
            onClick={publish}
            isLoading={save.isPending}
            disabled={(!draft && !removal) || settings.isFetching || listChanged}
          >
            {removal ? '确认移除' : eventsOnly ? '确认发布' : '发布到前台'}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
