import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams, useParams, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnnouncementsPanel } from './hackathons/AnnouncementsPanel';
import { Megaphone, Archive, Award, FileText, ListChecks, Plus, Save, Trash2, UserPlus, Users, X } from 'lucide-react';
import type {
  CreateHackathonRequest,
  HackathonChannel,
  HackathonStatus,
  HackathonSubmissionConfig,
  UpdateHackathonRequest,
} from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { HackathonStatusBadge } from '../hackathons/HackathonStatusBadge';
import { HackathonChannelBadge } from '../hackathons/HackathonChannelBadge';
import {
  HACKATHON_PORTRAIT_POSTER_PRESETS,
  HACKATHON_POSTER_PRESETS,
  posterImage, isRealCoverImage,
} from '../home/WorkspaceCovers';
import { useApiMutation } from '../../hooks/useApiMutation';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import { extractErrorMessage } from '../../lib/apiError';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { PosterUploadButton } from './hackathons/PosterUploadButton';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { useToast } from '../../components/auth/Toast';
import {
  AdminPageHeader,
  AdminField,
  AdminPanel,
  AdminSelect,
  ADMIN_INPUT_CLASS,
  ADMIN_CARD_CLASS,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from './components/AdminForm';
import { RegistrationFormBuilder, normalizeFields, validateRegistrationFields } from './hackathons/RegistrationFormBuilder';
import { SubmissionSettings, defaultSubmissionConfig } from './hackathons/SubmissionSettings';
import { InvitationsPanel } from './hackathons/InvitationsPanel';
import { JudgesPanel, SponsorsPanel } from './hackathons/JudgesSponsorsPanel';
import { AudiencePanel } from './hackathons/AudiencePanel';
import type { AdminHackathon, RegistrationField, RegistrationMode } from './hackathons/types';

const STATUS_OPTIONS: HackathonStatus[] = ['upcoming', 'active', 'judging', 'finished', 'cancelled'];
const STATUS_LABELS: Record<HackathonStatus, string> = {
  upcoming: '即将开始',
  active: '进行中',
  judging: '评审中',
  finished: '已结束',
  cancelled: '已取消',
};
const WORKSPACES = [
  { key: 'basic', label: '基础信息', icon: FileText },
  { key: 'registration', label: '报名表', icon: ListChecks },
  { key: 'submission', label: '作品设置', icon: FileText },
  { key: 'invitations', label: '邀请设置', icon: UserPlus },
  { key: 'announcements', label: '赛事公告', icon: Megaphone },
  { key: 'judges', label: '评委与赞助商', icon: Award },
] as const;
type Workspace = (typeof WORKSPACES)[number]['key'];
type EditableSection = 'basic' | 'registration' | 'submission';

const EDITABLE_SECTIONS: readonly EditableSection[] = ['basic', 'registration', 'submission'];

const SECTION_META: Record<
  EditableSection,
  { label: string; saveButtonLabel: string; savedToastLabel: string; scopeSummary: string }
> = {
  basic: {
    label: '基础信息',
    saveButtonLabel: '保存基础信息',
    savedToastLabel: '基础信息已保存',
    scopeSummary: '仅保存本区（标题、举办方式、地点、状态、渠道、时间、赛事介绍、精选与公开展示、海报、规则与奖项），不会发布「报名表」或「作品设置」的未保存草稿。',
  },
  registration: {
    label: '报名表',
    saveButtonLabel: '保存报名设置',
    savedToastLabel: '报名设置已保存',
    scopeSummary: '仅保存本区（报名方式、外链配置与报名表字段），不会发布「基础信息」或「作品设置」的未保存草稿。',
  },
  submission: {
    label: '作品设置',
    saveButtonLabel: '保存作品设置',
    savedToastLabel: '作品设置已保存',
    scopeSummary: '仅保存本区（作品提交开关、材料项、提交截止时间与提交要求），不会发布「基础信息」或「报名表」的未保存草稿。',
  },
};

/**
 * 报名窗口的可读状态 —— 后台原先只能看「流程状态」，看不出「现在还能不能报名」。
 * 口径与后端 register() 的拦截保持一致：已取消 / 评审中 / 已结束 / 截止后都不可报。
 */
function registrationWindow(
  input: {
    status: HackathonStatus;
    registerStartAt?: string | Date | null;
    registerDeadline?: string | Date | null;
  },
  now: number,
): { label: string; tone: 'ok' | 'warn' | 'muted' } {
  if (input.status === 'cancelled') return { label: '不接受报名', tone: 'muted' };
  if (input.status === 'judging' || input.status === 'finished') return { label: '报名已关闭', tone: 'muted' };
  const deadline = input.registerDeadline ? new Date(input.registerDeadline).getTime() : null;
  if (deadline !== null && !Number.isNaN(deadline) && now > deadline) return { label: '报名已截止', tone: 'warn' };
  const start = input.registerStartAt ? new Date(input.registerStartAt).getTime() : null;
  if (start !== null && !Number.isNaN(start) && now < start) return { label: '报名未开始', tone: 'muted' };
  return { label: '报名中', tone: 'ok' };
}

/**
 * 配置警示 —— 这类问题不是代码缺陷，是配置错配（实测「黑客松演出站」报名截止已过、
 * 活动跑到 2027-02、邀请关闭、0 人报名，后台完全看不出来）。
 */
function configWarnings(
  input: {
    status: HackathonStatus;
    startDate?: string | Date | null;
    endDate?: string | Date | null;
    registerDeadline?: string | Date | null;
    allowInvitations?: boolean | null;
    registrationCount?: number;
  },
  now: number,
): string[] {
  const warnings: string[] = [];
  const end = input.endDate ? new Date(input.endDate).getTime() : null;
  const start = input.startDate ? new Date(input.startDate).getTime() : null;
  const deadline = input.registerDeadline ? new Date(input.registerDeadline).getTime() : null;
  const open = input.status !== 'cancelled' && input.status !== 'finished';

  if (open && deadline !== null && !Number.isNaN(deadline) && now > deadline && end !== null && !Number.isNaN(end) && now < end) {
    warnings.push('报名已截止，但活动还没结束');
  }
  if (input.status === 'active' && start !== null && !Number.isNaN(start) && now >= start && (input.registrationCount ?? 0) === 0) {
    warnings.push('活动进行中，但 0 人报名');
  }
  if (!input.allowInvitations) warnings.push('邀请未开启');
  return warnings;
}

function toDateTimeLocal(iso?: string | Date | null) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toISOString(local?: string) {
  if (!local) return undefined;
  const date = new Date(local);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function cloneSubmissionConfig(config?: HackathonSubmissionConfig | null): HackathonSubmissionConfig {
  const base = defaultSubmissionConfig();
  if (!config) return base;
  return {
    enabled: Boolean(config.enabled),
    fields: {
      demoUrl: {
        enabled: Boolean(config.fields?.demoUrl?.enabled ?? base.fields.demoUrl.enabled),
        required: Boolean(config.fields?.demoUrl?.required ?? base.fields.demoUrl.required),
      },
      repoUrl: {
        enabled: Boolean(config.fields?.repoUrl?.enabled ?? base.fields.repoUrl.enabled),
        required: Boolean(config.fields?.repoUrl?.required ?? base.fields.repoUrl.required),
      },
      videoUrl: {
        enabled: Boolean(config.fields?.videoUrl?.enabled ?? base.fields.videoUrl.enabled),
        required: Boolean(config.fields?.videoUrl?.required ?? base.fields.videoUrl.required),
      },
      attachments: {
        enabled: Boolean(config.fields?.attachments?.enabled ?? base.fields.attachments.enabled),
        required: Boolean(config.fields?.attachments?.required ?? base.fields.attachments.required),
      },
    },
  };
}

function cloneRegistrationFields(fields?: RegistrationField[] | null): RegistrationField[] {
  return (fields ?? []).map((field) => ({
    ...field,
    options: field.options ? [...field.options] : undefined,
  }));
}

function emptyForm() {
  return {
    title: '', tagline: '', description: '', bannerUrl: '', portraitBannerUrl: '',
    status: 'upcoming' as HackathonStatus,
    channel: 'open' as HackathonChannel,
    eventFormat: 'online' as '' | 'online' | 'offline' | 'hybrid',
    isFeatured: false, featuredOrder: 0,
    startDate: '', endDate: '', registerStartAt: '', registerDeadline: '', submissionDeadline: '',
    location: '', rules: '', submissionRequirements: '', prizes: '',
    registrationMode: 'internal' as RegistrationMode, registrationFields: [] as RegistrationField[],
    registrationUrl: '', registrationLabel: '',
    submissionConfig: defaultSubmissionConfig(),
    allowInvitations: false, inviteRewardEnabled: false, inviteRewardPoints: 0,
    inviteRewardText: '', inviteRewardMaxCount: '' as string,
    published: true,
  };
}

type HackathonFormState = ReturnType<typeof emptyForm>;

function hackathonToForm(hackathon: AdminHackathon): HackathonFormState {
  return {
    title: hackathon.title,
    tagline: hackathon.tagline || '',
    description: hackathon.description,
    bannerUrl: hackathon.bannerUrl || '',
    portraitBannerUrl: hackathon.portraitBannerUrl || '',
    status: hackathon.status,
    channel: hackathon.channel ?? 'open',
    eventFormat: hackathon.eventFormat ?? '',
    isFeatured: Boolean(hackathon.isFeatured),
    featuredOrder: hackathon.featuredOrder ?? 0,
    startDate: toDateTimeLocal(hackathon.startDate),
    endDate: toDateTimeLocal(hackathon.endDate),
    registerStartAt: toDateTimeLocal(hackathon.registerStartAt),
    registerDeadline: toDateTimeLocal(hackathon.registerDeadline),
    submissionDeadline: toDateTimeLocal(hackathon.submissionDeadline),
    location: hackathon.location || '',
    rules: hackathon.rules || '',
    submissionRequirements: hackathon.submissionRequirements || '',
    submissionConfig: cloneSubmissionConfig(hackathon.submissionConfig),
    prizes: hackathon.prizes || '',
    registrationMode: hackathon.registrationMode ?? (hackathon.registrationUrl ? 'external' : 'internal'),
    registrationFields: cloneRegistrationFields(hackathon.registrationFields),
    registrationUrl: hackathon.registrationUrl || '',
    registrationLabel: hackathon.registrationLabel || '',
    allowInvitations: Boolean(hackathon.allowInvitations),
    inviteRewardEnabled: Boolean(hackathon.inviteRewardEnabled),
    inviteRewardPoints: hackathon.inviteRewardPoints ?? 0,
    inviteRewardText: hackathon.inviteRewardText || '',
    inviteRewardMaxCount:
      hackathon.inviteRewardMaxCount != null ? String(hackathon.inviteRewardMaxCount) : '',
    published: hackathon.published ?? true,
  };
}

function mergeSectionForm(
  current: HackathonFormState,
  source: HackathonFormState,
  section: EditableSection,
): HackathonFormState {
  if (section === 'basic') {
    return {
      ...current,
      title: source.title,
      tagline: source.tagline,
      description: source.description,
      bannerUrl: source.bannerUrl,
      portraitBannerUrl: source.portraitBannerUrl,
      status: source.status,
      channel: source.channel,
      eventFormat: source.eventFormat,
      isFeatured: source.isFeatured,
      featuredOrder: source.featuredOrder,
      startDate: source.startDate,
      endDate: source.endDate,
      registerStartAt: source.registerStartAt,
      registerDeadline: source.registerDeadline,
      location: source.location,
      rules: source.rules,
      prizes: source.prizes,
      published: source.published,
    };
  }
  if (section === 'registration') {
    return {
      ...current,
      registrationMode: source.registrationMode,
      registrationFields: cloneRegistrationFields(source.registrationFields),
      registrationUrl: source.registrationUrl,
      registrationLabel: source.registrationLabel,
    };
  }
  return {
    ...current,
    submissionConfig: cloneSubmissionConfig(source.submissionConfig),
    submissionDeadline: source.submissionDeadline,
    submissionRequirements: source.submissionRequirements,
  };
}

function isSectionDirty(
  current: HackathonFormState,
  baseline: HackathonFormState,
  section: EditableSection,
): boolean {
  if (section === 'basic') {
    return (
      current.title !== baseline.title ||
      current.tagline !== baseline.tagline ||
      current.description !== baseline.description ||
      current.bannerUrl !== baseline.bannerUrl ||
      current.portraitBannerUrl !== baseline.portraitBannerUrl ||
      current.status !== baseline.status ||
      current.channel !== baseline.channel ||
      current.eventFormat !== baseline.eventFormat ||
      current.isFeatured !== baseline.isFeatured ||
      current.featuredOrder !== baseline.featuredOrder ||
      current.startDate !== baseline.startDate ||
      current.endDate !== baseline.endDate ||
      current.registerStartAt !== baseline.registerStartAt ||
      current.registerDeadline !== baseline.registerDeadline ||
      current.location !== baseline.location ||
      current.rules !== baseline.rules ||
      current.prizes !== baseline.prizes ||
      current.published !== baseline.published
    );
  }
  if (section === 'registration') {
    if (current.registrationMode !== baseline.registrationMode) return true;
    if (current.registrationMode === 'external') {
      return (
        current.registrationUrl !== baseline.registrationUrl ||
        current.registrationLabel !== baseline.registrationLabel
      );
    }
    return JSON.stringify(current.registrationFields) !== JSON.stringify(baseline.registrationFields);
  }
  return (
    current.submissionDeadline !== baseline.submissionDeadline ||
    current.submissionRequirements !== baseline.submissionRequirements ||
    JSON.stringify(current.submissionConfig) !== JSON.stringify(baseline.submissionConfig)
  );
}

function buildBasicPayload(state: HackathonFormState): UpdateHackathonRequest {
  return {
    title: state.title,
    tagline: state.tagline.trim() || null,
    description: state.description,
    bannerUrl: state.bannerUrl,
    portraitBannerUrl: state.portraitBannerUrl.trim() || null,
    status: state.status,
    channel: state.channel,
    eventFormat: state.eventFormat || null,
    isFeatured: Boolean(state.isFeatured),
    featuredOrder: state.featuredOrder,
    startDate: toISOString(state.startDate)!,
    endDate: toISOString(state.endDate)!,
    registerStartAt: toISOString(state.registerStartAt) || null,
    registerDeadline: toISOString(state.registerDeadline) || null,
    location: state.location,
    rules: state.rules,
    prizes: state.prizes,
    // published 必须始终随「基础信息」提交: 下架开关在「基础信息」里, 编辑态也要能改。
    published: Boolean(state.published),
  };
}

function buildRegistrationPayload(state: HackathonFormState): UpdateHackathonRequest {
  if (state.registrationMode === 'external') {
    return {
      registrationMode: state.registrationMode,
      registrationUrl: state.registrationUrl.trim(),
      registrationLabel: state.registrationLabel,
    };
  }
  return {
    registrationMode: state.registrationMode,
    registrationFields: normalizeFields(cloneRegistrationFields(state.registrationFields)),
  };
}

function buildSubmissionPayload(state: HackathonFormState): UpdateHackathonRequest {
  return {
    submissionConfig: cloneSubmissionConfig(state.submissionConfig),
    submissionDeadline: toISOString(state.submissionDeadline) || null,
    submissionRequirements: state.submissionRequirements,
  };
}

function buildSectionPayload(state: HackathonFormState, section: EditableSection): UpdateHackathonRequest {
  if (section === 'basic') return buildBasicPayload(state);
  if (section === 'registration') return buildRegistrationPayload(state);
  return buildSubmissionPayload(state);
}

function buildCreatePayload(state: HackathonFormState): CreateHackathonRequest {
  const maxCountRaw = state.inviteRewardMaxCount.trim();
  return {
    ...state,
    eventFormat: state.eventFormat || null,
    tagline: state.tagline.trim() || null,
    portraitBannerUrl: state.portraitBannerUrl.trim() || null,
    startDate: toISOString(state.startDate)!,
    endDate: toISOString(state.endDate)!,
    registerStartAt: toISOString(state.registerStartAt) || null,
    registerDeadline: toISOString(state.registerDeadline) || null,
    submissionDeadline: toISOString(state.submissionDeadline) || null,
    submissionConfig: cloneSubmissionConfig(state.submissionConfig),
    registrationFields: normalizeFields(cloneRegistrationFields(state.registrationFields)),
    registrationUrl: state.registrationUrl.trim(),
    allowInvitations: Boolean(state.allowInvitations),
    inviteRewardEnabled: Boolean(state.allowInvitations && state.inviteRewardEnabled),
    inviteRewardPoints: Number(state.inviteRewardPoints) || 0,
    inviteRewardText: state.inviteRewardText.trim() || null,
    inviteRewardMaxCount: maxCountRaw ? Number(maxCountRaw) || 0 : null,
    published: Boolean(state.published),
  };
}

function SectionScopeNotice({
  section,
  dirty,
  otherDirtyLabels,
  saving,
  onDiscard,
}: {
  section: EditableSection;
  dirty: boolean;
  otherDirtyLabels: string[];
  saving: boolean;
  onDiscard: () => void;
}) {
  const meta = SECTION_META[section];
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs text-neutral-600 space-y-2"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-neutral-900">生效范围 · {meta.label}</span>
            {dirty && (
              <span className="inline-flex items-center rounded-full bg-warning-100 px-2 py-0.5 text-[11px] font-semibold text-warning-700">
                本区有未保存修改
              </span>
            )}
          </div>
          <p className="leading-relaxed">{meta.scopeSummary}</p>
        </div>
        {dirty && (
          <button
            type="button"
            onClick={onDiscard}
            disabled={saving}
            className={`${ADMIN_OUTLINE_BUTTON_CLASS} shrink-0 self-start sm:self-center`}
          >
            取消本区修改
          </button>
        )}
      </div>
      {otherDirtyLabels.length > 0 && (
        <div className="rounded-lg border border-warning-500/30 bg-warning-100/70 px-3 py-2 text-warning-700 font-medium">
          其他栏目有未保存草稿：{otherDirtyLabels.join('、')}（点击「{meta.saveButtonLabel}」不会发布这些草稿，草稿将继续保留）
        </div>
      )}
    </div>
  );
}

interface PosterPreset {
  readonly label: string;
  readonly url: string;
}

interface PosterSlotEditorProps {
  title: string;
  fieldLabel: string;
  uploadLabel: string;
  previewAlt: string;
  scope: 'hackathon-banner' | 'hackathon-portrait-banner';
  refId?: string;
  value: string;
  previewFrameClass: string;
  presets: readonly PosterPreset[];
  extraPresetAction?: ReactNode;
  onChange: (url: string) => void;
  onSelectPreset: (preset: PosterPreset, index: number) => void;
}

function PosterSlotEditor({
  title,
  fieldLabel,
  uploadLabel,
  previewAlt,
  scope,
  refId,
  value,
  previewFrameClass,
  presets,
  extraPresetAction,
  onChange,
  onSelectPreset,
}: PosterSlotEditorProps) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 space-y-3">
      <div className="text-xs font-bold tracking-tight text-neutral-900">{title}</div>
      <AdminField label={fieldLabel} value={value} onChange={onChange} />
      <PosterUploadButton
        scope={scope}
        refId={refId}
        label={uploadLabel}
        existingUrl={value}
        onUploaded={onChange}
        onClear={() => onChange('')}
      />
      {isRealCoverImage(value) ? (
        <div className={`${previewFrameClass} rounded-xl overflow-hidden border border-neutral-200 bg-neutral-100`}>
          <img src={posterImage(value)} alt={previewAlt} className="w-full h-full object-cover" />
        </div>
      ) : (
        <div className={`${previewFrameClass} rounded-xl border border-dashed border-neutral-300 bg-neutral-100/70 flex items-center justify-center px-3 text-center text-[11px] text-neutral-500`}>
          暂未配置图片，可上传或选择预设
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        <span className="text-[11px] font-medium text-neutral-500">预设海报：</span>
        {presets.map((preset, index) => (
          <button
            key={preset.url}
            type="button"
            onClick={() => onSelectPreset(preset, index)}
            className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors ${
              value === preset.url
                ? 'border-neutral-900 bg-neutral-900 text-neutral-0'
                : 'border-neutral-300 bg-neutral-0 text-neutral-700 hover:border-neutral-900'
            }`}
          >
            {preset.label}
          </button>
        ))}
        {extraPresetAction}
      </div>
    </div>
  );
}

export function AdminHackathonsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<Workspace>('basic');
  const [imageBusy, setImageBusy] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [savedForm, setSavedForm] = useState(emptyForm);
  const [pendingLeave, setPendingLeave] = useState(false);
  const [pendingCancel, setPendingCancel] = useState<AdminHackathon | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminHackathon | null>(null);
  const routeParams = useParams<{ id: string }>();
  const navigate = useNavigate();
  const editId = searchParams.get('edit') ?? routeParams.id ?? null;
  const prevEditIdRef = useRef<string | null>(editId);

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const { data: results, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin-hackathons', page, search],
    queryFn: () => hackathonsApi.getAll({ includeUnpublished: true, page, search: search || undefined }),
  });
  const hackathons = results?.slice(0, 20);
  const hasNext = (results?.length ?? 0) > 20;
  const match = results?.find(item => item.id === editId);
  const detail = useQuery({
    queryKey: ['hackathon', editId, 'admin'],
    queryFn: () => hackathonsApi.getById(editId!, { includeUnpublished: true }),
    enabled: !!editId && editingId !== editId && !match && !isLoading,
  });
  const editingActivity = match ?? detail.data;

  useEffect(() => {
    const prevEditId = prevEditIdRef.current;
    prevEditIdRef.current = editId;
    if (prevEditId && !editId && editingId) {
      setEditingId(null);
      setIsCreating(false);
      setWorkspace('basic');
      setForm(emptyForm());
      setSavedForm(emptyForm());
      setPendingLeave(false);
      return;
    }
    if (editId && editingActivity && editingId !== editId) startEdit(editingActivity);
  }, [editId, editingActivity, editingId]);

  const createMutation = useMutation({
    mutationFn: (payload: CreateHackathonRequest) => hackathonsApi.create(payload),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      startEdit(created, 'registration');
      showToast('黑客松已创建，请继续配置报名表单；报名截止时间与海报在「基础信息」里设置', 'success');
    },
    onError: (err: unknown) => showToast(extractErrorMessage(err, '创建失败'), 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; section: EditableSection; payload: UpdateHackathonRequest }) =>
      hackathonsApi.update(id, payload),
    onSuccess: (updated, { id, section }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathons'] });
      queryClient.invalidateQueries({ queryKey: ['hackathon', id] });
      if (editingId !== id) return;
      const serverForm = hackathonToForm(updated as AdminHackathon);
      const otherDirtyLabels = EDITABLE_SECTIONS
        .filter((key) => key !== section && isSectionDirty(form, serverForm, key))
        .map((key) => SECTION_META[key].label);
      setSavedForm(serverForm);
      setForm((current) => mergeSectionForm(current, serverForm, section));
      showToast(
        otherDirtyLabels.length > 0
          ? `${SECTION_META[section].savedToastLabel}，未提交的「${otherDirtyLabels.join('、')}」草稿已保留`
          : SECTION_META[section].savedToastLabel,
        'success',
      );
    },
    onError: (err: unknown) => showToast(extractErrorMessage(err, '保存失败'), 'error'),
  });

  const cancelMutation = useApiMutation({
    mutationFn: (id: string) => hackathonsApi.update(id, { status: 'cancelled' }),
    successMessage: '黑客松已取消，报名与作品记录已保留',
    invalidateKeys: [['admin-hackathons'], ['hackathons']],
    onSuccess: (_, id) => {
      if (editingId === id) {
        setForm((current) => ({ ...current, status: 'cancelled' }));
        setSavedForm((current) => ({ ...current, status: 'cancelled' }));
      }
    },
  });

  // P1-2: 后台缺少删除入口, 管理员只能取消活动, 没法清理「建错了还没人报名」的活动。
  //
  // 注意后端守卫语义(不要改): 只要存在报名记录(含已取消)/ 队伍 / 作品,
  // DELETE 一律 400 —— 外键 onDelete: Cascade 会把报名行连同 answers 与
  // formSnapshot 一起清空, 报名数据零丢失优先于「活动删得掉」。
  // 所以这里把后端返回的中文原因原样透出, 而不是自己编一句「删除失败」。
  const deleteMutation = useApiMutation({
    mutationFn: (id: string) => hackathonsApi.delete(id),
    successMessage: '黑客松已删除',
    invalidateKeys: [['admin-hackathons'], ['hackathons']],
    // 关闭默认 toast(errorMessage: false), 下面 onError 用 extractErrorMessage
    // 拿后端原文(报名记录 / 队伍 / 作品 的具体阻断原因)。
    errorMessage: false,
    onError: (err: unknown) => {
      showToast(extractErrorMessage(err, '删除黑客松失败，请稍后重试'), 'error', 6000);
    },
  });

  function startCreate() {
    setEditingId(null);
    setIsCreating(true);
    setWorkspace('basic');
    setForm(emptyForm());
    setSavedForm(emptyForm());
    setPendingLeave(false);
  }

  function startEdit(hackathon: AdminHackathon, tab: Workspace = 'basic') {
    setEditingId(hackathon.id);
    setIsCreating(true);
    setWorkspace(tab);
    setPendingLeave(false);
    if (routeParams.id !== hackathon.id) navigate(`/admin/hackathons/${hackathon.id}`);
    setForm(hackathonToForm(hackathon));
    setSavedForm(hackathonToForm(hackathon));
  }

  function resetForm() {
    setEditingId(null);
    setIsCreating(false);
    setWorkspace('basic');
    setForm(emptyForm());
    setSavedForm(emptyForm());
    setPendingLeave(false);
    navigate('/admin/hackathons');
  }

  function validateBasicSection(state: HackathonFormState, effectiveSubmissionDeadline: string): string | null {
    if (!state.title.trim() || !state.description.trim()) {
      return '请填写标题和赛事介绍';
    }
    const start = new Date(state.startDate);
    const end = new Date(state.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
      return '请填写有效时间，结束时间必须晚于开始时间';
    }
    if (state.registerStartAt && new Date(state.registerStartAt) >= new Date(state.registerDeadline || state.endDate)) {
      return '报名开始时间必须早于报名截止时间';
    }
    if (state.registerDeadline && new Date(state.registerDeadline) > end) {
      return '报名截止时间不能晚于活动结束时间';
    }
    if (effectiveSubmissionDeadline && (new Date(effectiveSubmissionDeadline) < start || new Date(effectiveSubmissionDeadline) > end)) {
      return '作品提交截止时间必须位于活动周期内';
    }
    return null;
  }

  function validateRegistrationSection(state: HackathonFormState): string | null {
    if (state.registrationMode === 'external') {
      try {
        const url = new URL(state.registrationUrl.trim());
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error();
      } catch {
        return '外部报名需要填写有效的 http 或 https 链接';
      }
    }
    const fieldError = validateRegistrationFields(state.registrationFields);
    if (state.registrationMode === 'internal' && fieldError) {
      return fieldError;
    }
    return null;
  }

  function validateSubmissionSection(state: HackathonFormState, effectiveStartDate: string, effectiveEndDate: string): string | null {
    if (!state.submissionDeadline) return null;
    const start = new Date(effectiveStartDate);
    const end = new Date(effectiveEndDate);
    const deadline = new Date(state.submissionDeadline);
    if (Number.isNaN(deadline.getTime())) {
      return '请填写有效的作品提交截止时间';
    }
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && (deadline < start || deadline > end)) {
      return '作品提交截止时间必须位于活动周期内';
    }
    return null;
  }

  function discardSectionDraft(section: EditableSection) {
    setForm((current) => mergeSectionForm(current, savedForm, section));
    showToast(`已取消「${SECTION_META[section].label}」未保存修改`, 'info');
  }

  function handleSave(section: EditableSection) {
    if (imageBusy) return;
    if (editingId) {
      const errorMessage =
        section === 'basic'
          ? validateBasicSection(form, savedForm.submissionDeadline)
          : section === 'registration'
            ? validateRegistrationSection(form)
            : validateSubmissionSection(form, savedForm.startDate, savedForm.endDate);
      if (errorMessage) {
        showToast(errorMessage, 'error');
        return;
      }
      updateMutation.mutate({
        id: editingId,
        section,
        payload: buildSectionPayload(form, section),
      });
      return;
    }

    const basicError = validateBasicSection(form, form.submissionDeadline);
    if (basicError) {
      setWorkspace('basic');
      showToast(basicError, 'error');
      return;
    }
    const registrationError = validateRegistrationSection(form);
    if (registrationError) {
      setWorkspace('registration');
      showToast(registrationError, 'error');
      return;
    }
    const submissionError = validateSubmissionSection(form, form.startDate, form.endDate);
    if (submissionError) {
      setWorkspace('submission');
      showToast(submissionError, 'error');
      return;
    }
    createMutation.mutate(buildCreatePayload(form));
  }

  const dirtySections: Record<EditableSection, boolean> = {
    basic: isSectionDirty(form, savedForm, 'basic'),
    registration: isSectionDirty(form, savedForm, 'registration'),
    submission: isSectionDirty(form, savedForm, 'submission'),
  };
  const dirtySectionLabels = EDITABLE_SECTIONS
    .filter((key) => dirtySections[key])
    .map((key) => SECTION_META[key].label);
  const hasAnyUnsavedDraft = dirtySectionLabels.length > 0;
  const otherDirtyLabelsFor = (section: EditableSection) =>
    EDITABLE_SECTIONS
      .filter((key) => key !== section && dirtySections[key])
      .map((key) => SECTION_META[key].label);

  function handleHeaderToggle() {
    if (!isCreating) {
      startCreate();
      return;
    }
    if (hasAnyUnsavedDraft) {
      setPendingLeave(true);
      return;
    }
    resetForm();
  }

  const saving = imageBusy || createMutation.isPending || updateMutation.isPending;
  const isAudienceView = !isCreating && !editId && searchParams.get('view') === 'audience';
  const matchedLandscapeIndex = HACKATHON_POSTER_PRESETS.findIndex((preset) => preset.url === form.bannerUrl);
  const pairedPortraitPreset =
    matchedLandscapeIndex >= 0 ? HACKATHON_PORTRAIT_POSTER_PRESETS[matchedLandscapeIndex] : undefined;

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Hackathons"
        title="黑客松管理"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!isCreating && (
              <Link
                to={isAudienceView ? '/admin/hackathons' : '/admin/hackathons?view=audience'}
                className={ADMIN_OUTLINE_BUTTON_CLASS}
              >
                <Users className="w-4 h-4" />
                {isAudienceView ? '活动列表' : '报名库'}
              </Link>
            )}
            <button
              type="button"
              onClick={handleHeaderToggle}
              className={ADMIN_ACTION_BUTTON_CLASS}
            >
              {isCreating ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {isCreating ? '返回活动列表' : '新增黑客松'}
            </button>
          </div>
        }
      />

      {isCreating && (
        <section className={`${ADMIN_CARD_CLASS} mb-8`}>
          <div className="sticky top-16 z-10 rounded-t-2xl bg-neutral-0 px-5 pt-4 md:px-6 border-b border-neutral-200">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-neutral-900 line-clamp-2">{editingId ? `编辑 · ${savedForm.title || form.title}` : '新增黑客松'}</div>
                {editingId ? (
                  <div className="mt-2 flex flex-wrap gap-3 text-xs font-medium text-brand-700">
                    <Link to={`/admin/hackathons/${editingId}/people`} className="hover:underline">查看报名与邀请统计</Link>
                    <Link to={`/admin/hackathons/${editingId}/people?tab=submissions`} className="hover:underline">查看参赛作品</Link>
                    <Link to={`/admin/hackathons/${editingId}/people?tab=audience`} className="hover:underline">报名库</Link>
                  </div>
                ) : <p className="mt-1 text-xs text-neutral-500">先填写活动信息并创建，再配置报名、作品和邀请规则。</p>}
              </div>
              {workspace === 'basic' && <button type="submit" form="hackathon-basic-form" disabled={saving} className={ADMIN_ACTION_BUTTON_CLASS}><Save className="h-4 w-4" />{saving ? '保存中…' : editingId ? '保存基础信息' : '创建黑客松'}</button>}
            </div>
            <Tabs
              value={workspace}
              onChange={(key) => setWorkspace(key as Workspace)}
              ariaLabel="活动配置"
              idPrefix="admin-hackathon"
              items={WORKSPACES.map((item) => {
                const isDirtyTab =
                  Boolean(editingId) &&
                  (item.key === 'basic' || item.key === 'registration' || item.key === 'submission') &&
                  dirtySections[item.key];
                return {
                  ...item,
                  label: isDirtyTab ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span>{item.label}</span>
                      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-warning-500" />
                    </span>
                  ) : (
                    item.label
                  ),
                  disabled: (imageBusy && item.key !== workspace) || (!editingId && ['invitations', 'judges', 'announcements'].includes(item.key)),
                };
              })}
              className="flex gap-1 overflow-x-auto border-b border-neutral-200/80"
              itemClassName={(_, active) => `shrink-0 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors disabled:opacity-40 ${active ? 'border-brand-700 text-brand-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'}`}
            />
          </div>
          <div key={editingId || "new"} className="p-5 md:p-6">
            <TabPanel value={workspace} tabKey="basic" idPrefix="admin-hackathon">
              <form id="hackathon-basic-form" onSubmit={(event: FormEvent) => { event.preventDefault(); handleSave('basic'); }} className="space-y-5">
                {editingId && (
                  <SectionScopeNotice
                    section="basic"
                    dirty={dirtySections.basic}
                    otherDirtyLabels={otherDirtyLabelsFor('basic')}
                    saving={saving}
                    onDiscard={() => discardSectionDraft('basic')}
                  />
                )}
                <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
                  <AdminField label="标题" value={form.title} onChange={(title) => setForm((current) => ({ ...current, title }))} required />
                  <AdminSelect label="举办方式" value={form.eventFormat} onChange={(eventFormat) => setForm((current) => ({ ...current, eventFormat: eventFormat as typeof form.eventFormat }))} options={[{ value: '', label: '未设置（沿用地点）' }, { value: 'online', label: '线上' }, { value: 'offline', label: '线下' }, { value: 'hybrid', label: '线上 + 线下' }]} />
                  <AdminField label="地点" value={form.location} onChange={(location) => setForm((current) => ({ ...current, location }))} />
                  <AdminSelect label="流程状态" value={form.status} onChange={(status) => setForm((current) => ({ ...current, status: status as HackathonStatus }))} options={STATUS_OPTIONS.map((status) => ({ value: status, label: STATUS_LABELS[status] }))} />
                  <AdminSelect label="渠道" value={form.channel} onChange={(channel) => setForm((current) => ({ ...current, channel: channel as HackathonChannel }))} options={[{ value: 'open', label: '自由报名' }, { value: 'partner', label: '合作' }]} />
                </div>

                <div className="grid md:grid-cols-2 gap-4">
                  <AdminField label="开始时间" type="datetime-local" value={form.startDate} onChange={(startDate) => setForm((current) => ({ ...current, startDate }))} required />
                  <AdminField label="结束时间" type="datetime-local" value={form.endDate} onChange={(endDate) => setForm((current) => ({ ...current, endDate }))} required />
                  <AdminField label="报名开始（选填，留空立即开放）" type="datetime-local" value={form.registerStartAt} onChange={(registerStartAt) => setForm((current) => ({ ...current, registerStartAt }))} />
                  <AdminField label="报名截止（选填）" type="datetime-local" value={form.registerDeadline} onChange={(registerDeadline) => setForm((current) => ({ ...current, registerDeadline }))} />
                </div>
                <p className="text-xs text-neutral-500">输入时间按当前设备时区（{Intl.DateTimeFormat().resolvedOptions().timeZone}）保存，前台报名截止统一显示北京时间。活动开始、结束时间必填。报名截止留空时，报名开放至活动结束；作品截止在「作品设置」中配置。</p>
                {(() => {
                  const editing = editingId
                    ? results?.find((item) => item.id === editingId) ?? (detail.data?.id === editingId ? detail.data : undefined)
                    : undefined;
                  const warnings = configWarnings(
                    {
                      status: form.status,
                      startDate: form.startDate,
                      endDate: form.endDate,
                      registerDeadline: form.registerDeadline,
                      allowInvitations: editingId ? savedForm.allowInvitations : form.allowInvitations,
                      registrationCount: editing?._count?.registrations,
                    },
                    Date.now(),
                  );
                  if (warnings.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 space-y-1">
                      <div className="text-xs font-semibold text-amber-900">当前配置提示</div>
                      {warnings.map((warning) => (
                        <div key={warning} className="text-xs text-amber-800">
                          ⚠ {warning}
                          {warning === '邀请未开启' && editingId && '（在「邀请设置」页签开启）'}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <MarkdownEditor publicImages onBusyChange={setImageBusy} label="赛事介绍" value={form.description} onChange={(description) => setForm((current) => ({ ...current, description }))} required disabled={saving} />

                <div className="flex flex-wrap items-center gap-4 rounded-xl border border-neutral-200 p-4">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={form.isFeatured} onChange={(event) => setForm((current) => ({ ...current, isFeatured: event.target.checked }))} />
                    在首页精选展示
                  </label>
                  {form.isFeatured && <AdminField label="精选排序（数字越小越靠前）" type="number" value={String(form.featuredOrder)} onChange={(value) => setForm((current) => ({ ...current, featuredOrder: Math.max(0, Math.trunc(Number(value) || 0)) }))} />}
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" checked={form.published} onChange={(event) => setForm((current) => ({ ...current, published: event.target.checked }))} />
                    公开展示
                  </label>
                  {!form.published && (
                    <span className="text-xs text-amber-700">
                      已下架：公开列表、详情页、分享页与邀请链接都不再展示，报名接口返回「该活动已下架」。后台仍可管理。
                    </span>
                  )}
                </div>
                <AdminField label="活动简短介绍" value={form.tagline} onChange={(tagline) => setForm((current) => ({ ...current, tagline: tagline.slice(0, 120) }))} placeholder="用一句话介绍活动，最多 120 字" />

                <div className="rounded-xl border border-neutral-200/80 bg-neutral-0 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-neutral-900">
                        活动海报
                      </h4>
                      <p className="text-xs text-neutral-500 mt-0.5">
                        横版用于活动列表，竖版用于活动详情和邀请海报。
                      </p>
                    </div>
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <PosterSlotEditor
                      title="横版海报（16:10）"
                      fieldLabel="横版海报 URL (16:10)"
                      uploadLabel="上传横版海报"
                      previewAlt="横版活动海报预览"
                      key={`landscape-${editingId ?? "new"}`}
                      scope="hackathon-banner"
                      refId={editingId ?? undefined}
                      value={form.bannerUrl}
                      previewFrameClass="aspect-[16/10] h-28"
                      presets={HACKATHON_POSTER_PRESETS}
                      onChange={(bannerUrl) => setForm((current) => ({ ...current, bannerUrl }))}
                      onSelectPreset={(preset, index) => {
                        const matchedPortrait = HACKATHON_PORTRAIT_POSTER_PRESETS[index];
                        setForm((current) => ({
                          ...current,
                          bannerUrl: preset.url,
                          portraitBannerUrl:
                            !current.portraitBannerUrl && matchedPortrait
                              ? matchedPortrait.url
                              : current.portraitBannerUrl,
                        }));
                      }}
                      extraPresetAction={
                        pairedPortraitPreset && form.portraitBannerUrl !== pairedPortraitPreset.url ? (
                          <button
                            type="button"
                            onClick={() =>
                              setForm((current) => ({
                                ...current,
                                portraitBannerUrl: pairedPortraitPreset.url,
                              }))
                            }
                            className="px-2 py-0.5 rounded-full text-[11px] font-medium border border-brand-500 bg-brand-50 text-brand-900 hover:bg-brand-100 transition-colors"
                          >
                            同时匹配对应竖版
                          </button>
                        ) : null
                      }
                    />
                    <PosterSlotEditor
                      title="竖版海报（3:4）"
                      fieldLabel="竖版海报 URL (3:4)"
                      uploadLabel="上传竖版海报"
                      previewAlt="竖版活动海报预览"
                      key={`portrait-${editingId ?? "new"}`}
                      scope="hackathon-portrait-banner"
                      refId={editingId ?? undefined}
                      value={form.portraitBannerUrl}
                      previewFrameClass="aspect-[3/4] h-36"
                      presets={HACKATHON_PORTRAIT_POSTER_PRESETS}
                      onChange={(portraitBannerUrl) =>
                        setForm((current) => ({ ...current, portraitBannerUrl }))
                      }
                      onSelectPreset={(preset) =>
                        setForm((current) => ({ ...current, portraitBannerUrl: preset.url }))
                      }
                    />
                  </div>
                </div>

                <MarkdownEditor publicImages onBusyChange={setImageBusy} disabled={saving}
                  label="比赛规则" value={form.rules} onChange={(rules) => setForm((current) => ({ ...current, rules }))} />
                <MarkdownEditor publicImages onBusyChange={setImageBusy} disabled={saving}
                  label="奖项说明" value={form.prizes} onChange={(prizes) => setForm((current) => ({ ...current, prizes }))}
                  placeholder="可以用表格列出奖项、名额与奖励，或直接粘贴奖项海报" />
              </form>
            </TabPanel>
            <TabPanel value={workspace} tabKey="registration" idPrefix="admin-hackathon">
              <div className="space-y-6">
                {editingId && (
                  <SectionScopeNotice
                    section="registration"
                    dirty={dirtySections.registration}
                    otherDirtyLabels={otherDirtyLabelsFor('registration')}
                    saving={saving}
                    onDiscard={() => discardSectionDraft('registration')}
                  />
                )}
                {form.registrationMode === 'internal' && (
                  <p className="text-sm text-neutral-600">
                    开启邀请后，报名表会自动提供「推荐码（选填）」。邀请链接中的推荐码会自动带入。
                  </p>
                )}
                <RegistrationFormBuilder
                  mode={form.registrationMode}
                  fields={form.registrationFields}
                  registrationUrl={form.registrationUrl}
                  registrationLabel={form.registrationLabel}
                  saving={saving}
                  onModeChange={(registrationMode) => setForm((current) => ({ ...current, registrationMode }))}
                  onFieldsChange={(registrationFields) => setForm((current) => ({ ...current, registrationFields }))}
                  onUrlChange={(registrationUrl) => setForm((current) => ({ ...current, registrationUrl }))}
                  onLabelChange={(registrationLabel) => setForm((current) => ({ ...current, registrationLabel }))}
                  onSave={() => handleSave('registration')}
                />

              </div>
            </TabPanel>
            <TabPanel value={workspace} tabKey="submission" idPrefix="admin-hackathon">
              <div className="space-y-5">
                {editingId && (
                  <SectionScopeNotice
                    section="submission"
                    dirty={dirtySections.submission}
                    otherDirtyLabels={otherDirtyLabelsFor('submission')}
                    saving={saving}
                    onDiscard={() => discardSectionDraft('submission')}
                  />
                )}
                <SubmissionSettings
                  config={form.submissionConfig}
                  deadline={form.submissionDeadline}
                  requirements={form.submissionRequirements}
                  onBusyChange={setImageBusy}
                  saving={saving}
                  onConfigChange={(submissionConfig) => setForm((current) => ({ ...current, submissionConfig }))}
                  onDeadlineChange={(submissionDeadline) => setForm((current) => ({ ...current, submissionDeadline }))}
                  onRequirementsChange={(submissionRequirements) => setForm((current) => ({ ...current, submissionRequirements }))}
                  onSave={() => handleSave('submission')}
                />
              </div>
            </TabPanel>
            <TabPanel value={workspace} tabKey="announcements" idPrefix="admin-hackathon" keepMounted>
              {editingId && <AnnouncementsPanel
                key={editingId}
                active={workspace === 'announcements'}
                hackathonId={editingId}
                onBusyChange={setImageBusy}
              />}
            </TabPanel>
            <TabPanel value={workspace} tabKey="judges" idPrefix="admin-hackathon">
              {editingId ? (
                <div className="space-y-6">
                  <JudgesPanel hackathonId={editingId} onBusyChange={setImageBusy} />
                  <SponsorsPanel hackathonId={editingId} />
                </div>
              ) : (
                <p>请先保存基础信息</p>
              )}
            </TabPanel>

            <TabPanel value={workspace} tabKey="invitations" idPrefix="admin-hackathon">
              {editingId && savedForm.registrationMode === 'external' ? (
                <p className="text-sm text-neutral-600">外部报名无法同步报名结果。使用站内报名后可设置推荐码、邀请统计和积分奖励。</p>
              ) : editingId ? (
                <InvitationsPanel
                  onBusyChange={setImageBusy}
                  hackathonId={editingId}
                  hackathonTitle={savedForm.title || form.title}
                  allowInvitations={form.allowInvitations}
                  inviteRewardEnabled={form.inviteRewardEnabled}
                  inviteRewardPoints={form.inviteRewardPoints}
                  inviteRewardText={form.inviteRewardText}
                  inviteRewardMaxCount={
                    form.inviteRewardMaxCount.trim() ? Number(form.inviteRewardMaxCount) || 0 : null
                  }
                  onConfigSaved={(updated) => {
                    const patch = {
                      allowInvitations: Boolean(updated.allowInvitations),
                      inviteRewardEnabled: Boolean(updated.inviteRewardEnabled),
                      inviteRewardPoints: updated.inviteRewardPoints ?? 0,
                      inviteRewardText: updated.inviteRewardText ?? '',
                      inviteRewardMaxCount: updated.inviteRewardMaxCount == null ? '' : String(updated.inviteRewardMaxCount),
                    };
                    setForm((current) => ({ ...current, ...patch }));
                    setSavedForm((current) => ({ ...current, ...patch }));
                  }}
                />
              ) : (
                <p>请先保存基础信息</p>
              )}
            </TabPanel>
          </div>
        </section>
      )}

      {editId && detail.isError && editingId !== editId && (
        <QueryErrorState error={detail.error} onRetry={detail.refetch} title="加载活动配置失败" />
      )}

      {!isCreating && isAudienceView && <AudiencePanel />}

      {!isCreating && !isAudienceView && <AdminPanel title={search ? '活动搜索结果' : '全部黑客松'} subtitle="点击活动标题编辑配置，或直接查看报名、邀请统计和参赛作品。">
        <form className="mb-5 flex max-w-xl items-center gap-2" onSubmit={e => {
          e.preventDefault(); setSearch(searchInput.trim()); setPage(1);
        }}>
          <input aria-label="搜索活动" className={ADMIN_INPUT_CLASS} value={searchInput} maxLength={200}
            placeholder="活动标题、介绍或地点" onChange={e => setSearchInput(e.target.value)} />
          <button type="submit" className={ADMIN_OUTLINE_BUTTON_CLASS}>搜索</button>
          {(searchInput || search) && <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS}
            onClick={() => { setSearch(''); setSearchInput(''); setPage(1); }}>重置</button>}
        </form>
        {isError ? (
          <QueryErrorState
            error={error}
            onRetry={refetch}
            title="加载黑客松列表失败"
            className="border-0 py-10"
          />
        ) : isLoading ? <div className="p-12 text-center text-sm text-neutral-500">加载中...</div> : hackathons?.length ? (
          <div role="table" aria-label="黑客松列表" className="overflow-x-auto -mx-5 md:-mx-6 px-5 md:px-6">
            <div role="row" className="min-w-[760px] grid grid-cols-12 gap-4 px-3 py-3 rounded-t-xl bg-neutral-50 border-y border-neutral-200/80 text-xs font-semibold text-neutral-500">
              <div role="columnheader" className="col-span-3">标题</div>
              <div role="columnheader" className="col-span-2">渠道</div>
              <div role="columnheader" className="col-span-2">状态</div>
              <div role="columnheader" className="col-span-2">时间</div>
              <div role="columnheader" className="col-span-2">邀请设置</div>
              <div role="columnheader" className="col-span-1 text-right">操作</div>
            </div>
            {hackathons.map((hackathon) => (
              <div key={hackathon.id} role="row" className="min-w-[760px] grid grid-cols-12 gap-4 px-3 py-4 items-center text-sm border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50/80 transition-colors">
                <div role="cell" title={hackathon.title} className="col-span-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => startEdit(hackathon)}
                    className="font-semibold text-neutral-900 truncate hover:text-brand-700 hover:underline underline-offset-2 text-left w-full"
                  >
                    {hackathon.title}
                  </button>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-xs">
                    {([
                      ['', '报名人员'],
                      ['?tab=invitations', '邀请统计'],
                      ['?tab=submissions', '参赛作品'],
                      ['?tab=audience', '报名库'],
                    ] as const).map(([query, label]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => navigate(`/admin/hackathons/${hackathon.id}/people${query}`)}
                        className="font-medium text-brand-700 hover:text-brand-800 hover:underline underline-offset-2"
                      >
                        {label}{!query && typeof hackathon._count?.registrations === 'number' && ` (${hackathon._count.registrations})`}
                      </button>
                    ))}
                    <a
                      href={`/hackathons/${hackathon.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-neutral-500 hover:text-neutral-700 hover:underline underline-offset-2"
                    >
                      公开页 ↗
                    </a>
                  </div>
                  {(() => {
                    // 「邀请未开启」在邀请列已经显式写着，这里只提示错配类的两条，避免噪音
                    const warnings = configWarnings(
                      {
                        status: hackathon.status,
                        startDate: hackathon.startDate,
                        endDate: hackathon.endDate,
                        registerDeadline: hackathon.registerDeadline,
                        allowInvitations: true,
                        registrationCount: hackathon._count?.registrations,
                      },
                      Date.now(),
                    );
                    if (warnings.length === 0) return null;
                    return (
                      <div className="mt-1.5 space-y-0.5">
                        {warnings.map((warning) => (
                          <div key={warning} className="text-[11px] font-medium text-amber-700">
                            ⚠ {warning}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
                <div role="cell" className="col-span-2 whitespace-nowrap"><HackathonChannelBadge channel={hackathon.channel} /></div>
                <div role="cell" className="col-span-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <HackathonStatusBadge status={hackathon.status} />
                    {hackathon.published === false && (
                      <span
                        title="公开列表、详情页、分享页与邀请链接均不再展示；报名接口拒绝"
                        className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800"
                      >
                        已下架
                      </span>
                    )}
                    {(() => {
                      const regWindow = registrationWindow(
                        { status: hackathon.status, registerStartAt: hackathon.registerStartAt, registerDeadline: hackathon.registerDeadline },
                        Date.now(),
                      );
                      const tone = regWindow.tone === 'ok'
                        ? 'bg-emerald-50 text-emerald-700'
                        : regWindow.tone === 'warn'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-neutral-100 text-neutral-600';
                      return (
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
                          {regWindow.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>
                <div role="cell" className="col-span-2 text-xs text-neutral-600 tabular-nums">{new Date(hackathon.startDate).toLocaleDateString('zh-CN')} - {new Date(hackathon.endDate).toLocaleDateString('zh-CN')}</div>
                <div role="cell" className="col-span-2">
                  {hackathon.allowInvitations ? (
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${hackathon.inviteRewardEnabled ? 'bg-brand-50 text-brand-900' : 'bg-neutral-100 text-neutral-700'}`}>
                      {hackathon.inviteRewardEnabled ? `邀请有奖 +${hackathon.inviteRewardPoints ?? 0}` : '允许邀请'}
                    </span>
                  ) : (
                    <span className="text-xs text-neutral-500">未开启</span>
                  )}
                </div>
                <div role="cell" className="col-span-1 flex justify-end gap-1">
                  {hackathon.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => setPendingCancel(hackathon)}
                      className="p-2 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-danger-700 hover:bg-danger-100 transition-colors"
                      title="取消活动"
                      aria-label={`取消活动 ${hackathon.title}`}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPendingDelete(hackathon)}
                    className="p-2 min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-danger-700 hover:bg-danger-100 transition-colors"
                    title="删除活动"
                    aria-label={`删除活动 ${hackathon.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : <div className="p-16 text-center text-sm text-neutral-500">{search ? '未找到匹配活动' : '暂无黑客松'}</div>}
        {(hasNext || page > 1) && <div className="mt-4 flex items-center justify-end gap-3 text-xs">
          <span>第 {page} 页</span>
          <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} disabled={page === 1 || isLoading}
            onClick={() => setPage(page - 1)}>上一页</button>
          <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} disabled={!hasNext || isLoading}
            onClick={() => setPage(page + 1)}>下一页</button>
        </div>}
      </AdminPanel>}

      <ConfirmDialog
        open={pendingLeave}
        onClose={() => setPendingLeave(false)}
        onConfirm={() => {
          resetForm();
        }}
        title="放弃未保存修改并返回列表？"
        description={
          dirtySectionLabels.length > 0
            ? `以下栏目存在未保存草稿：${dirtySectionLabels.join('、')}。离开后这些改动不会写入服务器，将直接丢弃。`
            : '当前存在未保存草稿，离开后不会写入服务器。'
        }
        variant="warning"
        cancelText="继续编辑"
        confirmText="放弃并返回"
      />

      <ConfirmDialog
        open={!!pendingCancel}
        onClose={() => setPendingCancel(null)}
        onConfirm={async () => { if (pendingCancel) await cancelMutation.mutateAsync(pendingCancel.id); }}
        title="确认取消该黑客松?"
        description={pendingCancel ? `「${pendingCancel.title}」将标记为已取消，不再开放参与；报名和作品记录会保留供查询。` : ''}
        variant="warning"
        confirmText="确认取消"
      />

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          try {
            await deleteMutation.mutateAsync(id);
          } catch {
            // 后端 400(存在报名/队伍/作品)的原因已由 onError toast 原样透出,
            // 这里吞掉异常让弹层正常关闭, 避免卡在一个没法确认的 loading 弹窗上。
          }
        }}
        title="确认删除该黑客松?"
        description={
          pendingDelete
            ? `「${pendingDelete.title}」将被永久删除且不可恢复。若该活动已有报名记录、队伍或作品，系统会拒绝删除 —— 那种情况请改用「取消活动」下架。`
            : ''
        }
        variant="danger"
        confirmText="确认删除"
      />
    </div>
  );
}
