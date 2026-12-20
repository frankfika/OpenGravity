import { MarkdownEditor } from '../../components/MarkdownEditor';
import { MarkdownContent } from '../../components/MarkdownContent';
import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Clock3, Edit3, FileCheck2, Plus } from 'lucide-react';
import type {
  HackathonStatus,
  HackathonSubmissionConfig,
  SubmissionStatus,
} from '@secondplanet/shared-types';
import { useAuthStore } from '../../stores/authStore';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useToast } from '../../components/auth/Toast';
import { QueryErrorState } from '../../components/QueryErrorState';
import { Drawer } from '../../components/ui/Drawer';
import { Button } from '../../components/ui/Button';
import { extractErrorMessage } from '../../lib/apiError';
import { participantApi, type ParticipantSubmission, type SubmissionPayload } from './participantApi';
import { ExplainerSubmissionImport } from './ExplainerSubmissionImport';

const SUBMISSION_STATUS_META: Record<SubmissionStatus, { label: string; className: string }> = {
  draft: { label: '草稿 · 未正式提交', className: 'bg-neutral-200 text-neutral-700' },
  submitted: { label: '已提交', className: 'bg-brand-100 text-brand-900' },
  under_review: { label: '评审中', className: 'bg-info-100 text-info-700' },
  shortlisted: { label: '入围', className: 'bg-success-100 text-success-700' },
  winner: { label: '获奖', className: 'bg-cert-100 text-cert-700' },
  rejected: { label: '未通过', className: 'bg-danger-100 text-danger-700' },
};

export function SubmissionSection({
  hackathonId,
  deadline,
  submissionConfig,
  activityStatus,
}: {
  hackathonId: string;
  deadline: string | Date;
  submissionConfig?: HackathonSubmissionConfig | null;
  activityStatus?: HackathonStatus;
}) {
  const userId = useAuthStore((state) => state.user?.id);
  const [editor, setEditor] = useState<ParticipantSubmission | 'new' | null>(null);

  const {
    data: submissions = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hackathon-submissions', hackathonId, userId],
    queryFn: () => participantApi.getMySubmissions(hackathonId),
  });
  const invalidateKeys = [
    ['hackathons', 'my-registrations'],
    ['hackathon-submissions', hackathonId],
    ['hackathon', hackathonId],
  ];
  const { showToast } = useToast();
  const savingRef = useRef(false);
  const saveMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id?: string; payload: SubmissionPayload }) =>
      id
        ? participantApi.updateSubmission(hackathonId, id, payload)
        : participantApi.createSubmission(hackathonId, payload),
    invalidateKeys,
    onSuccess: (_, { payload }) => {
      showToast(payload.status === 'submitted' ? '作品已提交参赛' : '草稿已保存', 'success');
      setEditor(null);
    },
    onSettled: () => {
      savingRef.current = false;
    },
  });
  const closed = Date.now() > new Date(deadline).getTime();
  const disabled =
    submissionConfig?.enabled === false ||
    activityStatus === 'cancelled' ||
    activityStatus === 'finished' ||
    activityStatus === 'judging';
  const canEdit = !closed && !disabled;
  const deadlineLabel = new Date(deadline).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const save = (id: string | undefined, payload: SubmissionPayload) => {
    if (savingRef.current || !canEdit) return;
    savingRef.current = true;
    saveMutation.mutate({ id, payload });
  };

  const download = async (submissionId: string, index: number) => {
    try {
      const { downloadUrl } = await participantApi.getSubmissionAttachmentUrl(
        hackathonId,
        submissionId,
        index,
      );
      openDownload(downloadUrl);
    } catch (error) {
      showToast(extractErrorMessage(error), 'error');
    }
  };

  return (
    <section aria-labelledby="submission-section-title" className="space-y-3 sm:space-y-5">
      <h2 id="submission-section-title" className="sr-only">
        参赛作品
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs sm:text-sm text-neutral-600">
          <Clock3 size={16} aria-hidden="true" />
          {disabled ? (
            '作品提交已关闭，已有作品可继续查看。'
          ) : closed ? (
            '提交已截止，作品现为只读状态。'
          ) : (
            <span>
              作品提交截止 · {deadlineLabel}
              <span className="block sm:inline text-xs text-neutral-500">（北京时间）</span>
            </span>
          )}
        </p>
        {canEdit && submissions.length > 0 && !isLoading && !isError && (
          <Button
            size="sm"
            leftIcon={<Plus size={15} aria-hidden="true" />}
            variant="ghost"
            onClick={() => setEditor('new')}
          >
            新建作品
          </Button>
        )}
      </div>
      <div>
        {isLoading ? (
          <p className="text-sm text-neutral-600">加载作品中…</p>
        ) : isError ? (
          <QueryErrorState error={error} onRetry={refetch} title="作品加载失败" />
        ) : submissions.length === 0 ? (
          <div className="rounded-2xl bg-neutral-50 p-8 text-center">
            <FileCheck2 className="mx-auto mb-3 w-6 h-6 text-brand-900" />
            <p className="text-sm text-neutral-600">还没有参赛作品。</p>
            {canEdit && (
              <Button
                className="mt-4"
                leftIcon={<Plus size={16} aria-hidden="true" />}
                onClick={() => setEditor('new')}
              >
                新建作品
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((submission) => {
              const statusMeta = SUBMISSION_STATUS_META[submission.status] ?? {
                label: submission.status,
                className: 'bg-neutral-200 text-neutral-700',
              };
              const isSubmissionEditable = submission.status === 'draft' || submission.status === 'submitted';
              return (
                <article
                  key={submission.id}
                  className="rounded-2xl bg-neutral-50 p-4 sm:p-6 [overflow-wrap:anywhere]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-lg sm:text-xl font-semibold tracking-tight text-neutral-900">
                        {submission.title}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    {canEdit && isSubmissionEditable && (
                      <Button
                        size="sm"
                        leftIcon={<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />}
                        variant={submission.status === 'draft' ? 'primary' : 'secondary'}
                        onClick={() => setEditor(submission)}
                      >
                        {submission.status === 'draft' ? '继续编辑并提交' : '编辑作品'}
                      </Button>
                    )}
                  </div>
                  <div className="mt-3"><MarkdownContent>{submission.description}</MarkdownContent></div>
                  {submission.feedback && <section className="mt-4 border-t border-neutral-200 pt-3">
                    <h4 className="text-sm font-semibold mb-2">评审反馈</h4>
                    <MarkdownContent>{submission.feedback}</MarkdownContent>
                  </section>}
                  <SubmissionLinks submission={submission} />
                  {!!submission.attachments?.length && (
                    <ul className="mt-4 rounded-xl border border-neutral-200 divide-y divide-neutral-200 bg-neutral-0">
                      {submission.attachments?.map((file, index) => (
                        <li
                          key={file.key}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <span className="truncate">{file.name}</span>
                          <button
                            type="button"
                            onClick={() => download(submission.id, index)}
                            className="shrink-0 font-semibold text-brand-900 underline underline-offset-2"
                          >
                            下载附件
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
      <Drawer
        open={!!editor && canEdit}
        onClose={() => setEditor(null)}
        title={editor === 'new' ? '新建参赛作品' : '编辑作品'}
        width={640}
      >
        {editor && canEdit && (
          <SubmissionEditor
            key={editor === 'new' ? 'new' : editor.id}
            submission={editor === 'new' ? null : editor}
            saving={saveMutation.isPending}
            onSave={save}
            config={submissionConfig}
            onDownload={download}
          />
        )}
      </Drawer>
    </section>
  );
}

function SubmissionEditor({ submission, saving, onSave, onDownload, config }: {
  submission: ParticipantSubmission | null;
  saving: boolean;
  onSave: (id: string | undefined, payload: SubmissionPayload) => void;
  onDownload: (submissionId: string, index: number) => void;
  config?: HackathonSubmissionConfig | null;
}) {
  const [editorBusy, setEditorBusy] = useState(false);
  const [explainerBusy, setExplainerBusy] = useState(false);
  const importing = editorBusy || explainerBusy;
  const [title, setTitle] = useState(submission?.title ?? '');
  const [description, setDescription] = useState(submission?.description ?? '');
  const [demoUrl, setDemoUrl] = useState(submission?.demoUrl ?? '');
  const [repoUrl, setRepoUrl] = useState(submission?.repoUrl ?? '');
  const [videoUrl, setVideoUrl] = useState(submission?.videoUrl ?? '');
  const [materialsUrl, setMaterialsUrl] = useState(submission?.materialsUrl ?? '');
  const [materialsAccessCode, setMaterialsAccessCode] = useState(submission?.materialsAccessCode ?? '');
  const hasLegacyAttachments = Boolean(submission?.attachments?.length);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const urlFields = [
    { key: 'demoUrl', configKey: 'demoUrl', label: '演示地址', value: demoUrl, setValue: setDemoUrl },
    { key: 'repoUrl', configKey: 'repoUrl', label: '代码仓库', value: repoUrl, setValue: setRepoUrl },
    { key: 'videoUrl', configKey: 'videoUrl', label: '视频地址', value: videoUrl, setValue: setVideoUrl },
    { key: 'materialsUrl', configKey: 'attachments', label: '网盘共享链接', value: materialsUrl, setValue: setMaterialsUrl },
  ] as const;
  const save = (status: 'draft' | 'submitted') => {
    if (saving || importing) return;
    const errors: Record<string, string> = {};
    if (!title.trim()) errors.title = '请填写作品标题';
    if (!description.trim()) errors.description = '请填写作品介绍';
    for (const field of urlFields) {
      if (config?.fields[field.configKey]?.enabled === false) continue;
      const value = field.value.trim();
      if (status === 'submitted' && config?.fields[field.configKey]?.required && !value && !(field.key === 'materialsUrl' && hasLegacyAttachments)) {
        errors[field.key] = `请填写${field.label}`;
      } else if (value) {
        try {
          const url = new URL(value);
          if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        } catch {
          errors[field.key] = `${field.label}须为完整的 http:// 或 https:// 链接`;
        }
      }
    }
    if (config?.fields.attachments?.enabled !== false && materialsAccessCode.trim().length > 100) {
      errors.materialsAccessCode = '提取码最多填写 100 个字符';
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    onSave(submission?.id, {
      title: title.trim(),
      description: description.trim(),
      ...Object.fromEntries(urlFields
        .filter(field => config?.fields[field.configKey]?.enabled !== false)
        .map(field => [field.key, field.value.trim() || null])),
      ...(config?.fields.attachments?.enabled !== false ? { materialsAccessCode: materialsAccessCode.trim() || null } : {}),
      status,
    });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save('submitted');
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5 p-5">
      {!submission && (
        <ExplainerSubmissionImport
          hasContent={!!(title.trim() || description.trim())}
          maxLength={5000}
          disabled={saving || editorBusy}
          onBusyChange={setExplainerBusy}
          onImport={({ title: nextTitle, description: nextDescription }) => {
            setTitle(nextTitle);
            setDescription(nextDescription);
            setFieldErrors((e) => ({ ...e, title: undefined, description: undefined }));
          }}
        />
      )}
      <EditorInput label="作品标题" required value={title} onChange={(value) => { setTitle(value); setFieldErrors((e) => ({ ...e, title: undefined })); }} maxLength={120} error={fieldErrors.title} />
      <MarkdownEditor onBusyChange={setEditorBusy} label="作品介绍" required maxLength={5000} value={description} disabled={saving}
        error={fieldErrors.description} onChange={(value) => {
          setDescription(value);
          setFieldErrors((e) => ({ ...e, description: undefined }));
        }} />
      {urlFields.filter(field => field.key !== 'materialsUrl' && config?.fields[field.configKey]?.enabled !== false).map(field => (
        <EditorInput key={field.key} label={field.label} type="url" value={field.value}
          onChange={field.setValue} required={config?.fields[field.configKey]?.required}
          error={fieldErrors[field.key]} placeholder="https://…" />
      ))}
      {config?.fields.attachments?.enabled !== false && (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-neutral-600">
            请先将作品资料上传到网盘，再填写可访问的共享链接。请确认分享权限，并让链接有效期覆盖评审结束时间；如有提取码，请一并填写。
          </p>
          <EditorInput label="网盘共享链接" type="url" value={materialsUrl}
            onChange={setMaterialsUrl} required={config?.fields.attachments?.required && !hasLegacyAttachments}
            error={fieldErrors.materialsUrl} placeholder="https://…" />
          <EditorInput label="提取码（如有）" value={materialsAccessCode}
            onChange={setMaterialsAccessCode} maxLength={100} error={fieldErrors.materialsAccessCode} />
        </div>
      )}
      {hasLegacyAttachments && (
        <div className="rounded-xl border border-neutral-200 p-3 space-y-2">
          <p className="text-xs font-semibold text-neutral-800">历史附件</p>
          {submission?.attachments?.map((file, index) => (
            <button key={file.key} type="button" onClick={() => onDownload(submission.id, index)}
              className="block text-xs text-brand-900 underline underline-offset-2">
              下载 {file.name}
            </button>
          ))}
        </div>
      )}
      <div className="sticky bottom-0 border-t border-neutral-200 bg-neutral-0 py-3 flex gap-3">
        {submission?.status !== 'submitted' && (
          <Button type="button" variant="secondary" fullWidth disabled={saving || importing} onClick={() => save('draft')}>保存草稿</Button>
        )}
        <Button type="submit" fullWidth disabled={importing} isLoading={saving}>{submission?.status === 'submitted' ? '保存修改' : '提交作品'}</Button>
      </div>
    </form>
  );
}

function EditorInput({ label, value, onChange, error, ...props }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean; maxLength?: number; placeholder?: string; error?: string }) {
  const errorId = `${label}-error`;
  return (
    <label className="block text-xs font-semibold text-neutral-800">{label}{props.required && ' *'}
      <input {...props} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={!!error} aria-describedby={error ? errorId : undefined} className="mt-2 w-full rounded-xl border border-neutral-300 bg-neutral-0 px-3.5 py-2.5 text-sm font-normal outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 aria-[invalid=true]:border-danger-500" />
      {error && <span id={errorId} role="alert" className="mt-1 block text-xs font-normal text-danger-700">{error}</span>}
    </label>
  );
}

function SubmissionLinks({ submission }: { submission: ParticipantSubmission }) {
  const links = [
    ['演示', submission.demoUrl],
    ['代码', submission.repoUrl],
    ['视频', submission.videoUrl],
    ['网盘资料', submission.materialsUrl],
  ].filter((item): item is [string, string] => !!item[1]);
  if (!links.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {submission.materialsUrl && submission.materialsAccessCode && (
        <span className="inline-flex items-center text-xs text-neutral-700">提取码：<code className="ml-1 font-mono select-all">{submission.materialsAccessCode}</code></span>
      )}
      {links.map(([label, url]) => <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-semibold text-neutral-800 hover:border-brand-500 hover:text-brand-900 transition-colors">{label}<ArrowUpRight className="w-3 h-3" /></a>)}
    </div>
  );
}

function openDownload(url: string) {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.click();
}
