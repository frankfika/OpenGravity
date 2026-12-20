import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useBlocker, useLocation } from 'react-router-dom';
import { ArrowDown, ArrowUp, MessagesSquare, PenLine, Plus, Trash2 } from 'lucide-react';
import { discoveryKinds, discoveryPath, topicSubmission, type TopicScene } from '@secondplanet/shared-types';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Seo } from '../../components/Seo';
import { topicsApi } from '../../lib/topicsApi';
import { categories } from '../home/discovery';
import { ExplainerTransfer } from './ExplainerTransfer';
import { WorkSceneReader } from './WorkSceneReader';
import { TOPICS_ROOT, inputStyle } from './topicWorkUtils';

// 各详情页经 router state 传入的起点：来源枚举 + 严格校验的短 ID。
// 只用于预填《标题》讲解与还原站内返回路径，绝不接受任意 URL / query，
// 也不会携带正文、课件、进度、邮箱或邀请码。
export type CreateSource =
  | { type: 'course'; title: string; id?: string }
  | { type: 'hackathon'; title: string; id?: string }
  | { type: 'lesson'; courseId: string; lessonId: string }
  | { type: 'discovery'; kind: string; id: string; title: string };

export interface CreatePageState {
  createSource?: CreateSource;
}

// 站内 ID 只允许字母数字、-、_，杜绝路径穿越与任意跳转
const SOURCE_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function cleanId(value: unknown): string | null {
  return typeof value === 'string' && SOURCE_ID_PATTERN.test(value) ? value : null;
}

function cleanTitle(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  return value.trim().slice(0, 120);
}

function readSource(state: unknown): CreateSource | null {
  if (!state || typeof state !== 'object') return null;
  const raw = (state as { createSource?: unknown }).createSource;
  if (!raw || typeof raw !== 'object') return null;
  const { type } = raw as { type?: unknown };
  if (type === 'course' || type === 'hackathon') {
    const { title, id } = raw as { title?: unknown; id?: unknown };
    const clean = cleanTitle(title);
    if (!clean) return null;
    // id 校验失败只降级为返回列表，不丢弃来源本身
    const safeId = cleanId(id);
    return type === 'course'
      ? { type, title: clean, ...(safeId ? { id: safeId } : {}) }
      : { type, title: clean, ...(safeId ? { id: safeId } : {}) };
  }
  if (type === 'lesson') {
    // 课时只传 ID：没有合法 ID 就无法还原站内位置，整体视为无效来源
    const { courseId, lessonId } = raw as { courseId?: unknown; lessonId?: unknown };
    const course = cleanId(courseId);
    const lesson = cleanId(lessonId);
    if (!course || !lesson) return null;
    return { type, courseId: course, lessonId: lesson };
  }
  if (type === 'discovery') {
    const { kind, id, title } = raw as { kind?: unknown; id?: unknown; title?: unknown };
    const article = cleanId(id);
    const clean = cleanTitle(title);
    if (typeof kind !== 'string' || !(discoveryKinds as readonly string[]).includes(kind)) return null;
    if (!article || !clean) return null;
    return { type, kind, id: article, title: clean };
  }
  return null;
}

function sourceStartTitle(source: CreateSource | null): string {
  if (!source || !('title' in source)) return '';
  return `《${source.title.slice(0, 116)}》讲解`.slice(0, 120);
}

function sourceKindLabel(source: CreateSource): string {
  switch (source.type) {
    case 'course':
      return '课程';
    case 'hackathon':
      return '黑客松';
    case 'lesson':
      return '课时';
    case 'discovery':
      return (categories as Record<string, string>)[source.kind] ?? '内容';
  }
}

// 由来源枚举 + 已校验短 ID 还原站内路径；缺 ID 时退回对应列表页
function sourceReturn(source: CreateSource): { to: string; label: string } {
  switch (source.type) {
    case 'course':
      return source.id
        ? { to: `/courses/${source.id}`, label: '返回这门课程' }
        : { to: '/courses', label: '返回课程列表' };
    case 'hackathon':
      return source.id
        ? { to: `/hackathons/${source.id}`, label: '返回这场黑客松' }
        : { to: '/hackathons', label: '返回黑客松列表' };
    case 'lesson':
      return {
        to: `/dashboard/learning/${source.courseId}/lessons/${source.lessonId}`,
        label: '返回该课时',
      };
    case 'discovery':
      return { to: discoveryPath(source.kind, source.id), label: '返回原文' };
  }
}

interface CreateDraft {
  title: string;
  scenes: TopicScene[];
}

const MAX_SCENES = 20;

export default function CreatePage() {
  const location = useLocation();
  const source = readSource(location.state);
  const [draft, setDraft] = useState<CreateDraft>(() => ({
    title: sourceStartTitle(source),
    scenes: [{ heading: '', text: '' }],
  }));
  const [dirty, setDirty] = useState(false);
  const [imported, setImported] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ nonce: number; title: string; scenes: TopicScene[] } | null>(null);

  // 离开保护：仅在本机编辑、未下载导出时拦截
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

  const topicsQuery = useQuery({ queryKey: ['topics'], queryFn: topicsApi.list, retry: false });
  const openTopics = (topicsQuery.data ?? []).filter(t => t.allowWorks === true);

  function updateDraft(updater: (prev: CreateDraft) => CreateDraft) {
    setDirty(true);
    setImported(false);
    setValidationError(null);
    setPreview(null);
    setDraft(updater);
  }

  function updateScene(index: number, field: 'heading' | 'text', value: string) {
    updateDraft(prev => ({
      ...prev,
      scenes: prev.scenes.map((scene, idx) => (idx === index ? { ...scene, [field]: value } : scene)),
    }));
  }

  function addScene() {
    if (draft.scenes.length >= MAX_SCENES) return;
    updateDraft(prev => ({ ...prev, scenes: [...prev.scenes, { heading: '', text: '' }] }));
  }

  function removeScene(index: number) {
    if (draft.scenes.length <= 1) return;
    updateDraft(prev => ({ ...prev, scenes: prev.scenes.filter((_, idx) => idx !== index) }));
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

  function enterPreview() {
    const title = topicSubmission.shape.title.safeParse(draft.title);
    if (!title.success) {
      setValidationError('请填写 1–120 字的讲解标题。');
      return;
    }
    const scenes = topicSubmission.shape.scenes.safeParse(draft.scenes);
    if (!scenes.success) {
      setValidationError('请至少完成 1 页场景：每页需 1–100 字小标题与 1–2000 字纯文本正文，最多 20 页。');
      return;
    }
    setValidationError(null);
    setPreview(prev => ({ nonce: (prev?.nonce ?? 0) + 1, title: title.data, scenes: scenes.data }));
  }

  return (
    <section className="mx-auto min-h-[60vh] max-w-5xl px-5 py-10">
      <Seo
        title="创作讲解"
        description="在本机起草多幕纯文本讲解，预览并下载 og-explainer/1 文件，再自行到开放话题导入送审。"
        path="/create"
      />
      <ConfirmDialog
        open={blocker.state === 'blocked'}
        title="离开创作页？"
        description="尚未下载的讲解内容会丢失。"
        confirmText="放弃内容并离开"
        onClose={() => blocker.reset?.()}
        onConfirm={() => blocker.proceed?.()}
      />

      <p className="text-sm font-semibold text-brand-700">OpenGravity Studio</p>
      <h1 className="og-title og-star my-5">创作讲解</h1>
      <p className="max-w-2xl text-sm leading-relaxed text-neutral-600">
        无需登录即可起草多幕讲解，随时预览。
        <strong className="font-semibold text-neutral-800">草稿只在当前页面，离开前请下载。</strong>
        下载文件与 Mac 版 OpenGravity Studio 通用，可自行到开放话题导入送审。
      </p>

      {source && (
        <div role="note" className="mt-4 rounded-xl border border-brand-300 bg-brand-50 px-4 py-3 text-sm text-brand-700">
          <p className="break-words">
            起点：{sourceKindLabel(source)}
            {'title' in source && `《${source.title}》`}。
            {'title' in source && '标题已预填，可自由修改。'}
          </p>
          {source.type === 'lesson' && (
            <p className="mt-1 text-xs">正文请自己写，本页不复制课件与学习进度。</p>
          )}
          {source.type === 'discovery' && (
            <p className="mt-1 text-xs">复现版本与来源请手写进正文，本页不抓取仓库内容。</p>
          )}
          <Link
            to={sourceReturn(source).to}
            className="mt-1 inline-flex min-h-8 items-center text-xs font-semibold underline underline-offset-2 hover:text-brand-900"
          >
            {sourceReturn(source).label}
          </Link>
        </div>
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-labelledby="create-editor-heading" className="og-tile min-w-0 p-5 sm:p-6">
          <div className="border-b border-neutral-200 pb-4">
            <h2 id="create-editor-heading" className="flex items-center gap-2 text-lg font-semibold text-neutral-900">
              <PenLine size={18} aria-hidden="true" className="text-brand-700" />
              {preview ? '预览讲解' : '编辑讲解'}
            </h2>
            <p className="mt-1 text-xs text-neutral-600">
              纯文本多幕内容，按原样展示，不执行 HTML 或代码。
            </p>
          </div>

          <div className="mt-4">
            <ExplainerTransfer
              draft={draft}
              myWorks={[]}
              topicName="本机草稿（未绑定话题）"
              onExported={() => setDirty(false)}
              onImport={({ title, scenes }) => {
                setDraft({ title, scenes: scenes.map(scene => ({ ...scene })) });
                setDirty(true);
                setImported(true);
                setValidationError(null);
                setPreview(null);
              }}
            />
          </div>
          {imported && (
            <p role="status" className="mt-3 text-sm text-brand-700">
              已导入本机讲解，尚未送审。请核对内容后可继续编辑或下载。
            </p>
          )}

          {preview ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-sm">
                <p className="break-words text-base font-semibold text-neutral-900">{preview.title}</p>
                <p className="mt-1 text-xs text-neutral-600">
                  共 {preview.scenes.length} 页 · 预览仅在本机展示，尚未导出或送审
                </p>
              </div>
              <WorkSceneReader
                scenes={preview.scenes}
                readerKey={`create-preview-${preview.nonce}`}
                label={`预览讲解《${preview.title}》`}
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setPreview(null)}>
                  返回修改
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-5">
              <div>
                <label htmlFor="create-title" className="mb-1.5 block text-sm font-medium text-neutral-800">
                  讲解标题
                </label>
                <input
                  id="create-title"
                  type="text"
                  className={inputStyle}
                  value={draft.title}
                  maxLength={120}
                  placeholder="例如：一页看懂并行编辑流程"
                  onChange={event => updateDraft(prev => ({ ...prev, title: event.target.value }))}
                />
                <p className="mt-1 text-xs text-neutral-500">1–120 个字符</p>
              </div>

              <fieldset className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <legend className="text-sm font-semibold text-neutral-900">
                    纯文本场景（{draft.scenes.length} / {MAX_SCENES} 页）
                  </legend>
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Plus size={15} aria-hidden="true" />}
                    disabled={draft.scenes.length >= MAX_SCENES}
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
                        htmlFor={`create-scene-heading-${index}`}
                        className="mb-1 block text-xs font-medium text-neutral-700"
                      >
                        场景标题（第 {index + 1} 页）
                      </label>
                      <input
                        id={`create-scene-heading-${index}`}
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
                        htmlFor={`create-scene-text-${index}`}
                        className="mb-1 block text-xs font-medium text-neutral-700"
                      >
                        场景正文（第 {index + 1} 页）
                      </label>
                      <textarea
                        id={`create-scene-text-${index}`}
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

              {validationError && (
                <p role="alert" className="text-sm text-danger-700">{validationError}</p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button onClick={enterPreview}>预览讲解</Button>
              </div>
            </div>
          )}
        </section>

        <div className="min-w-0 space-y-6">
          <section aria-labelledby="create-topics-heading" className="og-tile p-5">
            <h2 id="create-topics-heading" className="flex items-center gap-2 text-base font-semibold text-neutral-900">
              <MessagesSquare size={16} aria-hidden="true" className="text-brand-700" />
              投稿到开放话题
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-neutral-600">
              下载后到话题页「导入讲解」即可送审，是否公开由你决定，本页不会替你提交。
              送审后可在对应话题的「我的投稿」查看审核进度。
            </p>
            {topicsQuery.isPending ? (
              <p role="status" className="mt-3 text-sm text-neutral-600">正在加载开放话题…</p>
            ) : topicsQuery.isError ? (
              <div role="alert" className="mt-3 space-y-2">
                <p className="text-sm text-neutral-600">话题列表暂时不可用，不影响本机编辑与下载。</p>
                <Button variant="secondary" size="sm" onClick={() => void topicsQuery.refetch()}>
                  重新加载话题
                </Button>
              </div>
            ) : openTopics.length === 0 ? (
              <p className="mt-3 text-sm text-neutral-600">
                暂时没有开放投稿的话题。可先下载草稿，稍后在
                <Link to={TOPICS_ROOT} className="font-semibold text-brand-700 hover:underline"> AI 话题 </Link>
                查看开放情况。
              </p>
            ) : (
              <ul className="mt-3 space-y-2" aria-label="开放投稿的话题">
                {openTopics.map(topic => (
                  <li key={topic.key}>
                    <Link
                      to={`${TOPICS_ROOT}/${topic.key}`}
                      className="block rounded-xl border border-neutral-200 bg-neutral-0 px-4 py-3 text-sm transition-colors hover:border-brand-300 hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      <span className="break-words font-semibold text-neutral-900">{topic.name}</span>
                      <span className="mt-0.5 block text-xs text-neutral-600">
                        打开话题，导入下载的讲解文件并送审 →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <nav aria-label="相关入口" className="og-tile p-5">
            <h2 className="text-base font-semibold text-neutral-900">继续探索</h2>
            <ul className="mt-2 space-y-1 text-sm">
              <li>
                <Link to="/courses" className="inline-flex min-h-9 items-center font-semibold text-brand-700 hover:underline">
                  去找课程 →
                </Link>
              </li>
              <li>
                <Link to="/hackathons" className="inline-flex min-h-9 items-center font-semibold text-brand-700 hover:underline">
                  去找黑客松 →
                </Link>
              </li>
              <li>
                <Link to="/dashboard" className="inline-flex min-h-9 items-center font-semibold text-brand-700 hover:underline">
                  我的学习 →
                </Link>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </section>
  );
}
