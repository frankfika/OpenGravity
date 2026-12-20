import { useEffect, useState } from 'react';
import { useBlocker } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { ExplainerTransfer } from './ExplainerTransfer';
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  topicSubmission,
  type TopicQuestion,
  type TopicSubmission,
  type TopicSummary,
  type TopicWork,
} from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { topicsApi } from '../../lib/topicsApi';
import { WorkSceneReader } from './WorkSceneReader';
import {
  WORK_STATUS_META,
  buildSubmissionPayload,
  createNewDraft,
  createRevisionDraft,
  getApiErrorMessage,
  getHttpStatus,
  inputStyle,
  type WorkDraft,
} from './topicWorkUtils';

interface WorkComposerProps {
  topic: TopicSummary;
  initialDraft: WorkDraft;
  defaultByline: string;
  myWorks: TopicWork[];
  dirty: boolean;
  onEdit: () => void;
  questions: TopicQuestion[];
  questionsError: boolean;
  latestMyWork?: TopicWork;
  onSubmitted: (work: TopicWork) => void;
  onRefreshMine: () => void;
  onClose: () => void;
}

export function WorkComposer({
  topic,
  initialDraft,
  defaultByline,
  myWorks,
  dirty,
  onEdit,
  questions,
  questionsError,
  latestMyWork,
  onSubmitted,
  onRefreshMine,
  onClose,
}: WorkComposerProps) {
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const [imported, setImported] = useState(false);
  const [draft, setDraft] = useState<WorkDraft>(initialDraft);
  const [preview, setPreview] = useState<TopicSubmission | null>(null);
  const [confirmedPublic, setConfirmedPublic] = useState(false);
  const [receipt, setReceipt] = useState<TopicWork | null>(null);
  const [manualNumber, setManualNumber] = useState('');
  const [manualNumberError, setManualNumberError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: (payload: TopicSubmission) => topicsApi.submitWork(topic.key, payload),
    retry: false,
    onSuccess: (work) => {
      setReceipt(work);
      setPreview(null);
      setConfirmedPublic(false);
      onSubmitted(work);
    },
    onError: (error) => {
      if (getHttpStatus(error) === 409) {
        onRefreshMine();
      }
    },
  });

  function updateDraft(updater: (prev: WorkDraft) => WorkDraft) {
    onEdit();
    setDraft(prev => ({
      ...updater(prev),
      requestId: crypto.randomUUID(),
    }));
    setValidationError(null);
    if (submit.isError) submit.reset();
  }

  function updateScene(index: number, field: 'heading' | 'text', value: string) {
    updateDraft(prev => ({
      ...prev,
      scenes: prev.scenes.map((scene, idx) => (idx === index ? { ...scene, [field]: value } : scene)),
    }));
  }

  function addScene() {
    if (draft.scenes.length >= 20) return;
    updateDraft(prev => ({
      ...prev,
      scenes: [...prev.scenes, { heading: '', text: '' }],
    }));
  }

  function removeScene(index: number) {
    if (draft.scenes.length <= 1) return;
    updateDraft(prev => ({
      ...prev,
      scenes: prev.scenes.filter((_, idx) => idx !== index),
    }));
  }

  function moveScene(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= draft.scenes.length) return;
    updateDraft(prev => {
      const next = [...prev.scenes];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return { ...prev, scenes: next };
    });
  }

  function toggleQuestion(num: number) {
    updateDraft(prev => {
      const exists = prev.questionNumbers.includes(num);
      if (exists) {
        return { ...prev, questionNumbers: prev.questionNumbers.filter(n => n !== num) };
      }
      if (prev.questionNumbers.length >= 20) return prev;
      return { ...prev, questionNumbers: [...prev.questionNumbers, num] };
    });
  }

  function addManualQuestion() {
    const parsed = Number(manualNumber.trim());
    if (!Number.isInteger(parsed) || parsed <= 0 || !Number.isSafeInteger(parsed)) {
      setManualNumberError('请输入正整数问题编号。');
      return;
    }
    if (draft.questionNumbers.includes(parsed)) {
      setManualNumber('');
      setManualNumberError(null);
      return;
    }
    if (draft.questionNumbers.length >= 20) {
      setManualNumberError('最多关联 20 个问题。');
      return;
    }
    updateDraft(prev => ({
      ...prev,
      questionNumbers: [...prev.questionNumbers, parsed],
    }));
    setManualNumber('');
    setManualNumberError(null);
  }

  function enterPreview() {
    const candidate = buildSubmissionPayload(draft);
    const parsed = topicSubmission.safeParse(candidate);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      if (firstIssue?.path[0] === 'title') {
        setValidationError('请填写 1–120 字的作品标题。');
      } else if (firstIssue?.path[0] === 'byline') {
        setValidationError('请填写 1–60 字的公开署名。');
      } else if (firstIssue?.path[0] === 'scenes') {
        setValidationError('请至少填写 1 页完整场景（每页需含小标题 1–100 字与纯文本正文 1–2000 字）。');
      } else {
        setValidationError('请检查投稿内容是否符合格式要求。');
      }
      return;
    }
    setValidationError(null);
    submit.reset();
    setConfirmedPublic(false);
    setPreview(parsed.data);
  }

  function backToEdit() {
    setPreview(null);
    setConfirmedPublic(false);
    submit.reset();
  }

  function syncBaseVersion(nextVersion: number) {
    setDraft(prev => ({
      ...prev,
      baseVersion: nextVersion,
      requestId: crypto.randomUUID(),
    }));
    setPreview(null);
    setConfirmedPublic(false);
    submit.reset();
  }

  function startContinueFromReceipt(work: TopicWork) {
    setImported(false);
    setDraft(createRevisionDraft(work));
    setReceipt(null);
    setPreview(null);
    setConfirmedPublic(false);
    setValidationError(null);
    submit.reset();
  }

  function startFreshWork() {
    setImported(false);
    setDraft(createNewDraft(defaultByline));
    setReceipt(null);
    setPreview(null);
    setConfirmedPublic(false);
    setValidationError(null);
    submit.reset();
  }

  const questionMap = new Map(questions.map(q => [q.number, q]));
  const extraLinkedNumbers = draft.questionNumbers.filter(num => !questionMap.has(num));
  const submitStatus = getHttpStatus(submit.error);
  const isConflict = submit.isError && submitStatus === 409;
  const serverMessage = getApiErrorMessage(submit.error);
  const newerVersion =
    latestMyWork && latestMyWork.workId === draft.workId && latestMyWork.version > draft.baseVersion
      ? latestMyWork.version
      : null;

  const headingLabel = receipt
    ? '投稿回执'
    : preview
      ? '预览投稿并确认公开'
      : draft.mode === 'revise'
        ? `继续修改作品（基于 v${draft.baseVersion}）`
        : draft.mode === 'remix'
          ? '基于已发布版本改编作品'
          : '投稿新作品';

  return (
    <section
      aria-labelledby="work-composer-heading"
      className="og-tile p-5 sm:p-6"
    >
      <ConfirmDialog open={blocker.state === 'blocked'} title="离开编辑区？"
        description="未送审的修改会丢失。" confirmText="放弃修改并离开"
        onClose={() => blocker.reset?.()} onConfirm={() => blocker.proceed?.()} />
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 pb-4">
        <div className="min-w-0">
          <h3 id="work-composer-heading" className="text-lg font-semibold text-neutral-900">
            {headingLabel}
          </h3>
          <p className="mt-1 text-xs text-neutral-600">
            作品为纯文本多页内容，可自由分享，不会自动创建 Scion 问题（Issue）。
          </p>
        </div>
        <Button variant="ghost" size="sm" disabled={submit.isPending} onClick={onClose}>
          收起编辑区
        </Button>
      </div>

      {receipt ? (
        <div role="status" className="mt-4 space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${WORK_STATUS_META[receipt.status].badgeClass}`}
              >
                {WORK_STATUS_META[receipt.status].label}
              </span>
              <span className="text-xs text-neutral-600">版本 v{receipt.version}</span>
              <span className="text-xs text-neutral-500">作品编号 {receipt.workId.slice(0, 8)}</span>
            </div>
            <p className="mt-2 break-words text-base font-semibold text-neutral-900">{receipt.title}</p>
            <p className="mt-1 text-sm text-neutral-700">署名：{receipt.byline}</p>
            <p className="mt-1 text-xs text-neutral-600">{WORK_STATUS_META[receipt.status].description}</p>
            {receipt.derivedFrom && (
              <p className="mt-2 text-xs text-neutral-600">
                改编来源：{receipt.sourceByline ?? '原作者'}（v{receipt.derivedFrom.version}）
              </p>
            )}
            <p className="mt-1 text-xs text-neutral-600">
              {receipt.questionNumbers.length > 0
                ? `已关联问题：${receipt.questionNumbers.map(n => `#${n}`).join('、')}`
                : '未关联问题（独立分享）'}
            </p>
            {receipt.reviewNote && (
              <p className="mt-2 rounded-lg bg-warning-100 px-3 py-2 text-xs text-warning-700">
                审核说明：{receipt.reviewNote}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => startContinueFromReceipt(receipt)}>
              继续修改此作品
            </Button>
            <Button variant="secondary" onClick={startFreshWork}>
              投稿新作品
            </Button>
            <Button variant="ghost" onClick={onClose}>
              返回作品区
            </Button>
          </div>
        </div>
      ) : preview ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm">
            <p className="break-words text-base font-semibold text-neutral-900">{preview.title}</p>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
              <span>投稿话题「{topic.name}」</span>
              <span>署名：{preview.byline}</span>
              <span>{preview.baseVersion === 0 ? '首次投稿' : `基于 v${preview.baseVersion} 修订`}</span>
              <span>{preview.allowRemix ? '允许他人基于发布版本改编' : '不开放改编'}</span>
            </div>
            {preview.derivedFrom && (
              <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-700">
                保留署名来源：改编自 {draft.sourceByline ?? '原作者'}（v{preview.derivedFrom.version}）
              </p>
            )}
            <p className="mt-2 text-xs text-neutral-600">
              {preview.questionNumbers.length > 0
                ? `关联问题：${preview.questionNumbers.map(num => {
                    const q = questionMap.get(num);
                    return q ? `#${num} ${q.title}（${q.state === 'closed' ? '已结束' : '讨论中'}）` : `#${num}`;
                  }).join('；')}`
                : '不关联问题，作为独立作品自由分享（不会创建 Issue）。'}
            </p>
          </div>

          <WorkSceneReader
            scenes={preview.scenes}
            readerKey={`preview-${preview.requestId}`}
            label="投稿内容场景预览"
          />

          <div className="rounded-xl border border-brand-300 bg-brand-50 p-4 text-sm text-neutral-800">
            <p className="font-semibold text-neutral-900">公开投稿确认</p>
            <p className="mt-1 text-xs leading-relaxed text-neutral-700">
              提交后作品将进入话题审核队列，审核通过后向所有访客公开展示你的署名与纯文本场景内容。请勿包含隐私信息、私聊或本地文件；本投稿不会自动创建 Scion Issue。
            </p>
            <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-neutral-900">
              <input
                type="checkbox"
                checked={confirmedPublic}
                onChange={event => setConfirmedPublic(event.target.checked)}
                className="h-4 w-4 rounded border-neutral-300 accent-brand-700"
              />
              <span>我已核对以上预览内容，确认公开投稿</span>
            </label>
          </div>

          {submit.isError && (
            <div
              role="alert"
              className="rounded-xl border border-danger-500/40 bg-danger-100 p-4 text-sm text-danger-700"
            >
              {isConflict ? (
                <div className="space-y-2">
                  <p className="font-semibold">提交发生版本冲突（409），你的未提交草稿已保留。</p>
                  <p className="text-xs">
                    {serverMessage || '该作品已有更新版本。请刷新我的投稿查看最新状态，再基于最新版本继续提交。'}
                  </p>
                  {newerVersion !== null && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => syncBaseVersion(newerVersion)}
                    >
                      同步基准版本至 v{newerVersion}（保留草稿）
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <p className="font-semibold">未能确认提交结果，你的草稿已保留。</p>
                  <p className="text-xs">
                    {serverMessage
                      ? `错误信息：${serverMessage}。请重试原请求，或返回修改。`
                      : '网络异常或服务暂不可用。请使用原请求重试（避免重复投稿），或返回修改。'}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {!isConflict && (
              <Button
                disabled={!confirmedPublic || submit.isPending}
                isLoading={submit.isPending}
                onClick={() => submit.mutate(preview)}
              >
                {submit.isError ? '重试原请求' : '确认公开投稿'}
              </Button>
            )}
            <Button variant="secondary" disabled={submit.isPending} onClick={backToEdit}>
              返回修改
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-5">
          {draft.mode === 'new' && (
            <ExplainerTransfer draft={draft} topicName={topic.name} myWorks={myWorks}
              onImport={({ title, scenes }) => {
                onEdit();
                setDraft({ ...createNewDraft(), title, scenes, allowRemix: false });
                setImported(true);
                setConfirmedPublic(false);
                setManualNumber('');
                setManualNumberError(null);
                setValidationError(null);
                submit.reset();
              }} />
          )}
          {imported && <p role="status" className="text-sm text-brand-700">已导入本机讲解，尚未送审。请核对话题「{topic.name}」、署名和关联问题。</p>}
          {draft.derivedFrom && (
            <div className="rounded-xl border border-brand-300 bg-brand-50 px-4 py-3 text-sm text-brand-700">
              <p className="font-semibold">
                改编来源：{draft.sourceByline ?? '原作者'}
                {draft.sourceTitle ? ` · 《${draft.sourceTitle}》` : ''}（v{draft.derivedFrom.version}）
              </p>
              <p className="mt-1 text-xs text-neutral-700">
                提交后将自动保留原发布版本与署名来源，后续修订也会延续该来源记录。
              </p>
            </div>
          )}

          {draft.reviewNote && (
            <div
              role="note"
              className="rounded-xl border border-warning-500/40 bg-warning-100 px-4 py-3 text-sm text-warning-700"
            >
              <p className="font-semibold">
                {draft.previousStatus === 'failed' ? '上次发布失败说明' : '管理员退回意见'}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words">{draft.reviewNote}</p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="work-title" className="mb-1.5 block text-sm font-medium text-neutral-800">
                作品标题
              </label>
              <input
                id="work-title"
                type="text"
                className={inputStyle}
                value={draft.title}
                maxLength={120}
                placeholder="例如：一页看懂并行编辑流程"
                onChange={event => updateDraft(prev => ({ ...prev, title: event.target.value }))}
              />
              <p className="mt-1 text-xs text-neutral-500">1–120 个字符</p>
            </div>

            <div>
              <label htmlFor="work-byline" className="mb-1.5 block text-sm font-medium text-neutral-800">
                公开署名
              </label>
              <input
                id="work-byline"
                type="text"
                className={inputStyle}
                value={draft.byline}
                maxLength={60}
                placeholder="希望公开展示的作者名"
                onChange={event => updateDraft(prev => ({ ...prev, byline: event.target.value }))}
              />
              <p className="mt-1 text-xs text-neutral-500">1–60 个字符，审核发布后将公开显示</p>
            </div>
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-neutral-800">
            <input
              type="checkbox"
              checked={draft.allowRemix}
              onChange={event => updateDraft(prev => ({ ...prev, allowRemix: event.target.checked }))}
              className="h-4 w-4 rounded border-neutral-300 accent-brand-700"
            />
            <span>允许他人基于发布版本改编（改编作品会自动保留你的署名来源）</span>
          </label>

          <fieldset className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <legend className="text-sm font-semibold text-neutral-900">
                纯文本场景（{draft.scenes.length} / 20 页）
              </legend>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus size={15} aria-hidden="true" />}
                disabled={draft.scenes.length >= 20}
                onClick={addScene}
              >
                添加场景页
              </Button>
            </div>

            {draft.scenes.map((scene, index) => (
              <div
                key={index}
                className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-neutral-700">第 {index + 1} 页场景</span>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`上移第 ${index + 1} 页`}
                      disabled={index === 0}
                      onClick={() => moveScene(index, -1)}
                    >
                      <ArrowUp size={14} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`下移第 ${index + 1} 页`}
                      disabled={index === draft.scenes.length - 1}
                      onClick={() => moveScene(index, 1)}
                    >
                      <ArrowDown size={14} aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`删除第 ${index + 1} 页`}
                      disabled={draft.scenes.length <= 1}
                      onClick={() => removeScene(index)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`scene-heading-${index}`}
                    className="mb-1 block text-xs font-medium text-neutral-700"
                  >
                    场景标题（第 {index + 1} 页）
                  </label>
                  <input
                    id={`scene-heading-${index}`}
                    type="text"
                    className={inputStyle}
                    value={scene.heading}
                    maxLength={100}
                    placeholder="这一页的小标题（1–100 字）"
                    onChange={event => updateScene(index, 'heading', event.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor={`scene-text-${index}`}
                    className="mb-1 block text-xs font-medium text-neutral-700"
                  >
                    场景正文（第 {index + 1} 页）
                  </label>
                  <textarea
                    id={`scene-text-${index}`}
                    className={inputStyle}
                    rows={4}
                    value={scene.text}
                    maxLength={2000}
                    placeholder="纯文本讲解内容，按原样展示，不执行 HTML 或代码（1–2000 字）"
                    onChange={event => updateScene(index, 'text', event.target.value)}
                  />
                </div>
              </div>
            ))}
          </fieldset>

          <fieldset className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
            <legend className="px-1 text-sm font-semibold text-neutral-900">
              关联讨论问题（可选，最多 20 个）
            </legend>
            <p className="text-xs text-neutral-600">
              可以不选任何问题直接分享作品；也可以关联讨论中或已结束的问题，提交作品不会自动创建或关闭 Issue。
            </p>

            {questionsError ? (
              <p className="text-xs text-neutral-600">
                当前未能拉取问题列表，你仍可直接独立投稿，或手动填写已知的问题编号。
              </p>
            ) : questions.length > 0 ? (
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                {questions.map(q => {
                  const checked = draft.questionNumbers.includes(q.number);
                  return (
                    <label
                      key={q.number}
                      className="flex min-h-10 cursor-pointer items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-0 px-3 py-2 text-sm hover:border-brand-300"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && draft.questionNumbers.length >= 20}
                        onChange={() => toggleQuestion(q.number)}
                        className="mt-1 h-4 w-4 shrink-0 rounded border-neutral-300 accent-brand-700"
                      />
                      <span className="min-w-0 break-words">
                        <span className="text-xs text-neutral-600">
                          #{q.number} · {q.state === 'closed' ? '讨论已结束' : '讨论中'}
                        </span>
                        <span className="block font-medium text-neutral-900">{q.title}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-neutral-600">暂无已有问题，可直接作为独立作品分享。</p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                type="text"
                inputMode="numeric"
                aria-label="手动添加关联问题编号"
                placeholder="手动输入问题编号（可选）"
                value={manualNumber}
                onChange={event => {
                  setManualNumber(event.target.value);
                  setManualNumberError(null);
                }}
                className="min-w-[180px] flex-1 rounded-xl border border-neutral-300 bg-neutral-0 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              />
              <Button variant="secondary" size="sm" onClick={addManualQuestion}>
                添加编号
              </Button>
            </div>
            {manualNumberError && (
              <p role="alert" className="text-xs text-danger-700">{manualNumberError}</p>
            )}

            {extraLinkedNumbers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {extraLinkedNumbers.map(num => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => toggleQuestion(num)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-brand-300 bg-brand-50 px-3 text-xs font-medium text-brand-700 hover:bg-brand-100"
                  >
                    <span>#{num}</span>
                    <span aria-hidden="true">×</span>
                    <span className="sr-only">移除关联问题 #{num}</span>
                  </button>
                ))}
              </div>
            )}
          </fieldset>

          {validationError && (
            <p role="alert" className="text-sm text-danger-700">{validationError}</p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={enterPreview}>预览投稿内容</Button>
            <Button variant="ghost" onClick={onClose}>取消</Button>
          </div>
        </div>
      )}
    </section>
  );
}
