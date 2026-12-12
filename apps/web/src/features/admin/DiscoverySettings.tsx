import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DISCOVERY_KEY, discoveryList, type DiscoveryEntry } from '@secondplanet/shared-types';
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

export function DiscoverySettings() {
  const settings = useAdminSiteSettings();
  const [draft, setDraft] = useState<DiscoveryEntry[]>();
  const [error, setError] = useState('');
  const existing = settings.data?.find((row) => row.key === DISCOVERY_KEY);
  const original = discoveryList.safeParse(existing ? existing.value : []);
  const save = useApiMutation({
    mutationFn: (valueJson: DiscoveryEntry[]) =>
      existing
        ? api.patch(path + '/' + DISCOVERY_KEY, { valueJson })
        : api.post(path, { key: DISCOVERY_KEY, valueJson }),
    successMessage: '已发布，首页与发现页同步更新',
    invalidateKeys: [
      ['cms-admin', 'site-settings-list'],
      ['cms', 'site-settings'],
    ],
    onSuccess: () => {
      setDraft(undefined);
      setError('');
    },
  });
  if (settings.isPending) return <p role="status">正在加载内容…</p>;
  if (settings.isError)
    return <button onClick={() => void settings.refetch()}>无法读取内容，点击重试</button>;
  if (!original.success) return <p role="alert">已有内容格式错误，请先在全局设置中检查 {DISCOVERY_KEY}。</p>;
  const rows = draft ?? original.data;
  function update(i: number, changes: Partial<DiscoveryEntry>) {
    setDraft(rows.map((row, index) => (index === i ? { ...row, ...changes } : row)));
    setError('');
  }
  function publish() {
    const result = discoveryList.safeParse(rows);
    if (!result.success) {
      const issue = result.error.issues[0];
      setError('第 ' + (Number(issue.path[0]) + 1) + ' 条内容 · ' + issue.message);
      return;
    }
    const misplaced = result.data.findIndex((item) => item.kind === 'event' && isHackathonLink(item.href));
    if (misplaced !== -1) {
      setError('第 ' + (misplaced + 1) + ' 条是黑客松链接，请在「黑客松管理」发布。');
      return;
    }
    save.mutate(result.data);
  }
  return (
    <fieldset disabled={save.isPending} className="min-w-0 space-y-4">
      <legend className="font-semibold">首页与发现</legend>
      <p className="text-sm text-neutral-600">
        第一条有效项目作为本周精选。同一主题可关联项目、导师、企业与基金。只发布已获授权的公开信息，榜单请注明评选规则和来源。近期活动用于分享会、工作坊等，时间按本机时区填写。赛事请在「黑客松管理」发布。
      </p>
      {rows.map((row, i) => (
        <div key={i} className="grid gap-3 rounded-2xl bg-neutral-0 p-5 text-sm sm:grid-cols-2">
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
          <label>
            标题
            <input
              className={field}
              value={row.title}
              maxLength={80}
              onChange={(e) => update(i, { title: e.target.value })}
            />
          </label>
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
            公开链接
            <input
              className={field}
              placeholder="https://… 或 /courses/…"
              value={row.href}
              onChange={(e) => update(i, { href: e.target.value })}
            />
          </label>
          <label>
            关联主题（选填）
            <input
              className={field}
              maxLength={40}
              value={row.topic ?? ''}
              onChange={(e) => update(i, { topic: e.target.value })}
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
                  update(i, { startsAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })
                }
              />
            </label>
          )}
          <label>
            截止时间（选填）
            <input
              type="datetime-local"
              className={field}
              value={localTime(row.expiresAt)}
              onChange={(e) =>
                update(i, { expiresAt: e.target.value ? new Date(e.target.value).toISOString() : undefined })
              }
            />
          </label>
          <div className="flex gap-5 sm:col-span-2">
            {i > 0 && (
              <button type="button" onClick={() => setDraft([row, ...rows.filter((r) => r !== row)])}>
                置顶
              </button>
            )}
            <button type="button" onClick={() => setDraft(rows.filter((_, index) => i !== index))}>
              移除
            </button>
          </div>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-danger-700">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="secondary"
          disabled={rows.length >= 60}
          onClick={() => setDraft([...rows, { kind: 'project', title: '', summary: '', href: '' }])}
        >
          添加内容
        </Button>
        {draft && (
          <button
            onClick={() => {
              setDraft(undefined);
              setError('');
            }}
          >
            撤销修改
          </button>
        )}
        <Button onClick={publish} isLoading={save.isPending} disabled={!draft || settings.isFetching}>
          发布到前台
        </Button>
      </div>
    </fieldset>
  );
}
