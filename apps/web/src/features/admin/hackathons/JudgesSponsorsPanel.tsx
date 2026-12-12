import { useCallback, useState } from 'react';
import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { MarkdownContent } from '../../../components/MarkdownContent';
import { useQuery } from '@tanstack/react-query';
import api from '../../../lib/api';
import { hackathonsApi, type HackathonJudge } from '../../../lib/hackathonsApi';
import { useApiMutation } from '../../../hooks/useApiMutation';
import { FileUploadButton } from '../../../components/admin/FileUploadButton';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import {
  AdminField,
  AdminPanel,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_INPUT_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';

interface Sponsor {
  id: string;
  name: string;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  tier: string;
  orderIndex: number;
}

const SPONSOR_TIERS = ['platinum', 'gold', 'silver', 'bronze'] as const;

// ============ 评委名单(P1-4) ============
//
// 评委的 userId 是「谁能评审」的唯一依据(后端 assertCanJudge 按 userId 查评委),
// 不填 userId 的评委只能作为展示名片, 无法登录评审作品。
const JUDGE_ROLES = ['judge', 'advisor', 'host'] as const;
type JudgeRole = (typeof JUDGE_ROLES)[number];

const JUDGE_ROLE_LABELS: Record<JudgeRole, string> = {
  judge: '评委',
  advisor: '顾问',
  host: '主持人',
};

interface JudgeForm {
  name: string;
  userId: string;
  title: string;
  bio: string;
  role: JudgeRole;
}

const emptyJudgeForm: JudgeForm = { name: '', userId: '', title: '', bio: '', role: 'judge' };

export function JudgesPanel({ hackathonId, onBusyChange }: {
  hackathonId: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const handleBusy = useCallback((busy: boolean) => {
    setUploading(busy);
    onBusyChange?.(busy);
  }, [onBusyChange]);
  const [newJudge, setNewJudge] = useState<JudgeForm>(emptyJudgeForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<JudgeForm>(emptyJudgeForm);
  const [pendingDelete, setPendingDelete] = useState<HackathonJudge | null>(null);

  const { data: judges, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-hackathon-judges', hackathonId],
    queryFn: () => hackathonsApi.listJudges(hackathonId),
  });

  const addMutation = useApiMutation({
    mutationFn: (payload: JudgeForm) =>
      hackathonsApi.createJudge(hackathonId, {
        name: payload.name.trim(),
        // 空串不发给后端(@IsOptional 只跳过 null/undefined, 空串会被当成合法值写库)
        userId: payload.userId.trim() || undefined,
        title: payload.title.trim() || undefined,
        bio: payload.bio.trim() || undefined,
        role: payload.role,
        orderIndex: judges?.length ?? 0,
      }),
    successMessage: '评委已添加',
    invalidateKeys: [['admin-hackathon-judges', hackathonId]],
    onSuccess: () => setNewJudge(emptyJudgeForm),
  });
  const updateMutation = useApiMutation({
    mutationFn: ({ judgeId, payload }: { judgeId: string; payload: JudgeForm }) =>
      hackathonsApi.updateJudge(hackathonId, judgeId, {
        name: payload.name.trim(),
        // 空串 = 解绑账号(后端把空串归一成 null), 传 undefined 反而改不掉
        userId: payload.userId.trim(),
        title: payload.title.trim() || undefined,
        bio: payload.bio.trim(),
        role: payload.role,
      }),
    successMessage: '评委已更新',
    invalidateKeys: [['admin-hackathon-judges', hackathonId]],
    onSuccess: () => {
      setEditingId(null);
      setDraft(emptyJudgeForm);
    },
  });
  const removeMutation = useApiMutation({
    mutationFn: (judgeId: string) => hackathonsApi.removeJudge(hackathonId, judgeId),
    successMessage: '评委已删除',
    invalidateKeys: [['admin-hackathon-judges', hackathonId]],
  });

  const beginEdit = (judge: HackathonJudge) => {
    setEditingId(judge.id);
    setDraft({
      name: judge.name ?? '',
      userId: judge.userId ?? '',
      title: judge.title ?? '',
      bio: judge.bio ?? '',
      role: (JUDGE_ROLES.includes(judge.role as JudgeRole) ? judge.role : 'judge') as JudgeRole,
    });
  };

  return (
    <AdminPanel title={`评委 (${judges?.length ?? 0})`}>
      <p className="mb-4 text-xs text-neutral-500">
        填「评委账号 userId」后, 该账号登录即可在作品评审里打分; 留空只作为展示名片。
      </p>

      {isLoading ? (
        <div className="py-12 text-center text-sm text-neutral-500">加载评委中...</div>
      ) : isError ? (
        <div className="py-12 text-center">
          <p className="text-sm text-danger-700 mb-3">评委加载失败</p>
          <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} onClick={() => refetch()}>重试</button>
        </div>
      ) : (judges?.length ?? 0) > 0 ? (
        <ul className="mb-5 space-y-2">
          {judges?.map((judge) => (
            <li
              key={judge.id}
              className="rounded-xl border border-neutral-200/80 bg-neutral-50/60 px-3 py-2.5 text-xs space-y-2"
            >
              {editingId === judge.id ? (
                <div className="space-y-2">
                  <AdminField label="姓名" required value={draft.name} onChange={(name) => setDraft({ ...draft, name })} />
                  <AdminField label="评委账号 userId" value={draft.userId} onChange={(userId) => setDraft({ ...draft, userId })} placeholder="评委登录账号的 userId" />
                  <AdminField label="身份 / 头衔" value={draft.title} onChange={(title) => setDraft({ ...draft, title })} />
                  <MarkdownEditor
                    label="评委简介" publicImages value={draft.bio}
                    onChange={(bio) => setDraft((prev) => ({ ...prev, bio }))}
                    disabled={uploading || updateMutation.isPending} onBusyChange={handleBusy}
                  />
                  <div className="flex gap-2">
                    <select
                      aria-label="评委角色"
                      value={draft.role}
                      onChange={(event) => setDraft({ ...draft, role: event.target.value as JudgeRole })}
                      className={ADMIN_INPUT_CLASS}
                    >
                      {JUDGE_ROLES.map((role) => (
                        <option key={role} value={role}>{JUDGE_ROLE_LABELS[role]}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => updateMutation.mutate({ judgeId: judge.id, payload: draft })}
                      disabled={uploading || updateMutation.isPending || !draft.name.trim()}
                      className={ADMIN_ACTION_BUTTON_CLASS}
                    >
                      保存
                    </button>
                    <button type="button" disabled={uploading || updateMutation.isPending} onClick={() => setEditingId(null)} className={ADMIN_OUTLINE_BUTTON_CLASS}>
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5">
                  <span className="font-semibold text-neutral-500 tabular-nums">#{judge.orderIndex + 1}</span>
                  <span className="flex-1 min-w-0">
                    <span className="font-medium text-neutral-900 block truncate">{judge.name}</span>
                    <span className="text-[11px] text-neutral-500 block truncate">
                      {judge.title || '—'}
                      {judge.userId ? ` · 账号 ${judge.userId}` : ' · 未绑定账号(仅展示)'}
                    </span>
                  </span>
                  <span className="rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold">
                    {JUDGE_ROLE_LABELS[(JUDGE_ROLES.includes(judge.role as JudgeRole) ? judge.role : 'judge') as JudgeRole]}
                  </span>
                  <button
                    type="button"
                    aria-label={`编辑评委 ${judge.name}`}
                    disabled={uploading || updateMutation.isPending}
                    onClick={() => beginEdit(judge)}
                    className="rounded-lg px-2 min-w-[32px] min-h-[32px] text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    aria-label={`删除评委 ${judge.name}`}
                    disabled={uploading || updateMutation.isPending}
                    onClick={() => setPendingDelete(judge)}
                    className="rounded-lg text-danger-700 hover:bg-danger-100 px-2 min-w-[32px] min-h-[32px] transition-colors"
                  >
                    ×
                  </button>
                </div>
              )}
              {editingId !== judge.id && judge.bio && (
                <details className="pl-6 text-sm">
                  <summary className="cursor-pointer text-brand-700">查看简介</summary>
                  <MarkdownContent>{judge.bio}</MarkdownContent>
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-5 text-xs text-neutral-500">暂无评委 —— 在下方添加评委后可开始评审作品。</p>
      )}

      <div className="space-y-3">
        <AdminField label="评委姓名" required value={newJudge.name} onChange={(name) => setNewJudge({ ...newJudge, name })} />
        <AdminField label="评委账号 userId" value={newJudge.userId} onChange={(userId) => setNewJudge({ ...newJudge, userId })} placeholder="评委登录账号的 userId(决定谁能评审)" />
        <AdminField label="身份 / 头衔" value={newJudge.title} onChange={(title) => setNewJudge({ ...newJudge, title })} />
        <MarkdownEditor
          label="评委简介" publicImages value={newJudge.bio}
          onChange={(bio) => setNewJudge((prev) => ({ ...prev, bio }))}
          disabled={uploading || addMutation.isPending} onBusyChange={handleBusy}
        />
        <div className="flex gap-2">
          <select
            aria-label="新增评委角色"
            value={newJudge.role}
            onChange={(event) => setNewJudge({ ...newJudge, role: event.target.value as JudgeRole })}
            className={ADMIN_INPUT_CLASS}
          >
            {JUDGE_ROLES.map((role) => (
              <option key={role} value={role}>{JUDGE_ROLE_LABELS[role]}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => addMutation.mutate(newJudge)}
            disabled={uploading || addMutation.isPending || !newJudge.name.trim()}
            className={ADMIN_ACTION_BUTTON_CLASS}
          >
            + 添加
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) await removeMutation.mutateAsync(target.id);
        }}
        title="确认删除该评委？"
        description={pendingDelete ? `「${pendingDelete.name}」将从该活动的评委名单中移除, 其历史评分记录保留。` : ''}
        confirmText="确认删除"
      />
    </AdminPanel>
  );
}

export function SponsorsPanel({ hackathonId }: { hackathonId: string }) {
  const emptySponsor = { name: '', websiteUrl: '', logoUrl: '', tier: 'silver' as (typeof SPONSOR_TIERS)[number] };
  const [newSponsor, setNewSponsor] = useState(emptySponsor);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const { data: sponsors } = useQuery({
    queryKey: ['admin-hackathon-sponsors', hackathonId],
    queryFn: async () => (await api.get<Sponsor[]>(`/api/v1/hackathons/${hackathonId}/sponsors`)).data ?? [],
  });
  const addMutation = useApiMutation({
    mutationFn: (payload: typeof newSponsor & { orderIndex: number }) => api.post(`/api/v1/hackathons/${hackathonId}/sponsors`, payload),
    successMessage: '赞助商已添加',
    invalidateKeys: [['admin-hackathon-sponsors', hackathonId]],
    onSuccess: () => setNewSponsor(emptySponsor),
  });
  const removeMutation = useApiMutation({
    mutationFn: (sponsorId: string) => api.delete(`/api/v1/hackathons/${hackathonId}/sponsors/${sponsorId}`),
    successMessage: '赞助商已删除',
    invalidateKeys: [['admin-hackathon-sponsors', hackathonId]],
  });

  return (
    <AdminPanel title={`赞助商 (${sponsors?.length ?? 0})`}>
      <ul className="mb-4 space-y-1.5">
        {(sponsors ?? []).map((sponsor) => (
          <li
            key={sponsor.id}
            className="flex items-center gap-2.5 rounded-xl border border-neutral-200/80 bg-neutral-50/60 px-3 py-2 text-xs"
          >
            <span className="font-semibold text-neutral-500 tabular-nums">#{sponsor.orderIndex + 1}</span>
            <span className="flex-1 font-medium text-neutral-900 truncate">{sponsor.name}</span>
            <span className="rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold">
              {sponsor.tier}
            </span>
            {sponsor.websiteUrl && (
              <a
                href={sponsor.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-lg px-2 py-1 text-brand-900 hover:bg-brand-50 transition-colors"
              >
                ↗
              </a>
            )}
            <button
              type="button"
              aria-label={`删除赞助商 ${sponsor.name}`}
              onClick={() => setPendingDelete({ id: sponsor.id, name: sponsor.name })}
              className="rounded-lg text-danger-700 hover:bg-danger-100 px-2 min-w-[32px] min-h-[32px] transition-colors"
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="space-y-3">
        <AdminField label="赞助商名称" required value={newSponsor.name} onChange={(name) => setNewSponsor({ ...newSponsor, name })} placeholder="如 某某科技" />
        <AdminField label="官网 URL" value={newSponsor.websiteUrl} onChange={(websiteUrl) => setNewSponsor({ ...newSponsor, websiteUrl })} placeholder="https://…（可选）" />
        <FileUploadButton scope="hackathon-sponsor-logo" label="上传 Logo" accept="image/*" existingUrl={newSponsor.logoUrl} onUploaded={(logoUrl) => setNewSponsor((current) => ({ ...current, logoUrl }))} onClear={() => setNewSponsor((current) => ({ ...current, logoUrl: '' }))} />
        <div className="flex gap-2">
          <select aria-label="赞助商等级" value={newSponsor.tier} onChange={(event) => setNewSponsor({ ...newSponsor, tier: event.target.value as (typeof SPONSOR_TIERS)[number] })} className={ADMIN_INPUT_CLASS}>
            {SPONSOR_TIERS.map((tier) => <option key={tier} value={tier}>{tier}</option>)}
          </select>
          <button
            type="button"
            onClick={() => addMutation.mutate({
              ...newSponsor,
              orderIndex: sponsors?.length ?? 0,
              // 可选 URL 不传空串(服务端把空串视为非法 URL)
              websiteUrl: newSponsor.websiteUrl || undefined,
              logoUrl: newSponsor.logoUrl || undefined,
            })}
            disabled={addMutation.isPending || !newSponsor.name.trim()}
            className={ADMIN_ACTION_BUTTON_CLASS}
          >
            + 添加
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          const target = pendingDelete;
          setPendingDelete(null);
          if (target) await removeMutation.mutateAsync(target.id);
        }}
        title="确认删除该赞助商？"
        description={pendingDelete ? `「${pendingDelete.name}」将从该活动的赞助商名单中移除。` : ''}
        confirmText="确认删除"
      />
    </AdminPanel>
  );
}
