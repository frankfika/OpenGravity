import { registrationContactError } from '@secondplanet/shared-types';
import { useRegistrationClock } from './useRegistrationClock';
import {
  formatRegistrationDeadline,
  registrationClosedLabel,
  isHackathonRegistrationOpen,
} from './registrationAvailability';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { HackathonFormField, HackathonWithDetails } from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useToast } from '../../components/auth/Toast';
import { useAuthStore } from '../../stores/authStore';
import { QueryErrorState } from '../../components/QueryErrorState';
import { Drawer } from '../../components/ui/Drawer';
import { Button, buttonClassName } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { cn } from '../../lib/cn';
import {
  isActiveRegistration,
  participantApi,
  type ParticipantRegistration,
  type RegistrationAnswer,
  type RegistrationAnswers,
} from './participantApi';

interface RegistrationFlowProps {
  hackathon: HackathonWithDetails;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inviteToken?: string;
}

export function RegistrationFlow({ hackathon, open, onOpenChange, inviteToken }: RegistrationFlowProps) {
  useRegistrationClock();
  const registerClass = buttonClassName({ size: 'lg', className: 'w-full md:w-auto md:min-w-[200px]' });
  const user = useAuthStore((state) => state.user);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const {
    data: registration,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hackathon-registration', hackathon.id, user?.id],
    queryFn: () => participantApi.getMyRegistration(hackathon.id),
    enabled: !!user && !!hackathon.id,
  });
  const cancelMutation = useApiMutation({
    mutationFn: () => hackathonsApi.cancelRegistration(hackathon.id),
    successMessage: '已取消报名',
    invalidateKeys: [['hackathon-registration', hackathon.id], ['hackathon', hackathon.id], ['hackathons']],
  });

  const activeRegistration = isActiveRegistration(registration) ? registration : null;
  const closed = !isHackathonRegistrationOpen(hackathon);
  // 已取消/已结束/评审中的活动不再开放任何报名入口(避免外部 CTA 把用户带去失效页面)
  const openForRegistration =
    hackathon.status !== 'cancelled' && hackathon.status !== 'finished' && hackathon.status !== 'judging';
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const initialPrefill = useMemo(() => {
    if (!user?.name) return undefined;
    const prefill: RegistrationAnswers = {};
    (hackathon.registrationFields ?? []).forEach((f) => {
      if (/nickname|name|姓名|昵称|称呼/i.test(`${f.id} ${f.label}`)) {
        prefill[f.id] = user.name;
      }
    });
    return Object.keys(prefill).length ? prefill : undefined;
  }, [hackathon.registrationFields, user?.name]);
  // 深链报名: /hackathons/:id?register=1 —— 已登录直接弹表单; 未登录先登录/注册,
  // loginHref 里的 from 强制带上 register=1, 登录回跳后这里的 effect 会自动把表单弹开。
  const registerSearch = useMemo(() => {
    const params = new URLSearchParams(location.search);
    if (!closed && openForRegistration) params.set('register', '1');
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }, [closed, location.search, openForRegistration]);
  const loginHref = `/auth/login?from=${encodeURIComponent(location.pathname + registerSearch)}`;
  useEffect(() => {
    const wantRegister = new URLSearchParams(location.search).get('register') === '1';
    if (!wantRegister || !user || isLoading || isError) return;
    const next = new URLSearchParams(location.search);
    next.delete('register');
    setSearchParams(next, { replace: true });
    if (!activeRegistration && !closed && openForRegistration) onOpenChange(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, user, isLoading, isError]);

  return (
    <>
      <div className="flex flex-col gap-3">
        {isError ? (
          <QueryErrorState error={error} onRetry={refetch} title="报名状态加载失败" />
        ) : isLoading ? (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600">
            正在读取报名状态…
          </div>
        ) : activeRegistration ? (
          <RegistrationStatus
            registration={activeRegistration}
            onCancelRegistration={
              activeRegistration.status !== 'cancelled' ? () => setConfirmCancel(true) : undefined
            }
          />
        ) : user ? (
          <button
            type="button"
            disabled={closed || !openForRegistration}
            onClick={() => onOpenChange(true)}
            className={registerClass}
          >
            <span>
              {!openForRegistration
                ? '报名未开放'
                : closed
                  ? registrationClosedLabel(hackathon)
                  : registration?.status === 'cancelled'
                    ? '重新报名'
                    : '报名参赛'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : closed || !openForRegistration ? (
          <button type="button" disabled className={registerClass}>
            <span>{!openForRegistration ? '报名未开放' : registrationClosedLabel(hackathon)}</span>
          </button>
        ) : (
          <Link to={loginHref} className={registerClass}>
            <span>报名参赛</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}

        {!isLoading &&
          !isError &&
          !activeRegistration &&
          !closed &&
          openForRegistration &&
          (!user || registration?.status === 'cancelled') && (
            <p className="text-xs leading-relaxed text-neutral-600">
              {registration?.status === 'cancelled'
                ? '你已取消报名，可重新填写并提交报名信息。'
                : '登录后即可填写报名表。'}
            </p>
          )}
        {!activeRegistration && !closed && openForRegistration && hackathon.registrationUrl && (
          <a
            href={hackathon.registrationUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-4 py-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 transition-colors"
          >
            <span>{hackathon.registrationLabel || '访问活动外部页面'}</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        )}
      </div>

      <Drawer
        open={
          open && !!user && !activeRegistration && !isLoading && !isError && !closed && openForRegistration
        }
        onClose={() => onOpenChange(false)}
        title={`报名 · ${hackathon.title}`}
        width={520}
      >
        <p className="px-5 pt-5 text-xs leading-5 text-neutral-600">
          {formatRegistrationDeadline(hackathon)}
        </p>
        <RegistrationForm
          key={`${hackathon.id}:${user?.id ?? 'anonymous'}`}
          hackathonId={hackathon.id}
          fields={hackathon.registrationFields ?? []}
          variant="quick"
          initialPrefill={initialPrefill}
          inviteToken={inviteToken}
          allowInvitations={Boolean(hackathon.allowInvitations)}
          enableDraft
          onSuccess={() => {
            onOpenChange(false);
            const next = new URLSearchParams(location.search);
            next.delete('register');
            next.set('tab', 'participation');
            setSearchParams(next, { replace: true });
          }}
          onCancel={() => onOpenChange(false)}
        />
      </Drawer>
      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancelMutation.mutateAsync().then(() => undefined)}
        title="确认取消报名？"
        description="取消后需要重新报名，已提交的作品可能受影响。"
        confirmText="确认取消"
      />
    </>
  );
}

function RegistrationStatus({
  registration,
  onCancelRegistration,
}: {
  registration: ParticipantRegistration;
  onCancelRegistration?: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const entries = useMemo(() => {
    const fields = registration.formSnapshot ?? [];
    return fields
      .map((field) => {
        const answer = registration.answers?.[field.id];
        if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) return null;
        const text = Array.isArray(answer)
          ? answer.join('、')
          : typeof answer === 'string'
            ? answer
            : typeof answer === 'number'
              ? String(answer)
              : answer.name;
        return { id: field.id, label: field.label, text };
      })
      .filter((item): item is { id: string; label: string; text: string } => !!item);
  }, [registration.answers, registration.formSnapshot]);

  return (
    <div className="px-1">
      <button
        type="button"
        aria-expanded={showDetails}
        aria-label={showDetails ? '收起报名信息' : '查看报名信息'}
        className="flex items-center justify-between gap-2 w-full py-3 text-sm hover:text-brand-700"
        onClick={() => setShowDetails(!showDetails)}
      >
        <span className="flex items-center gap-1.5 font-semibold">
          <CheckCircle2 className="w-4 h-4 text-brand-700" aria-hidden="true" />
          {registration.status === 'checked_in' ? '已签到' : '已报名'}
        </span>
        <span className="flex items-center gap-1 text-neutral-600">
          报名信息 <ChevronDown aria-hidden="true" size={16} className={showDetails ? 'rotate-180' : ''} />
        </span>
      </button>
      {showDetails && (
        <div className="border-t border-neutral-200 pt-3 text-sm">
          <dl className="space-y-3">
            {entries.map((entry) => (
              <div key={entry.id}>
                <dt className="text-xs text-neutral-500">{entry.label}</dt>
                <dd className="mt-1 break-words whitespace-pre-line">{entry.text}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-3 mt-3">
            <Link className="py-3 text-brand-700" to="/dashboard#registrations">
              我的报名
            </Link>
            {onCancelRegistration && (
              <button
                type="button"
                onClick={onCancelRegistration}
                className="py-3 text-neutral-600 hover:text-danger-700"
              >
                取消报名
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const DRAFT_PREFIX = 'sp_hackathon_reg_draft_';

function isAnswerEmpty(value: RegistrationAnswer | undefined): boolean {
  return (
    value == null ||
    (typeof value === 'string'
      ? !value.trim()
      : typeof value === 'number'
        ? false
        : Array.isArray(value)
          ? value.length === 0
          : !value.key)
  );
}

function readDraftAnswers(key: string): RegistrationAnswers | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as RegistrationAnswers)
      : null;
  } catch {
    return null;
  }
}

export function RegistrationForm({
  hackathonId,
  fields: configuredFields,
  onSuccess,
  onCancel,
  variant = 'default',
  initialPrefill,
  inviteToken,
  allowInvitations = false,
  enableDraft = false,
  onAskAiAssist,
}: {
  hackathonId: string;
  fields: HackathonFormField[];
  onSuccess: () => void;
  onCancel?: () => void;
  variant?: 'default' | 'canvas' | 'quick';
  initialPrefill?: RegistrationAnswers;
  inviteToken?: string;
  allowInvitations?: boolean;
  enableDraft?: boolean;
  onAskAiAssist?: (fieldLabel: string) => void;
}) {
  const fields = useMemo(() => configuredFields.filter((field) => field.type !== 'file'), [configuredFields]);
  const userId = useAuthStore((state) => state.user?.id);
  const { showToast } = useToast();
  const draftKey = `${DRAFT_PREFIX}${hackathonId}:${userId ?? 'anonymous'}`;
  const recommendationDraftKey = `${draftKey}:recommendation`;
  const [recommendationCode, setRecommendationCode] = useState(() => {
    if (!allowInvitations) return '';
    if (inviteToken?.trim()) return inviteToken.trim();
    try {
      return enableDraft ? (localStorage.getItem(recommendationDraftKey) ?? '') : '';
    } catch {
      return '';
    }
  });
  const [{ initialAnswers, restoredFromDraft, prefilledAny }] = useState(() => {
    const saved = enableDraft ? readDraftAnswers(draftKey) : null;
    const base: RegistrationAnswers = {};
    let didPrefill = false;
    if (initialPrefill) {
      fields.forEach((f) => {
        const pre = initialPrefill[f.id];
        if (!isAnswerEmpty(pre) && (!saved || isAnswerEmpty(saved[f.id]))) {
          base[f.id] = pre;
          didPrefill = true;
        }
      });
    }
    const merged: RegistrationAnswers = saved ? { ...base, ...saved } : base;
    const hasDraft = !!saved && Object.values(saved).some((v) => !isAnswerEmpty(v));
    return { initialAnswers: merged, restoredFromDraft: hasDraft, prefilledAny: didPrefill };
  });

  const [answers, setAnswers] = useState<RegistrationAnswers>(initialAnswers);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showDraftNote, setShowDraftNote] = useState(restoredFromDraft);

  useEffect(() => {
    if (!enableDraft) return;
    try {
      const hasAny = Object.values(answers).some((v) => !isAnswerEmpty(v));
      if (hasAny) localStorage.setItem(draftKey, JSON.stringify(answers));
      else localStorage.removeItem(draftKey);
    } catch {
      // ignore storage errors
    }
  }, [answers, draftKey, enableDraft]);

  useEffect(() => {
    if (!enableDraft || !allowInvitations) return;
    try {
      if (recommendationCode.trim()) localStorage.setItem(recommendationDraftKey, recommendationCode);
      else localStorage.removeItem(recommendationDraftKey);
    } catch {
      // Registration also works when browser storage is unavailable.
    }
  }, [allowInvitations, enableDraft, recommendationCode, recommendationDraftKey]);

  const mutation = useApiMutation({
    mutationFn: (payload: RegistrationAnswers) =>
      participantApi.register(
        hackathonId,
        payload,
        allowInvitations ? recommendationCode.trim() || undefined : undefined,
      ),
    successMessage: '报名成功',
    invalidateKeys: [
      ['hackathon-registration', hackathonId],
      ['hackathon', hackathonId],
      ['hackathons'],
      ['profile', 'hackathon-invitations'],
      ['hackathon-invite-preview'],
    ],
    onSuccess: (result) => {
      if (enableDraft) {
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
      }
      // 推荐码草稿不能永久驻留：否则下次报别的活动会自动带上上一次的码
      try {
        localStorage.removeItem(recommendationDraftKey);
      } catch {
        // ignore
      }
      // 后端在「带码但没能归因」时返回明确提示（原先是静默丢归因、零反馈）
      const notice = (result as { inviteNotice?: string | null } | undefined)?.inviteNotice;
      if (notice) showToast(notice, 'info');
      onSuccess();
    },
  });

  const requiredFields = useMemo(() => fields.filter((f) => f.required), [fields]);
  const completedRequired = useMemo(
    () =>
      requiredFields.filter(
        (f) => !isAnswerEmpty(answers[f.id]) && !registrationContactError(f, answers[f.id]),
      ).length,
    [answers, requiredFields],
  );
  const progressPct =
    requiredFields.length > 0 ? Math.round((completedRequired / requiredFields.length) * 100) : 100;

  const setAnswer = (id: string, value: RegistrationAnswer) => {
    setAnswers((current) => ({ ...current, [id]: value }));
    setErrors((current) => ({ ...current, [id]: '' }));
  };

  const resetFormDraft = () => {
    setAnswers({});
    setRecommendationCode('');
    setErrors({});
    setShowDraftNote(false);
    if (enableDraft) {
      try {
        localStorage.removeItem(draftKey);
        localStorage.removeItem(recommendationDraftKey);
      } catch {
        // ignore
      }
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    fields.forEach((field) => {
      const value = answers[field.id];
      const empty = isAnswerEmpty(value);
      const contactError = registrationContactError(field, value);
      if (contactError) nextErrors[field.id] = contactError;
      if (field.required && empty) nextErrors[field.id] = `请填写${field.label}`;
      if (typeof value === 'string' && field.maxLength && value.length > field.maxLength)
        nextErrors[field.id] = `最多输入 ${field.maxLength} 个字符`;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    mutation.mutate(
      Object.fromEntries(Object.entries(answers).filter(([id]) => fields.some((field) => field.id === id))),
    );
  };

  const isCanvas = variant === 'canvas';
  const isQuick = variant === 'quick';
  const showProgressBar = fields.length > 0 && !isQuick;

  return (
    // noValidate: 关闭浏览器原生校验提示(英文气泡), 统一走下方中文行内错误 + aria-invalid
    <form onSubmit={submit} noValidate className={isCanvas ? 'space-y-4' : 'p-5 space-y-5'}>
      {/* 实时必填进度条 + 草稿/预填状态提示 */}
      {showProgressBar && (
        <div className="space-y-2 rounded-xl bg-neutral-50 border border-neutral-200/70 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-neutral-700">
              {requiredFields.length === 0
                ? '本报名表无强制必填项'
                : completedRequired === requiredFields.length
                  ? `已就绪（${completedRequired} / ${requiredFields.length} 项必填已完成）`
                  : `填写进度：${completedRequired} / ${requiredFields.length} 项必填`}
            </span>
            <div className="flex items-center gap-2.5 text-[11px]">
              {showDraftNote && <span className="text-brand-900 font-medium">已恢复草稿</span>}
              {!showDraftNote && prefilledAny && <span className="text-brand-900">已按资料预填</span>}
              {(showDraftNote || Object.values(answers).some((v) => !isAnswerEmpty(v))) && enableDraft && (
                <button
                  type="button"
                  onClick={resetFormDraft}
                  className="inline-flex items-center gap-1 text-neutral-500 hover:text-neutral-800"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>清空重填</span>
                </button>
              )}
            </div>
          </div>
          {requiredFields.length > 0 && (
            <div className="h-1.5 rounded-full bg-neutral-200/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-brand-500 transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>
      )}

      {fields.length === 0 && (
        <p className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700">
          组织者未设置附加问题，确认提交即可完成报名。
        </p>
      )}
      {fields.map((field) => (
        <RegistrationField
          key={field.id}
          field={field}
          value={answers[field.id]}
          error={errors[field.id]}
          variant={variant}
          onAskAiAssist={onAskAiAssist}
          onChange={(value) => setAnswer(field.id, value)}
        />
      ))}
      {allowInvitations && (
        <label className="block space-y-2 text-xs font-semibold text-neutral-800">
          <span>推荐码（选填）</span>
          <input
            type="text"
            value={recommendationCode}
            onChange={(event) => setRecommendationCode(event.target.value)}
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
            className={inputClass}
            placeholder="填写邀请人的推荐码"
          />
          <span className="block text-xs font-normal leading-relaxed text-neutral-600">
            邀请链接会自动填入推荐码。无效的推荐码不影响报名。
          </span>
        </label>
      )}
      <div className="pt-1 space-y-2">
        <Button type="submit" fullWidth size="lg" isLoading={mutation.isPending}>
          {isQuick ? '确认报名' : '提交报名'}
        </Button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="w-full py-2 text-xs font-semibold text-neutral-600 hover:text-neutral-900 transition-colors"
          >
            取消
          </button>
        )}
      </div>
    </form>
  );
}

const inputClass =
  'w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500';

function RegistrationField({
  field,
  value,
  error,
  variant = 'default',
  onAskAiAssist,
  onChange,
}: {
  field: HackathonFormField;
  value: RegistrationAnswer | undefined;
  error?: string;
  variant?: 'default' | 'canvas' | 'quick';
  onAskAiAssist?: (fieldLabel: string) => void;
  onChange: (value: RegistrationAnswer) => void;
}) {
  const describedBy = error ? `${field.id}-error` : undefined;
  const common = {
    id: field.id,
    name: field.id,
    required: field.required,
    'aria-invalid': !!error,
    'aria-describedby': describedBy,
  };

  if (field.type === 'file') return null;

  if (field.type === 'multiselect') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset aria-describedby={describedBy}>
        <legend className="mb-2 text-xs font-semibold text-neutral-800">
          {field.label}
          {field.required && (
            <span className="ml-1 text-danger-500" aria-hidden="true">
              *
            </span>
          )}
          {selected.length > 0 && (
            <span className="ml-2 text-[11px] font-normal text-brand-900">已选 {selected.length} 项</span>
          )}
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {field.options?.map((option) => {
            const isChecked = selected.includes(option);
            return (
              <label
                key={option}
                className={cn(
                  'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs sm:text-sm cursor-pointer transition-colors',
                  isChecked
                    ? 'border-brand-500 bg-brand-50/85 text-brand-900 font-medium'
                    : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-brand-300',
                )}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    name={field.id}
                    value={option}
                    checked={isChecked}
                    aria-invalid={!!error}
                    onChange={() =>
                      onChange(isChecked ? selected.filter((item) => item !== option) : [...selected, option])
                    }
                  />
                  <span className="truncate">{option}</span>
                </span>
                {isChecked && <Check className="w-3.5 h-3.5 text-brand-900 shrink-0" />}
              </label>
            );
          })}
        </div>
        {error && (
          <p id={describedBy} role="alert" className="mt-1 text-xs text-danger-700">
            {error}
          </p>
        )}
      </fieldset>
    );
  }

  // 在 quick / canvas 模式中：选项不超过 6 个的单选题渲染为一触即选胶囊，免去系统下拉菜单
  if (
    (variant === 'canvas' || variant === 'quick') &&
    field.type === 'select' &&
    field.options &&
    field.options.length > 0 &&
    field.options.length <= 6
  ) {
    const currentVal = typeof value === 'string' ? value : '';
    return (
      <fieldset aria-describedby={describedBy}>
        <legend className="mb-2 text-xs font-semibold text-neutral-800">
          {field.label}
          {field.required && (
            <span className="ml-1 text-danger-500" aria-hidden="true">
              *
            </span>
          )}
        </legend>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={field.label}>
          {field.options.map((option) => {
            const active = currentVal === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={active}
                aria-invalid={!!error}
                onClick={() => onChange(option)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs transition-colors',
                  active
                    ? 'border-brand-500 bg-brand-900 text-ink-fg font-semibold shadow-sm'
                    : 'border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-brand-300 hover:text-brand-900',
                )}
              >
                {active && <Check className="w-3 h-3" />}
                <span>{option}</span>
              </button>
            );
          })}
        </div>
        {error && (
          <p id={describedBy} role="alert" className="mt-1.5 text-xs text-danger-700">
            {error}
          </p>
        )}
      </fieldset>
    );
  }

  const textVal = typeof value === 'string' ? value : '';

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-2">
        <label htmlFor={field.id} className="text-xs font-semibold text-neutral-800">
          {field.label}
          {field.required && (
            <span className="ml-1 text-danger-500" aria-hidden="true">
              *
            </span>
          )}
        </label>
        {field.type === 'textarea' && variant === 'canvas' && onAskAiAssist && (
          <button
            type="button"
            onClick={() => onAskAiAssist(field.label)}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-900 hover:underline"
          >
            <Sparkles className="w-3 h-3" />
            <span>用 AI 梳理思路</span>
          </button>
        )}
      </div>
      {field.type === 'textarea' ? (
        <div>
          <textarea
            {...common}
            className={`${inputClass} min-h-24 resize-y`}
            placeholder={field.placeholder}
            maxLength={field.maxLength}
            value={textVal}
            onChange={(event) => onChange(event.target.value)}
          />
          {field.maxLength && (
            <div className="mt-1 flex justify-end text-[11px] tabular-nums text-neutral-500">
              {textVal.length} / {field.maxLength}
            </div>
          )}
        </div>
      ) : field.type === 'select' ? (
        <select
          {...common}
          className={inputClass}
          value={textVal}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{field.placeholder || '请选择'}</option>
          {field.options?.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          type={field.type === 'number' ? 'number' : field.type === 'url' ? 'url' : 'text'}
          className={inputClass}
          placeholder={field.placeholder}
          maxLength={field.maxLength}
          value={typeof value === 'number' ? String(value) : textVal}
          onChange={(event) =>
            onChange(
              field.type === 'number'
                ? event.target.value === ''
                  ? null
                  : Number(event.target.value)
                : event.target.value,
            )
          }
        />
      )}
      {error && (
        <p id={describedBy} role="alert" className="mt-1 text-xs text-danger-700">
          {error}
        </p>
      )}
    </div>
  );
}