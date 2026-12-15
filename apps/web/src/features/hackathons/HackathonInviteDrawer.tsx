import { MarkdownContent } from '../../components/MarkdownContent';
import { useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, Copy, Gift, UserPlus } from 'lucide-react';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { Drawer } from '../../components/ui/Drawer';
import { useToast } from '../../components/auth/Toast';
import { useAuthStore } from '../../stores/authStore';
import { markdownSummary } from '../../lib/markdownSummary';
import { useMyHackathonInviteLink } from './useMyHackathonInviteLink';

interface HackathonInviteDrawerProps {
  hackathon: HackathonWithDetails;
  open: boolean;
  onClose: () => void;
}

export function HackathonInviteDrawer({ hackathon, open, onClose }: HackathonInviteDrawerProps) {
  const user = useAuthStore((state) => state.user);
  const { showToast } = useToast();
  const location = useLocation();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const invitationsEnabled = !!hackathon.allowInvitations;
  const {
    invitations,
    linkInvite,
    shareUrl,
    isLoading,
    isError: isListError,
    isCreateError: isCreateLinkError,
    ensureLink,
    retry,
  } = useMyHackathonInviteLink({
    hackathonId: hackathon.id,
    enabled: open && !!user && invitationsEnabled,
  });

  const acceptedInvitations = useMemo(
    () => [...new Map(invitations
      .filter((item) => item.status === 'accepted')
      .map((item) => [item.inviteeKey || item.inviteeUserId || item.id, item])).values()],
    [invitations],
  );
  const earnedPoints = invitations.reduce((total, item) => total + (item.rewardPointsAwarded ?? 0), 0);
  const personalLinkReady = !!user && !!linkInvite;
  const canCopy = !invitationsEnabled || personalLinkReady;
  const link = invitationsEnabled
    ? personalLinkReady ? shareUrl : ''
    : `${window.location.origin}/hackathons/${hackathon.id}`;
  const shortDescription = markdownSummary(hackathon.tagline || hackathon.description || '').slice(0, 120);
  const invitationText = canCopy
    ? [
      `邀请你参加「${hackathon.title}」`,
      shortDescription,
      `查看活动并报名：${link}`,
      invitationsEnabled && linkInvite ? `推荐码：${linkInvite.token}\n链接打不开时，可在报名表中填写此推荐码。` : '',
    ].filter(Boolean).join('\n\n')
    : !user ? '登录后生成包含本人邀请码的邀请文案。' : '正在获取专属邀请链接…';
  const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
  const qqShareUrl = `https://connect.qq.com/widget/shareqq/index.html?${new URLSearchParams({ url: link, title: hackathon.title, summary: shortDescription, pics: hackathon.bannerUrl || '' })}`;
  const qzoneShareUrl = `https://sns.qzone.qq.com/cgi-bin/qzshare/cgi_qzshare_onekey?${new URLSearchParams({ url: link, title: hackathon.title, summary: shortDescription, pics: hackathon.bannerUrl || '' })}`;
  const loginHref = `/auth/login?from=${encodeURIComponent(location.pathname + location.search + location.hash)}`;

  async function copy(text: string, key: string) {
    if (!canCopy) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyFailed(false);
      setCopiedKey(key);
      showToast(key === 'wechat' ? '已复制，打开微信粘贴发送' : key === 'code' ? '推荐码已复制' : '链接已复制', 'success');
      window.setTimeout(() => setCopiedKey((current) => current === key ? null : current), 2000);
    } catch {
      setCopyFailed(true);
      textRef.current?.focus();
      textRef.current?.select();
      showToast('复制失败，请手动复制下方文案', 'error');
    }
  }

  return (
    <Drawer open={open} onClose={onClose} title={`${invitationsEnabled ? '邀请好友' : '分享活动'} · ${hackathon.title}`} width={520}>
      <div className="space-y-6 p-5">
        {invitationsEnabled && hackathon.inviteRewardEnabled && (
          <div className="space-y-2 rounded-lg border border-brand-300 bg-brand-50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
              <Gift className="h-4 w-4 text-brand-900" />
              <span>{(hackathon.inviteRewardPoints ?? 0) > 0 ? `每成功邀请 1 人可获得 ${hackathon.inviteRewardPoints} 积分` : '邀请奖励'}</span>
            </div>
            {!!hackathon.inviteRewardMaxCount && <p className="text-xs text-neutral-700">每人最多奖励 {hackathon.inviteRewardMaxCount} 次</p>}
            {hackathon.inviteRewardText && <MarkdownContent>{hackathon.inviteRewardText}</MarkdownContent>}
          </div>
        )}

        {invitationsEnabled && !user ? (
          <div className="space-y-3">
            <p className="text-sm text-neutral-600">登录后生成含本人邀请码的文案，好友通过链接报名可关联到你。</p>
            <Link to={loginHref} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand-700 hover:underline">
              <UserPlus className="h-4 w-4" />
              登录后生成专属邀请链接与报名追踪
            </Link>
          </div>
        ) : (
          <p className="text-sm text-neutral-600">
            {inWeChat ? '当前在微信内，可复制文案发送给好友；分享到朋友圈可保存海报后发布。' : '当前非微信环境，请复制链接或邀请文案，粘贴到微信、QQ 等应用发送。'}
            {invitationsEnabled && ' 好友通过专属链接报名会关联到你。'}
          </p>
        )}

        {user && invitationsEnabled && (isListError || isCreateLinkError) && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-lg bg-danger-100 p-3 text-sm text-danger-700">
            <span>{isListError ? '邀请记录加载失败，请稍后重试。' : '专属邀请链接生成失败，请重试。'}</span>
            <button type="button" onClick={isListError ? retry : ensureLink} className="min-h-11 shrink-0 font-semibold underline">
              {isListError ? '重试' : '重试生成'}
            </button>
          </div>
        )}

        <section className="space-y-3">
          <label htmlFor="wechat-invitation" className="block text-sm font-semibold text-neutral-900">微信邀请文案</label>
          <textarea
            ref={textRef}
            id="wechat-invitation"
            readOnly
            value={invitationText}
            rows={7}
            onFocus={(event) => event.currentTarget.select()}
            className="w-full resize-y rounded-md border border-neutral-300 bg-neutral-0 p-4 text-[16px] leading-relaxed text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          {copyFailed && <p role="status" className="text-sm text-danger-700">自动复制失败，文案已选中，请手动复制后在微信粘贴。</p>}
          <button
            type="button"
            disabled={!canCopy}
            onClick={() => copy(invitationText, 'wechat')}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md bg-brand-700 px-4 text-sm font-semibold text-ink-fg dark:text-neutral-950 hover:bg-brand-500 disabled:bg-neutral-100 disabled:text-neutral-500"
          >
            {copiedKey === 'wechat' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            复制微信邀请文案
          </button>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              aria-label="邀请链接"
              value={canCopy ? link : ''}
              placeholder={user ? '正在获取专属链接…' : '登录后生成专属链接'}
              onFocus={(event) => event.currentTarget.select()}
              className="h-11 min-w-0 flex-1 rounded-md border border-neutral-300 bg-neutral-50 px-3 text-[16px] text-neutral-700"
            />
            <button type="button" disabled={!canCopy} onClick={() => copy(link, 'link')} className="min-h-11 shrink-0 px-2 text-sm font-medium text-brand-700 hover:underline disabled:text-neutral-500">
              {invitationsEnabled ? '复制链接' : '复制活动链接'}
            </button>
          </div>
          {canCopy && <div className="flex flex-wrap gap-3">
            <a href={qqShareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">分享到 QQ</a>
            <a href={qzoneShareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline">分享到 QQ 空间</a>
          </div>}
          {invitationsEnabled && personalLinkReady && (
            <div className="space-y-2">
              <label htmlFor="invitation-code" className="block text-sm text-neutral-700">推荐码</label>
              <div className="flex items-center gap-2">
                <input id="invitation-code" readOnly value={linkInvite.token} onFocus={(event) => event.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-md border border-neutral-300 bg-neutral-50 px-3 text-[16px] text-neutral-700" />
                <button type="button" onClick={() => copy(linkInvite.token, 'code')} className="min-h-11 shrink-0 px-2 text-sm font-medium text-brand-700 hover:underline">复制推荐码</button>
              </div>
              <p className="text-xs text-neutral-600">链接打不开时，好友可在报名表中填写此推荐码。</p>
            </div>
          )}
        </section>

        {user && invitationsEnabled && !isListError && (
          <section className="space-y-3 border-t border-neutral-200 pt-4">
            <h3 className="text-sm font-semibold text-neutral-900">邀请记录</h3>
            {isLoading ? <p className="text-sm text-neutral-600">加载中…</p> : (
              <>
                <p className="text-sm text-neutral-600">
                  已接受邀请 {acceptedInvitations.length} 人
                  {earnedPoints > 0 ? ` · 净获得 ${earnedPoints} 积分` : ''}
                </p>
                <p className="text-xs text-neutral-500">
                  积分按「当前仍有效的邀请」计：受邀者取消报名后，对应积分会被回收。
                </p>
                {acceptedInvitations.length > 0 && (
                  <ul className="divide-y divide-neutral-200">
                    {acceptedInvitations.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span className="break-words text-neutral-900">{item.inviteeUser?.name || item.inviteeName || '受邀参与者'}</span>
                      <span className="shrink-0 text-neutral-600">已接受邀请</span>
                    </li>)}
                  </ul>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </Drawer>
  );
}
