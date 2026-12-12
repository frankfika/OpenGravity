import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { useCallback, useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Gift,
  Link2,
  Save,
  Copy,
  Settings2,
  UserPlus,
} from 'lucide-react';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useToast } from '../../../components/auth/Toast';
import { useAuthStore } from '../../../stores/authStore';

interface InvitationsPanelProps {
  onBusyChange?: (busy:boolean) => void;
  hackathonId: string;
  hackathonTitle?: string;
  allowInvitations?: boolean;
  inviteRewardEnabled?: boolean;
  inviteRewardPoints?: number;
  inviteRewardText?: string | null;
  inviteRewardMaxCount?: number | null;
  onConfigSaved?: (updated: Awaited<ReturnType<typeof hackathonsApi.update>>) => void;
}

export function InvitationsPanel({
  onBusyChange,
  hackathonId,
  hackathonTitle,
  allowInvitations: initialAllow = false,
  inviteRewardEnabled: initialRewardEnabled = false,
  inviteRewardPoints: initialRewardPoints = 0,
  inviteRewardText: initialRewardText = '',
  inviteRewardMaxCount: initialRewardMaxCount = null,
  onConfigSaved,
}: InvitationsPanelProps) {
  const [busy, setBusy] = useState(false);
  const handleBusy = useCallback((value: boolean) => {
    setBusy(value);
    onBusyChange?.(value);
  }, [onBusyChange]);
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [allowInvitations, setAllowInvitations] = useState(initialAllow);
  const [inviteRewardEnabled, setInviteRewardEnabled] = useState(initialRewardEnabled);
  const [inviteRewardPoints, setInviteRewardPoints] = useState(String(initialRewardPoints ?? 0));
  const [inviteRewardMaxCount, setInviteRewardMaxCount] = useState(
    initialRewardMaxCount != null ? String(initialRewardMaxCount) : '',
  );
  const [inviteRewardText, setInviteRewardText] = useState(initialRewardText ?? '');

  useEffect(() => {
    setAllowInvitations(initialAllow);
    setInviteRewardEnabled(initialRewardEnabled);
    setInviteRewardPoints(String(initialRewardPoints ?? 0));
    setInviteRewardMaxCount(initialRewardMaxCount != null ? String(initialRewardMaxCount) : '');
    setInviteRewardText(initialRewardText ?? '');
  }, [
    hackathonId,
    initialAllow,
    initialRewardEnabled,
    initialRewardPoints,
    initialRewardMaxCount,
    initialRewardText,
  ]);

  const userId = useAuthStore((state) => state.user?.id);
  const [generatedLink, setGeneratedLink] = useState<{ hackathonId: string; userId?: string; url: string; token: string } | null>(null);
  const shareUrl = generatedLink?.hackathonId === hackathonId && generatedLink.userId === userId
    ? generatedLink.url : '';

  const saveConfigMutation = useMutation({
    mutationFn: () =>
      hackathonsApi.update(hackathonId, {
        allowInvitations,
        inviteRewardEnabled: allowInvitations ? inviteRewardEnabled : false,
        inviteRewardPoints: Number(inviteRewardPoints) || 0,
        inviteRewardMaxCount: inviteRewardMaxCount.trim()
          ? Number(inviteRewardMaxCount) || 0
          : null,
        inviteRewardText: inviteRewardText.trim() || null,
      }),
    onSuccess: (updated) => {
      showToast('邀请与奖励设置已保存', 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathon', hackathonId] });
      onConfigSaved?.(updated);
    },
    onError: (err: { response?: { data?: { message?: string | string[] } } }) => {
      const msg = err?.response?.data?.message;
      showToast(Array.isArray(msg) ? msg[0] : msg ?? '保存失败', 'error');
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const invitation = await hackathonsApi.createInvitation(hackathonId, {});
      if (!invitation.token) throw new Error('专属链接生成失败');
      return {
        hackathonId,
        userId,
        token: invitation.token,
        url: `${window.location.origin}/hackathons/${hackathonId}?invite=${encodeURIComponent(invitation.token)}`,
      };
    },
    onSuccess: (link) => {
      setGeneratedLink(link);
      showToast('专属邀请链接已生成', 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-hackathon-invitations', link.hackathonId] });
    },
    onError: () => showToast('专属链接生成失败，请重试', 'error'),
  });

  async function copyInvitation() {
    if (!shareUrl || !generatedLink) return;
    const text = `邀请你参加${hackathonTitle ? `「${hackathonTitle}」` : '这场黑客松'}！点击链接了解活动并报名：\n${shareUrl}\n推荐码：${generatedLink.token}`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('微信邀请文案已复制，可粘贴发送给好友或群聊', 'success');
    } catch {
      showToast('复制失败，请重试或手动复制邀请链接', 'error');
    }
  }

  return (
    <div className="space-y-6">
      {/* 活动邀请与奖励配置 */}
      <div className="rounded-xl border border-neutral-200 bg-neutral-0 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
            <Settings2 className="w-4 h-4 text-brand-900" />
            <span>本场活动邀请与奖励规则</span>
          </div>
          <button
            type="button"
            disabled={busy || saveConfigMutation.isPending}
            onClick={() => saveConfigMutation.mutate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brand-700 text-ink-fg dark:text-neutral-950 px-4 text-xs font-semibold hover:bg-brand-900 transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saveConfigMutation.isPending ? '保存中…' : '保存邀请设置'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-5 pt-1">
          <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-900">
            <input
              type="checkbox"
              checked={allowInvitations}
              onChange={(e) => setAllowInvitations(e.target.checked)}
              className="w-4 h-4 rounded border-neutral-300 text-brand-900 focus:ring-brand-500"
            />
            <span>开启人员邀请功能（支持专属链接和微信分享）</span>
          </label>

          {allowInvitations && (
            <label className="inline-flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-900">
              <input
                type="checkbox"
                checked={inviteRewardEnabled}
                onChange={(e) => setInviteRewardEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300 text-brand-900 focus:ring-brand-500"
              />
              <span className="inline-flex items-center gap-1">
                <Gift className="w-3.5 h-3.5 text-brand-900" />
                开启邀请激励奖励
              </span>
            </label>
          )}
        </div>

        {allowInvitations && inviteRewardEnabled && (
          <p className="text-xs text-neutral-600">好友报名成功后立即发放站内积分，取消报名不会自动追回。线下或现金奖励请按邀请统计另行核算。</p>
        )}

        {allowInvitations && inviteRewardEnabled && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-neutral-100">
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">每位好友报名成功即时奖励积分</span>
              <input
                type="number"
                min={0}
                max={10000}
                value={inviteRewardPoints}
                onChange={(e) => setInviteRewardPoints(e.target.value)}
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <label className="md:col-span-3 block space-y-1">
              <span className="text-xs font-medium text-neutral-700">单人奖励人数上限（0 或留空表示不限）</span>
              <input
                type="number"
                min={0}
                max={1000}
                value={inviteRewardMaxCount}
                onChange={(e) => setInviteRewardMaxCount(e.target.value)}
                placeholder="例如：10"
                className="w-full h-10 rounded-lg border border-neutral-300 bg-neutral-0 px-3 text-sm text-neutral-900"
              />
            </label>
            <div className="md:col-span-6">
              <MarkdownEditor label="奖励说明文案" maxLength={1000} publicImages disabled={saveConfigMutation.isPending}
                onBusyChange={handleBusy} value={inviteRewardText} onChange={setInviteRewardText} />
            </div>
          </div>
        )}
      </div>

      {/* 邀请发送区 */}
      {!initialAllow ? (
        <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-5 text-sm text-neutral-600">
          邀请设置保存后生效。请先开启人员邀请并点击「保存邀请设置」，再生成专属链接。
        </div>
      ) : (
        <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              <UserPlus className="w-4 h-4 text-brand-900" />
              <span>邀请参与者加入{hackathonTitle ? `「${hackathonTitle}」` : ''}</span>
            </div>
            <button
              type="button"
              disabled={createMutation.isPending}
              onClick={() => createMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100 transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>生成专属邀请链接</span>
            </button>
          </div>

          {shareUrl && (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-neutral-700">你的专属邀请链接</span>
                <input readOnly value={shareUrl} className="w-full rounded-lg border border-neutral-300 bg-neutral-0 px-3 py-2 text-sm" />
              </label>
              <button type="button" onClick={copyInvitation} className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-4 py-2 text-xs font-semibold text-neutral-0">
                <Copy className="w-3.5 h-3.5" />
                复制微信邀请文案
              </button>
            </div>
          )}
          <a href={`/admin/hackathons/${hackathonId}/people?tab=invitations`} className="inline-block text-xs font-medium text-brand-700 hover:underline">
            查看邀请统计
          </a>
        </div>
      )}

    </div>
  );
}
