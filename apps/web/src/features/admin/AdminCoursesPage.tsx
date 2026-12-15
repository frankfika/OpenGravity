import { markdownSummary } from '../../lib/markdownSummary';
import { MarkdownEditor } from '../../components/MarkdownEditor';
/**
 * AdminCoursesPage — v1.3.0 全部接真后端(无 mock)
 *
 * 两种模式(由 URL ?tab= 决定):
 *   1) /admin/courses           → 列表模式(保留原 AdminCoursesPage 的 list + 新增/导入)
 *   2) /admin/courses?tab=...   → 编辑模式(6 tab:info / instructors / chapters / practices / pricing / publish)
 *
 * 6 tab 全部接真后端:
 *   - info         PATCH /api/v1/courses/:id          基本信息
 *   - instructors  GET/POST/DELETE /api/v1/admin/courses/:id/instructors
 *                                                   讲师/导师挂载 (CourseInstructorLink)
 *   - chapters     GET/POST/PATCH/DELETE /chapters + /lessons + /resources
 *                                                   模块树 + 课时 CRUD + 每课时资源 CRUD
 *   - practices    GET/POST/PATCH/DELETE /api/v1/practices
 *   - pricing      PATCH /api/v1/courses/:id (costType + price)
 *   - publish      PATCH /api/v1/courses/:id (status)
 *
 * v1.2.0 起:无前端 mock,无 hardcode 数据,所有写操作走后端。
 * v1.3.0 起:资源管理从「课程级 P2 占位 tab」迁到「课时面板内」,因为 Resource model 是 lesson 级。
 * v1.4.0 起 (2026-08-04): 新增 instructors tab (讲师体系 e35d526 全链路)
 */
import { useState, useEffect, useId, useRef, useLayoutEffect, createContext, useContext } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Sparkles,
  Link2,
  ChevronDown,
  ChevronRight,
  X,
  Video as VideoIcon,
  Pencil,
  Lock,
  Unlock,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import api from '../../lib/api';
import { extractErrorMessage } from '../../lib/apiError';
import { useToast } from '../../components/auth/Toast';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { instructorsApi } from '../../lib/instructorsApi';
import { aiApi } from '../../lib/aiApi';
import { AiGeneratePanel } from '../../components/AiGeneratePanel';
import { coursesAdminApi, type ChapterLesson, type ResourceType } from '../../lib/coursesAdminApi';
import { practicesApi } from '../../lib/practicesApi';
import { FileUploadButton } from '../../components/admin/FileUploadButton';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useEnum, useI18n } from '../../lib/cms';
import { I18nText } from '../../components/I18nText';
import type { PracticeProject, ProjectDifficulty, ProjectType } from '@secondplanet/shared-types';
import {
  AdminPageHeader,
  AdminField,
  AdminSelect,
  AdminButton,
  AdminLabel,
  ADMIN_INPUT_CLASS,
  ADMIN_CARD_CLASS,
} from './components/AdminForm';
import { cn } from '../../lib/cn';

// ──────────────────────────────────────────────────────────────────────────
// 1) 列表模式(原 AdminCoursesPage,几乎原样保留)
// ──────────────────────────────────────────────────────────────────────────

interface Course {
  id: string;
  title: string;
  instructor: string;
  costType: string;
  courseType: string;
  price: number;
  status: string;
}

function CourseListView({
  onEdit,
  isEditing,
}: {
  onEdit: (id: string, trigger: HTMLButtonElement) => void;
  isEditing: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  const [isCreating, setIsCreating] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [batchUrls, setBatchUrls] = useState('');
  // P2-3 a11y: 导入区两个原生控件的可访问名(label 关联, 不改视觉)
  const importUrlId = useId();
  const batchUrlsId = useId();
  const [importing,setImporting]=useState(false);
  const [form, setForm] = useState({
    title: '',
    description: '',
    learningPoints: '',
    instructorId: '',
    level: 'Beginner',
    duration: '',
    thumbnail: '',
    tags: '',
    costType: 'free',
    courseType: 'own',
    externalUrl: '',
    price: 0,
  });

  const { data: courses, isPending, isError, refetch } = useQuery({
    queryKey: ['admin-courses'],
    queryFn: async () => {
      const { data } = await api.get<Course[]>('/api/v1/courses');
      return data;
    },
  });

  const { data: instructorOptions } = useQuery({
    queryKey: ['admin-instructors', { forSelect: true }],
    queryFn: () => instructorsApi.adminList({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: (payload: any) => api.post('/api/v1/courses', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      setIsCreating(false);
      setForm({
        title: '',
        description: '',
        learningPoints: '',
        instructorId: '',
        level: 'Beginner',
        duration: '',
        thumbnail: '',
        tags: '',
        costType: 'free',
        courseType: 'own',
        externalUrl: '',
        price: 0,
      });
    },
  });

  const { showToast } = useToast();
  const [pendingDelete, setPendingDelete] = useState<Course | null>(null);
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/courses/${id}`),
    onSuccess: (_, id) => {
      showToast('课程已删除', 'success');
      queryClient.removeQueries({ queryKey: ['admin-course-edit', id] });
      queryClient.removeQueries({ queryKey: ['course', id] });
      queryClient.invalidateQueries({ queryKey: ['admin-courses-for-degree'] });
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  const importMutation = useMutation({
    mutationFn: (url: string) => api.post('/api/v1/courses/import-from-url', { url }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      setIsImporting(false);
      setImportUrl('');
      const s = res.data?.status;
      if (s === 'duplicate') {
        alert(
          `该视频已导入过：${res.data?.course?.title ?? ''}\n课程 ID：${res.data?.course?.id ?? ''}`,
        );
      } else {
        alert(
          `已生成草稿：${res.data?.draft?.title ?? ''}\n\n下一步：在课程管理中审核并点击发布。`,
        );
      }
    },
    onError: (err: any) => {
      alert(
        `导入失败：${err?.response?.data?.message ?? err?.message ?? '未知错误'}\n\n请确认 URL 属于 youtube.com / youtu.be / bilibili.com`,
      );
    },
  });

  const batchImportMutation = useMutation({
    mutationFn: (urls: string[]) =>
      api.post('/api/v1/courses/import-batch-from-urls', { urls }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      setBatchUrls('');
      const { created, duplicate, failed, results } = res.data ?? {};
      const summary = `批量导入完成：\n成功 ${created} / 重复 ${duplicate} / 失败 ${failed}\n\n${(results ?? [])
        .map((r: any) => `${r.url} → ${r.status}${r.error ? ` (${r.error})` : ''}`)
        .join('\n')}`;
      alert(summary);
    },
    onError: (err: any) => {
      alert(
        `批量导入失败：${err?.response?.data?.message ?? err?.message ?? '未知错误'}`,
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (importing) return;
    createMutation.mutate({
      ...form,
      price: Number(form.price),
      learningPoints: JSON.stringify(form.learningPoints.split('\n').filter(Boolean)),
      tags: JSON.stringify(form.tags.split(',').map((t) => t.trim()).filter(Boolean)),
    });
  };

  const handleImport = () => {
    if (!importUrl.trim()) return;
    importMutation.mutate(importUrl.trim());
  };

  const handleBatchImport = () => {
    const urls = batchUrls
      .split('\n')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length === 0) return;
    if (urls.length > 20) {
      alert('一次最多 20 条 URL');
      return;
    }
    batchImportMutation.mutate(urls);
  };

  const courseTypeLabel = (t: string) => {
    switch (t) {
      case 'own': return '自有';
      case 'partner': return '合作';
      case 'public': return '公开';
      case 'third_party': return '第三方';
      default: return t;
    }
  };

  const courseTypeBadgeClass = (t: string) => {
    switch (t) {
      case 'own':
        return 'bg-brand-50 text-brand-900';
      case 'partner':
        return 'bg-info-100 text-info-700';
      case 'public':
        return 'bg-success-100 text-success-700';
      case 'third_party':
        return 'bg-neutral-100 text-neutral-700';
      default:
        return 'bg-neutral-100 text-neutral-700';
    }
  };

  return (
    <div>
      {/* Header */}
      <AdminPageHeader
        eyebrow={<I18nText k="admin.courses.eyebrow" default="Admin · Courses" />}
        title={<I18nText k="admin.courses.title" default="课程管理" />}
        actions={
          <>
            <AdminButton onClick={() => setIsCreating(!isCreating)}>
              <Plus className="w-4 h-4" />{' '}
              <I18nText k="admin.courses.action.new" default="新增课程" />
            </AdminButton>
            <AdminButton variant="secondary" onClick={() => setIsImporting(!isImporting)}>
              <Link2 className="w-4 h-4" />{' '}
              <I18nText k="admin.courses.action.import" default="从 URL 导入" />
            </AdminButton>
          </>
        }
      />

      {isImporting && (
        <div className={cn(ADMIN_CARD_CLASS, 'p-6 mb-8')}>
          <h3 className="text-base font-bold text-neutral-900 mb-1.5">从 URL 导入课程</h3>
          <p className="text-xs text-neutral-500 mb-4 leading-relaxed">
            支持 YouTube（youtube.com / youtu.be）和 Bilibili（bilibili.com）公开视频。
            系统会自动抓取标题、封面、作者，并通过 AI 生成描述、学习要点、难度和标签，作为草稿保存，需审核后发布。
          </p>
          <div className="flex flex-col md:flex-row gap-2">
            <label htmlFor={importUrlId} className="sr-only">
              课程导入链接
            </label>
            <input
              id={importUrlId}
              type="url"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className={cn(ADMIN_INPUT_CLASS, 'flex-1')}
              autoFocus
            />
            <AdminButton
              onClick={handleImport}
              disabled={importMutation.isPending || !importUrl.trim()}
            >
              {importMutation.isPending ? '抓取中…' : '抓取并生成草稿'}
            </AdminButton>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => {
                setIsImporting(false);
                setImportUrl('');
              }}
            >
              取消
            </AdminButton>
          </div>
          {importMutation.isError && (
            <div className="mt-3 text-xs text-danger-700">
              {(importMutation.error as any)?.response?.data?.message ??
                (importMutation.error as any)?.message ??
                '抓取失败'}
            </div>
          )}

          <div className="mt-6 pt-6 border-t border-neutral-200/80">
            <h4 className="text-sm font-semibold text-neutral-900 mb-2">
              批量导入（一次最多 20 条）
            </h4>
            <label htmlFor={batchUrlsId} className="sr-only">
              批量导入链接（每行一条）
            </label>
            <textarea
              id={batchUrlsId}
              value={batchUrls}
              onChange={(e) => setBatchUrls(e.target.value)}
              placeholder={'https://www.youtube.com/watch?v=...\nhttps://www.bilibili.com/video/BV...\n（每行一条 URL）'}
              rows={4}
              className={cn(ADMIN_INPUT_CLASS, 'text-xs font-mono resize-y')}
            />
            <div className="flex gap-2 mt-3">
              <AdminButton
                onClick={handleBatchImport}
                disabled={batchImportMutation.isPending || !batchUrls.trim()}
              >
                {batchImportMutation.isPending ? '批量抓取中…' : '批量抓取'}
              </AdminButton>
              <AdminButton
                type="button"
                variant="secondary"
                onClick={() => setBatchUrls('')}
              >
                清空
              </AdminButton>
            </div>
            {batchImportMutation.isError && (
              <div className="mt-3 text-xs text-danger-700">
                {(batchImportMutation.error as any)?.response?.data?.message ??
                  (batchImportMutation.error as any)?.message ??
                  '批量抓取失败'}
              </div>
            )}
          </div>
        </div>
      )}

      {isCreating && (
        <form onSubmit={handleSubmit} className={cn(ADMIN_CARD_CLASS, 'p-6 mb-8')}>
          <h3 className="text-base font-bold text-neutral-900 mb-4">新建课程</h3>

          {/* AI Panel */}
          <AiGeneratePanel
            type="course"
            placeholder="例：RAG 系统实战：从零搭建企业知识库"
            onGenerate={(topic, hint) => aiApi.generateCourse(topic, hint)}
            onApply={(draft) => {
              setForm({
                title: draft.title ?? '',
                description: draft.description ?? '',
                learningPoints: draft.learningPoints ?? '',
                instructorId:
                  instructorOptions?.items.find((item) => item.name === draft.instructor)?.id ?? '',
                level: draft.level ?? 'Beginner',
                duration: draft.duration ?? '',
                thumbnail: draft.thumbnail ?? '',
                tags: draft.tags ?? '',
                costType: draft.costType ?? 'free',
                courseType: draft.courseType ?? 'own',
                externalUrl: draft.externalUrl ?? '',
                price: draft.price ?? 0,
              });
            }}
          />

          <div className="grid md:grid-cols-2 gap-4">
            <AdminField
              label={t('admin.courses.field.title', '课程标题')}
              required
              value={form.title}
              onChange={(v) => setForm({ ...form, title: v })}
            />
            <div>
              <AdminLabel htmlFor="admin-course-instructor-select">
                {t('admin.courses.field.instructor', '主讲讲师')}
              </AdminLabel>
              <select
                id="admin-course-instructor-select"
                required
                value={form.instructorId}
                onChange={(e) => setForm({ ...form, instructorId: e.target.value })}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="">— 从讲师库选择 —</option>
                {(instructorOptions?.items ?? []).map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.title ? ` · ${item.title}` : ''}
                    {!item.publishedAt ? ' · 草稿' : ''}
                  </option>
                ))}
              </select>
              {(instructorOptions?.items ?? []).length === 0 && (
                <p className="mt-1.5 text-xs text-danger-700">请先到「讲师管理」创建讲师。</p>
              )}
            </div>
            <AdminSelect
              label={t('admin.courses.field.level', '难度')}
              value={form.level}
              onChange={(v) => setForm({ ...form, level: v })}
              options={[
                { value: 'Beginner', label: t('course.level.Beginner', '入门') },
                { value: 'Intermediate', label: t('course.level.Intermediate', '进阶') },
                { value: 'Advanced', label: t('course.level.Advanced', '高级') },
                { value: 'Expert', label: t('course.level.Expert', '专家') },
              ]}
            />
            <AdminField
              label={t('admin.courses.field.duration', '时长（如：45 分钟）')}
              required
              value={form.duration}
              onChange={(v) => setForm({ ...form, duration: v })}
            />
            <AdminSelect
              label={t('admin.courses.field.cost_type', '付费类型')}
              value={form.costType}
              onChange={(v) => setForm({ ...form, costType: v })}
              options={[
                { value: 'free', label: t('course.cost.free', '免费') },
                { value: 'paid', label: t('course.cost.paid', '付费') },
                { value: 'charity', label: t('course.cost.charity', '公益') },
              ]}
            />
            <AdminSelect
              label={t('admin.courses.field.course_type', '课程来源')}
              value={form.courseType}
              onChange={(v) => setForm({ ...form, courseType: v })}
              options={[
                { value: 'own', label: t('course.type.own', '自有课程') },
                { value: 'partner', label: t('course.type.partner', '合作课程') },
                { value: 'public', label: t('course.type.public', '公开课程') },
                { value: 'third_party', label: t('course.type.third_party', '第三方课程') },
              ]}
            />
            <AdminField
              label={t('admin.courses.field.price', '价格')}
              type="number"
              value={String(form.price)}
              onChange={(v) => setForm({ ...form, price: Number(v) })}
            />
            <AdminField
              label={t('admin.courses.field.external_url', '外部链接（第三方课程必填）')}
              value={form.externalUrl}
              onChange={(v) => setForm({ ...form, externalUrl: v })}
            />
          </div>
          <div className="mt-4">
            <MarkdownEditor publicImages imageScope="editor-image" onBusyChange={setImporting}
              label={t('admin.courses.field.description', '课程描述')}
              required
              value={form.description}
              onChange={(description) => setForm(prev => ({ ...prev, description }))}
            />
          </div>
          <div className="mt-4">
            <AdminField
              label={t('admin.courses.field.thumbnail', '封面图 URL')}
              value={form.thumbnail}
              onChange={(v) => setForm({ ...form, thumbnail: v })}
              required
            />
          </div>
          <div className="mt-4">
            <AdminField
              label={t('admin.courses.field.learning_points', '学习要点（每行一个）')}
              multiline
              value={form.learningPoints}
              onChange={(v) => setForm({ ...form, learningPoints: v })}
            />
          </div>
          <div className="mt-4">
            <AdminField
              label={t('admin.courses.field.tags', '标签（用逗号分隔）')}
              value={form.tags}
              onChange={(v) => setForm({ ...form, tags: v })}
            />
          </div>
          <div className="flex gap-2 mt-6 pt-4 border-t border-neutral-200/80">
            <AdminButton type="submit" disabled={importing || createMutation.isPending}>
              {t('admin.courses.action.save', '保存课程')}
            </AdminButton>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => setIsCreating(false)}
            >
              取消
            </AdminButton>
          </div>
        </form>
      )}

      {/* Course list */}
      <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 border-b border-neutral-200/80 bg-neutral-50 text-xs font-semibold text-neutral-500">
          <div className="col-span-12 md:col-span-1">#</div>
          <div className="col-span-12 md:col-span-4">{t('admin.courses.col.title', '标题')}</div>
          <div className="col-span-12 md:col-span-2">{t('admin.courses.col.instructor', '讲师')}</div>
          <div className="col-span-12 md:col-span-1">{t('admin.courses.col.cost', '类型')}</div>
          <div className="col-span-12 md:col-span-1">{t('admin.courses.col.price', '价格')}</div>
          <div className="col-span-12 md:col-span-2">{t('admin.courses.col.source', '来源')}</div>
          <div className="col-span-12 md:col-span-1 text-right">{t('admin.courses.col.action', '操作')}</div>
        </div>
        {courses?.map((course, i) => (
          <div
            key={course.id}
            className={`grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-4 items-center text-sm ${
              i < (courses?.length ?? 0) - 1 ? 'border-b border-neutral-200/60' : ''
            } hover:bg-neutral-50/70 transition-colors`}
          >
            <div className="col-span-12 md:col-span-1 text-xs font-mono text-neutral-500">
              {String(i + 1).padStart(2, '0')}
            </div>
            <div className="col-span-12 md:col-span-4 font-semibold tracking-tight text-neutral-900 truncate">
              <button
                type="button"
                onClick={event => onEdit(course.id, event.currentTarget)}
                disabled={isEditing}
                className="hover:text-brand-900 hover:underline text-left disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {course.title}
              </button>
            </div>
            <div className="col-span-12 md:col-span-2 text-neutral-600 text-xs truncate">
              {course.instructor}
            </div>
            <div className="col-span-12 md:col-span-1 text-xs">
              <span
                className={cn(
                  'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                  course.costType === 'free'
                    ? 'bg-brand-50 text-brand-900'
                    : course.costType === 'charity'
                    ? 'bg-info-100 text-info-700'
                    : 'bg-neutral-100 text-neutral-700',
                )}
              >
                {course.costType === 'free' ? '免费' : course.costType === 'charity' ? '公益' : '付费'}
              </span>
            </div>
            <div className="col-span-12 md:col-span-1 font-semibold text-sm tabular-nums text-neutral-900">
              {course.costType === 'free' ? '—' : `¥${course.price}`}
            </div>
            <div className="col-span-12 md:col-span-2 text-xs">
              <span
                className={cn(
                  'inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                  courseTypeBadgeClass(course.courseType),
                )}
              >
                {courseTypeLabel(course.courseType)}
              </span>
            </div>
            <div className="col-span-12 md:col-span-1 flex items-center justify-start md:justify-end gap-1">
              <button
                type="button"
                onClick={event => onEdit(course.id, event.currentTarget)}
                disabled={isEditing}
                className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors disabled:opacity-30"
                title="编辑"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={event => {
                  event.currentTarget.focus();
                  deleteMutation.reset();
                  setPendingDelete(course);
                }}
                className="p-2 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                title="删除"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {isPending && <div role="status" className="p-8 text-center">加载课程中…</div>}
        {isError && (
          <div role="alert" className="p-8 text-center text-danger-700">
            加载课程失败
            <AdminButton variant="secondary" size="sm" onClick={() => refetch()}>重试</AdminButton>
          </div>
        )}
        {courses?.length === 0 && !isError && (
          <div className="p-16 text-center">
            <Sparkles className="w-6 h-6 mx-auto mb-3 text-neutral-500" />
            <p className="text-sm text-neutral-500">
              <I18nText k="admin.courses.empty" default='暂无课程，点击"新增课程"或使用 AI 智能填充快速创建' />
            </p>
          </div>
        )}
      </div>
      {pendingDelete && (
        <ConfirmDialog
          open
          title="删除课程"
          description={<>
            将永久删除「{pendingDelete.title}」及其课程内容，删除后无法恢复。
            {deleteMutation.isError && (
              <span role="alert" className="block mt-2 text-danger-700">
                {extractErrorMessage(deleteMutation.error, '删除失败，请稍后重试')}
              </span>
            )}
          </>}
          confirmText={deleteMutation.isError ? '重试删除' : '确认删除'}
          onConfirm={async () => { await deleteMutation.mutateAsync(pendingDelete.id); }}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
// 2) 编辑模式:5 tab(全部接真后端,无 mock)
// ──────────────────────────────────────────────────────────────────────────

type Tab = 'info' | 'instructors' | 'chapters' | 'practices' | 'pricing' | 'publish';

interface CourseForEdit {
  id: string;
  title: string;
  description: string;
  learningPoints: string; // JSON 字符串
  instructor: string;
  level: string;
  duration: string;
  thumbnail: string;
  tags: string; // JSON 字符串
  costType: 'free' | 'paid' | 'charity';
  courseType: 'own' | 'partner' | 'public' | 'third_party';
  externalUrl: string | null;
  price: number;
  status: 'draft' | 'published' | 'unpublished';
  publishedAt: string | null;
  // P0 修复(2026-07-24): 课程所属学位(后端 shapeDegree 已在 courseInclude 暴露 degreeCourses)
  degreeCourses?: Array<{
    orderIndex: number;
    degree: { id: string; title: string; status: string; costType: string };
  }>;
  // P1 修复(2026-07-24): 行业/分类 FK
  industry?: { id: string; key: string; label: string; icon?: string | null } | null;
  industryId?: string | null;
  category?: { id: string; key: string; label: string } | null;
  categoryId?: string | null;
}

function useCourseEdit(courseId: string | undefined) {
  const queryClient = useQueryClient();
  const enabled = !!courseId;

  const courseQuery = useQuery({
    queryKey: ['admin-course-edit', courseId],
    queryFn: async () => {
      const { data } = await api.get<CourseForEdit>(`/api/v1/courses/${courseId}`);
      return data;
    },
    enabled,
  });

  const chaptersQuery = useQuery({
    queryKey: ['admin-course-chapters', courseId],
    queryFn: () => coursesAdminApi.listChapters(courseId!),
    enabled,
  });

  const updateCourse = useMutation({
    mutationFn: (payload: Partial<CourseForEdit> & { learningPoints?: string[]; tags?: string[] }) =>
      coursesAdminApi.updateCourse(courseId!, payload),
    onSuccess: (_, patch) => {
      queryClient.setQueryData<CourseForEdit>(['admin-course-edit', courseId], old => old && { ...old, ...patch });
      queryClient.invalidateQueries({ queryKey: ['admin-course-edit', courseId] });
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  return { courseQuery, chaptersQuery, updateCourse };
}

// ──────────────────────────────────────────────────────────────────────
// P1 修复(2026-07-24): 行业/分类下拉 (复选 course.industryId / course.categoryId)
// ──────────────────────────────────────────────────────────────────────

function IndustryCategorySelects({
  industryId,
  categoryId,
  onChange,
}: {
  industryId: string;
  categoryId: string;
  onChange: (industryId: string, categoryId: string) => void;
}) {
  // 拉 industry / category 列表(后端 endpoint 用 cms admin API, 这里用 /api/v1/admin/industries / categories)
  // 走 admin auth + requireAdmin 守卫.
  const { data: industries } = useQuery({
    queryKey: ['admin-industries'],
    queryFn: async () => {
      const { data } = await api.get<Array<{ id: string; key: string; label: string; icon?: string | null }>>(
        '/api/v1/admin/cms/industries',
      );
      return (data ?? []).filter((i) => (i as any).isActive !== false);
    },
  });

  const { data: categories } = useQuery({
    queryKey: ['admin-course-categories'],
    queryFn: async () => {
      const { data } = await api.get<Array<{ id: string; key: string; label: string }>>(
        '/api/v1/admin/cms/course-categories',
      );
      return (data ?? []).filter((c) => (c as any).isActive !== false);
    },
  });

  return (
    <>
      <AdminSelect
        label="行业"
        value={industryId}
        onChange={(v) => onChange(v, categoryId)}
        options={[
          { value: '', label: '— 不选 —' },
          ...(industries ?? []).map((i) => ({ value: i.id, label: `${i.icon ?? ''} ${i.label}`.trim() })),
        ]}
      />
      <AdminSelect
        label="课程分类"
        value={categoryId}
        onChange={(v) => onChange(industryId, v)}
        options={[
          { value: '', label: '— 不选 —' },
          ...(categories ?? []).map((c) => ({ value: c.id, label: c.label })),
        ]}
      />
    </>
  );
}

// ──────────────────────────────────────────────────────────────────────
// InfoTab — 基本信息(接 PATCH /api/v1/courses/:id 真后端)
// ──────────────────────────────────────────────────────────────────────

const DirtyForms = createContext<Set<string> | null>(null);

function useDirtyForm(dirty: boolean) {
  const registry = useContext(DirtyForms);
  const key = useId();
  useLayoutEffect(() => {
    if (dirty) registry?.add(key);
    return () => { registry?.delete(key); };
  }, [dirty, registry, key]);
}

function hasChanges<T extends object>(form: T, source: T) {
  return Object.keys(source).some(key => form[key as keyof T] !== source[key as keyof T]);
}

// 每个页签有独立的编辑副本。重拉课程或其他页签保存时不覆盖本地输入。
function useCourseDraft<T extends object>(source: T) {
  const [draft, setDraft] = useState<T | null>(null);
  const dirty = draft !== null && hasChanges(draft, source);
  useDirtyForm(dirty);
  const value = draft ?? source;
  // 请求发出后继续输入的内容仍然是草稿。
  const saved = () => setDraft(current => current === draft ? null : current);
  return { value, setDraft, dirty, saved };
}

function InfoTab({ courseId }: { courseId: string }) {
  const [importing,setImporting]=useState(false);
  const { courseQuery, updateCourse } = useCourseEdit(courseId);
  const course = courseQuery.data;
  const { getLabel: getLevelLabel } = useEnum('course_level');
  const { t } = useI18n();
  useDirtyForm(importing);
  const { value: form, setDraft: setForm, dirty, saved } = useCourseDraft({
    title: course?.title ?? '',
    description: course?.description ?? '',
    level: course?.level ?? 'Beginner',
    duration: course?.duration ?? '',
    thumbnail: course?.thumbnail ?? '',
    industryId: course?.industryId ?? course?.industry?.id ?? '',
    categoryId: course?.categoryId ?? course?.category?.id ?? '',
  });

  if (courseQuery.isLoading) {
    return (
      <div className="p-8 text-center text-sm text-neutral-500">
        {t('common.loading', '加载中…')}
      </div>
    );
  }
  if (courseQuery.isError && !course) {
    return (
      <div className="p-8 text-center text-sm text-danger-700">
        {t('common.error.data_load', '加载失败')}:{(courseQuery.error as any)?.message ?? t('common.error.unknown', '未知错误')}
      </div>
    );
  }

  const save = () => {
    updateCourse.mutate(
      {
        ...form,
        industryId: form.industryId || null,
        categoryId: form.categoryId || null,
      },
      {
        onSuccess: saved,
      },
    );
  };

  return (
    <div className="space-y-4">
      <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
        <h3 className="text-sm font-semibold text-neutral-900 mb-4">
          {t('admin.courses.section.main_info', '主要信息')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <AdminField
            label={t('admin.courses.field.title', '课程标题')}
            value={form.title}
            onChange={(v) => setForm({ ...form, title: v })}
            required
          />
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-sm">
            <div className="text-xs font-medium text-neutral-500 mb-1">主讲讲师</div>
            <div className="font-semibold text-neutral-900">{course?.instructor || '尚未关联'}</div>
            <p className="mt-1 text-xs text-neutral-500">
              讲师来自讲师库，请在「讲师挂载」中更换或增加导师。
            </p>
          </div>
          <AdminSelect
            label={t('admin.courses.field.level', '难度')}
            value={form.level}
            onChange={(v) => setForm({ ...form, level: v })}
            options={[
              { value: 'Beginner', label: getLevelLabel('Beginner') || t('course.level.Beginner', '入门') },
              { value: 'Intermediate', label: getLevelLabel('Intermediate') || t('course.level.Intermediate', '进阶') },
              { value: 'Advanced', label: getLevelLabel('Advanced') || t('course.level.Advanced', '高级') },
              { value: 'Expert', label: getLevelLabel('Expert') || t('course.level.Expert', '专家') },
            ]}
          />
          <AdminField
            label={t('admin.courses.field.duration', '总时长')}
            value={form.duration}
            onChange={(v) => setForm({ ...form, duration: v })}
            placeholder={t('admin.courses.placeholder.duration', '如 6.5h')}
          />
          {/* P1 修复(2026-07-24): 行业/分类 FK 选择 */}
          <IndustryCategorySelects
            industryId={form.industryId}
            categoryId={form.categoryId}
            onChange={(industryId, categoryId) => setForm({ ...form, industryId, categoryId })}
          />
          <div className="md:col-span-2">
            <AdminField
              label={t('admin.courses.field.thumbnail', '封面图 URL')}
              value={form.thumbnail}
              onChange={(v) => setForm({ ...form, thumbnail: v })}
            />
          </div>
        </div>
        <div className="mt-4">
          <MarkdownEditor publicImages imageScope="editor-image" onBusyChange={setImporting}
            label={t('admin.courses.field.description', '课程描述')}
            value={form.description}
            onChange={(description) => setForm(prev => ({ ...(prev ?? form), description }))}
          />
        </div>
        <div className="mt-5 flex items-center gap-2.5">
          <AdminButton
            variant="primary"
            size="sm"
            onClick={save}
            disabled={importing || updateCourse.isPending}
          >
            {updateCourse.isPending ? '保存中…' : '保存修改'}
          </AdminButton>
          {updateCourse.isError && (
            <span role="alert" className="text-sm text-danger-700">{extractErrorMessage(updateCourse.error, '保存失败，请重试')}</span>
          )}
          {updateCourse.isSuccess && !dirty && (
            <span className="inline-flex rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
              已保存
            </span>
          )}
        </div>
      </div>

      {/* P0 修复(2026-07-24): 课程挂学位 — 显示已属学位 + 添加新学位 */}
      <DegreeMembershipSection courseId={courseId} />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// DegreeMembershipSection — 课程所属学位(append 语义, 调 POST /api/v1/courses/:id/degrees)
// ──────────────────────────────────────────────────────────────────────

function DegreeMembershipSection({ courseId }: { courseId: string }) {
  const { courseQuery } = useCourseEdit(courseId);
  const [degreeSearch, setDegreeSearch] = useState('');
  const [pendingAdd, setPendingAdd] = useState<string | null>(null);
  // P2-3 a11y: 学位搜索框的可访问名
  const degreeSearchId = useId();

  const linkedDegrees = courseQuery.data?.degreeCourses ?? [];

  // 拉全量已发布学位做候选(草稿学位对课程没意义)
  const { data: allDegrees } = useQuery({
    queryKey: ['admin-degrees-for-course'],
    queryFn: async () => {
      const { data } = await api.get<Array<{ id: string; title: string; status: string; costType: string }>>(
        '/api/v1/degrees',
      );
      return data ?? [];
    },
  });

  const linkMutation = useApiMutation({
    mutationFn: (degreeId: string) => api.post(`/api/v1/courses/${courseId}/degrees`, { degreeIds: [degreeId] }),
    successMessage: '已加入学位',
    invalidateKeys: [
      ['admin-course-edit', courseId],
      ['admin-degrees'],
      ['degrees'],
    ],
  });

  const removeMutation = useApiMutation({
    mutationFn: async (degreeId: string) => {
      // 调 degree service 的 linkCourses 传空数组会清空整个 degree 的课程,
      // 这里要"只删这一门课", 所以直接 prisma 删中间表行 — 但前端不直接 prisma,
      // 走: 先拿当前 degree 的所有 courseId(排除本门), 再 linkCourses 重写
      const { data: deg } = await api.get<{ courses: Array<{ id: string; orderIndex: number }> }>(
        `/api/v1/degrees/${degreeId}`,
      );
      const remaining = (deg?.courses ?? []).filter((c) => c.id !== courseId);
      await api.post(`/api/v1/degrees/${degreeId}/courses`, {
        courses: remaining.map((c, idx) => ({ courseId: c.id, orderIndex: idx })),
      });
    },
    successMessage: '已从学位移除',
    invalidateKeys: [
      ['admin-course-edit', courseId],
      ['admin-degrees'],
      ['degrees'],
    ],
  });

  const linkedIds = new Set(linkedDegrees.map((d) => d.degree.id));
  const candidates = (allDegrees ?? []).filter((d) => !linkedIds.has(d.id));
  const filteredCandidates = degreeSearch.trim()
    ? candidates.filter((d) => d.title.toLowerCase().includes(degreeSearch.toLowerCase()))
    : candidates;

  return (
    <div className={cn(ADMIN_CARD_CLASS, 'p-6 mt-4')}>
      <h3 className="text-sm font-semibold text-neutral-900 mb-0.5">所属学位</h3>
      <p className="text-xs text-neutral-500 mb-4">当前已加入 {linkedDegrees.length} 个学位</p>

      {linkedDegrees.length === 0 ? (
        <div className="mb-4 p-4 rounded-xl text-xs text-neutral-500 border border-dashed border-neutral-300 text-center">
          此课程尚未加入任何学位
        </div>
      ) : (
        <ul className="mb-4 rounded-xl border border-neutral-200 divide-y divide-neutral-200/60 overflow-hidden">
          {linkedDegrees.map((lc) => (
            <li
              key={lc.degree.id}
              className="flex items-center gap-3 px-3.5 py-2.5 text-sm bg-neutral-0"
            >
              <span className="font-mono font-semibold text-neutral-500 w-7 text-xs">
                #{String(lc.orderIndex + 1).padStart(2, '0')}
              </span>
              <span className="flex-1 truncate text-neutral-900 font-medium">
                {lc.degree.title}
              </span>
              <span className="rounded-full bg-neutral-100 text-neutral-600 px-2.5 py-0.5 text-[11px] font-semibold">
                {lc.degree.status}
              </span>
              <button
                type="button"
                onClick={() => removeMutation.mutate(lc.degree.id)}
                disabled={removeMutation.isPending}
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors disabled:opacity-30"
                title="从学位移除"
              >
                <XCircle className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div>
        <label htmlFor={degreeSearchId} className="sr-only">
          搜索学位
        </label>
        <input
          id={degreeSearchId}
          type="text"
          value={degreeSearch}
          onChange={(e) => setDegreeSearch(e.target.value)}
          placeholder="搜索学位..."
          className={cn(ADMIN_INPUT_CLASS, 'mb-2.5')}
        />
        <div className="max-h-48 overflow-y-auto rounded-xl border border-neutral-200 divide-y divide-neutral-200/60">
          {filteredCandidates.length === 0 ? (
            <div className="p-4 text-center text-xs text-neutral-500">
              {candidates.length === 0 ? '已加入所有学位' : '无匹配学位'}
            </div>
          ) : (
            filteredCandidates.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setPendingAdd(d.id);
                  linkMutation.mutate(d.id, {
                    onSettled: () => setPendingAdd(null),
                  });
                }}
                disabled={linkMutation.isPending && pendingAdd === d.id}
                className="w-full flex items-center gap-2 px-3.5 py-2.5 text-left text-sm bg-neutral-0 text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                <span className="flex-1 truncate">{d.title}</span>
                {pendingAdd === d.id && linkMutation.isPending && (
                  <span className="text-xs text-neutral-500">加入中…</span>
                )}
              </button>
            ))
          )}
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          点击 + 把此课程追加到学位末尾（append 语义）。如需精确排序，请到「学习路径管理」编辑。
        </p>
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// ModulesTab — 课程模块树 + 课时管理(后端 chapter 字段保持兼容)
// ──────────────────────────────────────────────────────────────────────

function ChaptersTab({ courseId }: { courseId: string }) {
  const queryClient = useQueryClient();
  const { chaptersQuery } = useCourseEdit(courseId);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [activeLesson, setActiveLesson] = useState<{ chapterId: string; lesson: ChapterLesson } | null>(null);
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [mobileChaptersOpen, setMobileChaptersOpen] = useState(false);
  // P2-3 a11y: 新模块标题输入框的可访问名
  const newChapterTitleId = useId();
  useDirtyForm(!!newChapterTitle.trim());

  const chapters = chaptersQuery.data ?? [];

  const totalLessons = chapters.reduce((s, c) => s + c.lessons.length, 0);

  const createChapter = useMutation({
    mutationFn: (title: string) => coursesAdminApi.createChapter(courseId, { title }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters', courseId] });
      setNewChapterTitle('');
    },
  });

  const deleteChapter = useMutation({
    mutationFn: (id: string) => coursesAdminApi.deleteChapter(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters', courseId] });
    },
  });

  const deleteLesson = useMutation({
    mutationFn: ({ lessonId }: { chapterId: string; lessonId: string }) =>
      coursesAdminApi.deleteLesson(lessonId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters', courseId] });
    },
  });

  const addLesson = useMutation({
    mutationFn: ({ chapterId, title }: { chapterId: string; title: string }) =>
      coursesAdminApi.createLesson(chapterId, { title }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters', courseId] });
    },
  });

  if (chaptersQuery.isLoading) {
    return <div className="p-8 text-center text-sm text-neutral-500">加载课程模块中…</div>;
  }
  if (chaptersQuery.isError) {
    return (
      <div className="p-8 text-center text-sm text-danger-700">
        加载失败：{(chaptersQuery.error as any)?.message ?? '未知错误'}
      </div>
    );
  }

  return (
    <div className={cn(ADMIN_CARD_CLASS, 'grid grid-cols-1 lg:grid-cols-[320px_1fr] overflow-hidden min-h-[500px]')}>
      {/* 课程模块树 — < lg 默认 hidden,点 mobile 按钮后显示在 lesson 编辑区上方 */}
      <aside
        className={cn(
          'bg-neutral-0 border-neutral-200/80 flex flex-col',
          mobileChaptersOpen ? 'border-b lg:border-b-0 lg:border-r' : 'hidden lg:flex lg:border-r',
        )}
      >
        <div className="p-3.5 border-b border-neutral-200/80">
          <h3 className="text-sm font-semibold text-neutral-900 mb-2.5">课程模块</h3>
          <div className="flex items-center gap-1.5">
            <label htmlFor={newChapterTitleId} className="sr-only">
              新模块标题
            </label>
            <input
              id={newChapterTitleId}
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              placeholder="新模块标题"
              className="flex-1 h-9 px-3 rounded-xl border border-neutral-200 bg-neutral-50/70 text-xs text-neutral-900 placeholder:text-neutral-500 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
            <AdminButton
              variant="primary"
              size="sm"
              disabled={!newChapterTitle.trim() || createChapter.isPending}
              onClick={() => createChapter.mutate(newChapterTitle.trim())}
            >
              + 模块
            </AdminButton>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {chapters.length === 0 && (
            <div className="text-xs text-neutral-500 p-4 text-center">
              暂无模块 · 在上方添加
            </div>
          )}
          {chapters.map((c, idx) => {
            const isOpen = expanded[c.id] ?? idx === 0;
            return (
              <div key={c.id}>
                <div className="flex items-center gap-1.5 p-1.5 rounded-lg hover:bg-neutral-50 transition-colors">
                  <button
                    type="button"
                    onClick={() => setExpanded({ ...expanded, [c.id]: !isOpen })}
                    className="p-0.5 text-neutral-500 hover:text-neutral-900"
                  >
                    {isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  <span className="w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center bg-neutral-100 text-neutral-600 shrink-0">
                    {idx + 1}
                  </span>
                  <span className="flex-1 font-medium text-sm text-neutral-900 truncate" title={c.title}>
                    {c.title}
                  </span>
                  <span className="text-xs text-neutral-500 font-mono">{c.lessons.length}</span>
                  <button
                    onClick={() => {
                      if (confirm(`删除模块「${c.title}」？将级联软删其下 ${c.lessons.length} 个课时`)) {
                        deleteChapter.mutate(c.id);
                      }
                    }}
                    className="p-1 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                    title="删除"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {isOpen && (
                  <div className="ml-6 pl-2.5 border-l border-neutral-200 space-y-0.5 mt-1">
                    {c.lessons.map((l) => (
                      <div
                        key={l.id}
                        className={cn(
                          'flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors',
                          activeLesson?.lesson.id === l.id
                            ? 'bg-brand-50 text-brand-900 font-semibold'
                            : 'hover:bg-neutral-100 text-neutral-700',
                        )}
                        onClick={() => {
                          setActiveLesson({ chapterId: c.id, lesson: l });
                          setMobileChaptersOpen(false);
                        }}
                      >
                        <VideoIcon className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                        <span className="flex-1 truncate" title={l.title}>{l.title}</span>
                        {l.isPreview && (
                          <span className="rounded-full bg-brand-100 text-brand-900 px-2 py-0.5 text-[10px] font-semibold">
                            试看
                          </span>
                        )}
                      </div>
                    ))}
                    <NewLessonRow chapterId={c.id} onAdd={(title) => addLesson.mutate({ chapterId: c.id, title })} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="p-3.5 border-t border-neutral-200/80 text-xs text-neutral-500">
          共 {chapters.length} 个模块 · {totalLessons} 个课时
        </div>
      </aside>

      <div className="bg-neutral-50/50 p-4 sm:p-5">
        {/* mobile 模块树 toggle — < lg 显示,≥ lg 隐藏 */}
        <div className="lg:hidden mb-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileChaptersOpen(!mobileChaptersOpen)}
            aria-expanded={mobileChaptersOpen}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-full border border-neutral-200 bg-neutral-0 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            {mobileChaptersOpen ? '收起模块' : `模块 (${chapters.length})`}
          </button>
          {activeLesson && (
            <span className="text-xs text-neutral-500 truncate">
              当前编辑：{activeLesson.lesson.title}
            </span>
          )}
        </div>
        {activeLesson ? (
          <LessonDetail
            key={activeLesson.lesson.id}
            lesson={activeLesson.lesson}
            onDelete={() => {
              if (confirm(`删除课时「${activeLesson.lesson.title}」？`)) {
                deleteLesson.mutate(
                  { chapterId: activeLesson.chapterId, lessonId: activeLesson.lesson.id },
                  { onSuccess: () => setActiveLesson(null) },
                );
              }
            }}
          />
        ) : (
          <div className="h-full flex items-center justify-center text-sm text-neutral-500">
            <div className="text-center">
              <VideoIcon className="w-10 h-10 mx-auto mb-2 text-neutral-500" />
              点击左侧课时查看 / 编辑元数据
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NewLessonRow({ chapterId: _chapterId, onAdd }: { chapterId: string; onAdd: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  // P2-3 a11y: 每个章节一行, 用 useId 保证 id 不重复
  const titleId = useId();
  useDirtyForm(open && !!title.trim());
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full text-left px-2 py-1.5 rounded-lg text-xs font-medium text-neutral-500 hover:text-brand-900 hover:bg-brand-50 transition-colors"
      >
        + 添加课时
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1 p-1">
      <label htmlFor={titleId} className="sr-only">
        新课时标题
      </label>
      <input
        id={titleId}
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && title.trim()) {
            onAdd(title.trim());
            setTitle('');
            setOpen(false);
          } else if (e.key === 'Escape') {
            setOpen(false);
            setTitle('');
          }
        }}
        placeholder="新课时标题"
        className="flex-1 h-7 px-2.5 rounded-lg border border-neutral-200 bg-neutral-0 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
      />
      <button
        onClick={() => {
          if (title.trim()) {
            onAdd(title.trim());
            setTitle('');
            setOpen(false);
          }
        }}
        className="px-2.5 h-7 rounded-lg bg-brand-700 text-ink-fg dark:text-neutral-950 text-xs font-semibold hover:bg-brand-900 transition-colors"
      >
        +
      </button>
      <button
        onClick={() => { setOpen(false); setTitle(''); }}
        className="p-1 h-7 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
}

function LessonDetail({ lesson, onDelete }: { lesson: ChapterLesson; onDelete: () => void }) {
  const queryClient = useQueryClient();
  const [importing,setImporting]=useState(false);
  const [title, setTitle] = useState(lesson.title);
  const [description, setDescription] = useState(lesson.description ?? '');
  const [videoUrl, setVideoUrl] = useState(lesson.videoUrl ?? '');
  const [isPreview, setIsPreview] = useState(lesson.isPreview);

  // 资源管理(v1.3.0)
  const [addingResource, setAddingResource] = useState(false);
  const [newResource, setNewResource] = useState<{ title: string; url: string; type: ResourceType }>({
    title: '',
    url: '',
    type: 'pdf',
  });
  // P2-3 a11y: 附加资源表单的三个控件(每个课时一份, 用 useId 保证 id 不重复)
  const resourceTitleId = useId();
  const resourceTypeId = useId();
  const resourceUrlId = useId();

  const [baseline, setBaseline] = useState({ title, description, videoUrl, isPreview });
  const lessonForm = { title, description, videoUrl, isPreview };
  const dirty = hasChanges(lessonForm, baseline);
  useDirtyForm(dirty || importing || !!newResource.title || !!newResource.url);

  // 资源:优先用 lesson.resources(章节树一次拉到位),否则单独拉
  const resourcesQuery = useQuery({
    queryKey: ['admin-lesson-resources', lesson.id],
    queryFn: () => coursesAdminApi.listResources(lesson.id),
    initialData: lesson.resources,
  });

  const save = useMutation({
    mutationFn: (fields: typeof lessonForm) => coursesAdminApi.updateLesson(lesson.id, fields),
    onSuccess: (_, fields) => {
      setBaseline(fields);
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters'] });
    },
  });

  const createResource = useMutation({
    mutationFn: () => coursesAdminApi.createResource(lesson.id, { ...newResource, isLocked: true }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-lesson-resources', lesson.id] });
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters'] });
      setAddingResource(false);
      setNewResource({ title: '', url: '', type: 'pdf' });
    },
  });

  const deleteResource = useMutation({
    mutationFn: (id: string) => coursesAdminApi.deleteResource(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-lesson-resources', lesson.id] });
      queryClient.invalidateQueries({ queryKey: ['admin-course-chapters'] });
    },
  });

  const resources = resourcesQuery.data ?? [];

  return (
    <div className={cn(ADMIN_CARD_CLASS, 'p-5 sm:p-6')}>
      <h3 className="text-sm font-semibold text-neutral-900 mb-4">课时详情</h3>
      <div className="space-y-4">
        <AdminField label="标题" value={title} onChange={setTitle} required />
        <div>
          <AdminField
            label="视频 URL"
            value={videoUrl}
            onChange={setVideoUrl}
            placeholder="https://cdn.example.com/lessons/...mp4"
          />
          {/* 2026-07-24 P0: 视频上传 (presigned MinIO/S3) */}
          <div className="mt-2 flex items-center gap-2 text-xs text-neutral-500">
            <span>或</span>
            <FileUploadButton
              scope="lesson-video"
              refId={lesson.id}
              label="上传视频文件"
              accept="video/mp4,video/webm,video/quicktime"
              onUploaded={(publicUrl) => setVideoUrl(publicUrl)}
              existingUrl={videoUrl}
              onClear={() => {
                setVideoUrl('');
                // 清除时立即落库, 否则只清了本地 state, 保存前刷新会复活旧 URL
                coursesAdminApi
                  .updateLesson(lesson.id, { videoUrl: '' })
                  .catch(() => {
                    // 落库失败不阻塞 UI, 用户仍可手动保存
                  });
              }}
            />
          </div>
        </div>
        <MarkdownEditor publicImages imageScope="editor-image" onBusyChange={setImporting} label="描述 / 笔记" value={description} onChange={setDescription} />
        <label className="inline-flex items-center gap-2 text-sm cursor-pointer text-neutral-700">
          <input
            type="checkbox"
            checked={isPreview}
            onChange={(e) => setIsPreview(e.target.checked)}
            className="w-4 h-4 accent-brand-700"
          />
          <span>设为试看课时（未报名可看）</span>
        </label>
      </div>
      <div className="mt-5 flex items-center gap-2 pt-4 border-t border-neutral-200/80">
        <AdminButton
          variant="primary"
          size="sm"
          onClick={() => save.mutate(lessonForm)}
          disabled={importing || save.isPending}
        >
          {save.isPending ? '保存中…' : '保存课时'}
        </AdminButton>
        <AdminButton variant="danger" size="sm" onClick={onDelete}>
          删除课时
        </AdminButton>
        {save.isError && <span role="alert">{extractErrorMessage(save.error, '保存失败，请重试')}</span>}
        {save.isSuccess && !dirty && (
          <span className="inline-flex rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
            已保存
          </span>
        )}
        {save.isError && <span className="text-xs text-danger-700">保存失败</span>}
      </div>

      {/* 资源管理 v1.3.0 */}
      <div className="mt-6 pt-5 border-t border-neutral-200/80">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-sm font-semibold text-neutral-900">附加资源 · {resources.length}</h4>
          {!addingResource && (
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => setAddingResource(true)}
            >
              添加资源
            </AdminButton>
          )}
        </div>

        {addingResource && (
          <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-4 mb-3 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <label htmlFor={resourceTitleId} className="sr-only">
                资源标题
              </label>
              <input
                id={resourceTitleId}
                autoFocus
                value={newResource.title}
                onChange={(e) => setNewResource({ ...newResource, title: e.target.value })}
                placeholder="资源标题"
                className={ADMIN_INPUT_CLASS}
              />
              <label htmlFor={resourceTypeId} className="sr-only">
                资源类型
              </label>
              <select
                id={resourceTypeId}
                value={newResource.type}
                onChange={(e) => setNewResource({ ...newResource, type: e.target.value as ResourceType })}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="pdf">PDF</option>
                <option value="code">代码</option>
                <option value="link">链接</option>
                <option value="video">视频</option>
                <option value="audio">音频</option>
              </select>
              <label htmlFor={resourceUrlId} className="sr-only">
                资源链接
              </label>
              <input
                id={resourceUrlId}
                value={newResource.url}
                onChange={(e) => setNewResource({ ...newResource, url: e.target.value })}
                placeholder="https://..."
                className={cn(ADMIN_INPUT_CLASS, 'font-mono')}
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-500">
              <span>或上传文件：</span>
              <FileUploadButton
                scope="resource"
                refId={lesson.id}
                label="上传资源"
                accept="application/pdf,application/zip,video/mp4,audio/mpeg"
                onUploaded={(publicUrl) => setNewResource({ ...newResource, url: publicUrl })}
                existingUrl={newResource.url}
                onClear={() => setNewResource({ ...newResource, url: '' })}
              />
            </div>
            <div className="flex items-center gap-2">
              <AdminButton
                variant="primary"
                size="sm"
                disabled={!newResource.title || !newResource.url || createResource.isPending}
                onClick={() => createResource.mutate()}
              >
                {createResource.isPending ? '保存中…' : '保存'}
              </AdminButton>
              <AdminButton
                variant="secondary"
                size="sm"
                onClick={() => {
                  setAddingResource(false);
                  setNewResource({ title: '', url: '', type: 'pdf' });
                }}
              >
                取消
              </AdminButton>
            </div>
          </div>
        )}

        {resources.length === 0 && !addingResource ? (
          <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-xs text-neutral-500">
            暂无资源 · 点击「添加资源」挂 PDF / 代码 / 链接
          </div>
        ) : (
          <div className="space-y-2">
            {resources.map((r) => (
              <div
                key={r.id}
                className="flex items-center gap-2.5 p-2.5 rounded-xl border border-neutral-200 bg-neutral-0 group"
              >
                <span
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-brand-50 text-brand-900 text-[10px] font-bold uppercase shrink-0"
                  title={r.type}
                >
                  {r.type.slice(0, 3)}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-neutral-900 truncate" title={r.title}>
                    {r.title}
                  </div>
                  <div className="text-xs font-mono text-neutral-500 truncate" title={r.url}>
                    {r.url}
                  </div>
                </div>
                {r.isLocked ? (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-neutral-100 text-neutral-600 px-2.5 py-0.5 text-[11px] font-semibold"
                    title="报名后解锁"
                  >
                    <Lock className="w-3 h-3" /> 锁
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold"
                    title="公开"
                  >
                    <Unlock className="w-3 h-3" /> 公开
                  </span>
                )}
                <a
                  href={r.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                  title="在新窗口打开"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={() => {
                    if (confirm(`删除资源「${r.title}」?`)) {
                      deleteResource.mutate(r.id);
                    }
                  }}
                  className="p-1.5 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                  title="删除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const EMPTY_PRACTICE_FORM = {
  title: '',
  description: '',
  projectUrl: '',
  difficulty: 'beginner' as ProjectDifficulty,
  estimatedTime: '60',
  projectType: 'notebook' as ProjectType,
  orderIndex: '0',
  tags: '',
  requirements: '',
  objectives: '',
  isActive: true,
};

function PracticesTab({ courseId }: { courseId: string }) {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importing,setImporting]=useState(false);
  const [form, setForm] = useState(EMPTY_PRACTICE_FORM);
  const [baseline, setBaseline] = useState(EMPTY_PRACTICE_FORM);
  useDirtyForm(importing || hasChanges(form, baseline));

  const projectsQuery = useQuery({
    queryKey: ['admin-practices', courseId],
    queryFn: () => practicesApi.getAdminProjectsByCourse(courseId),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-practices', courseId] });
    queryClient.invalidateQueries({ queryKey: ['practices', 'course', courseId] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        projectUrl: form.projectUrl.trim(),
        difficulty: form.difficulty,
        estimatedTime: Number(form.estimatedTime),
        projectType: form.projectType,
        orderIndex: Number(form.orderIndex),
        tags: form.tags.trim() || undefined,
        requirements: form.requirements.trim() || undefined,
        objectives: form.objectives.trim() || undefined,
        isActive: form.isActive,
      };
      if (editingId) return practicesApi.updateProject(editingId, payload);
      return practicesApi.createProject({ courseId, ...payload });
    },
    onSuccess: () => {
      refresh();
      setEditingId(null);
      setForm(EMPTY_PRACTICE_FORM);
      setBaseline(EMPTY_PRACTICE_FORM);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => practicesApi.deleteProject(id),
    onSuccess: refresh,
  });

  const editProject = (project: PracticeProject) => {
    setEditingId(project.id);
    const next = {
      title: project.title,
      description: project.description,
      projectUrl: project.projectUrl,
      difficulty: project.difficulty,
      estimatedTime: String(project.estimatedTime),
      projectType: project.projectType,
      orderIndex: String(project.orderIndex),
      tags: project.tags ?? '',
      requirements: project.requirements ?? '',
      objectives: project.objectives ?? '',
      isActive: project.isActive,
    };
    setBaseline(next);
    setForm(next);
  };

  const canSave = !importing && form.title.trim() && form.description.trim() && form.projectUrl.trim()
    && Number(form.estimatedTime) > 0 && Number.isInteger(Number(form.estimatedTime));

  return (
    <div className="space-y-6">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) saveMutation.mutate();
        }}
        className={cn(ADMIN_CARD_CLASS, 'p-6 space-y-4')}
      >
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-neutral-900">
              {editingId ? '编辑实践项目' : '新增实践项目'}
            </h3>
            <p className="text-xs text-neutral-500 mt-1">
              发布后，已报名学员可在课程详情页开始并完成项目。
            </p>
          </div>
          {editingId && (
            <AdminButton
              variant="secondary"
              size="sm"
              onClick={() => { setEditingId(null); setForm(EMPTY_PRACTICE_FORM); setBaseline(EMPTY_PRACTICE_FORM); }}
            >
              取消编辑
            </AdminButton>
          )}
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <AdminField label="项目名称" value={form.title} onChange={(title) => setForm((v) => ({ ...v, title }))} required />
          <AdminField label="项目地址" value={form.projectUrl} onChange={(projectUrl) => setForm((v) => ({ ...v, projectUrl }))} type="url" required />
        </div>
        <MarkdownEditor publicImages imageScope="editor-image" onBusyChange={setImporting} label="项目说明" value={form.description} onChange={(description) => setForm((v) => ({ ...v, description }))} required />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <AdminSelect
            label="难度"
            value={form.difficulty}
            onChange={(difficulty) => setForm((v) => ({ ...v, difficulty: difficulty as ProjectDifficulty }))}
            options={[
              { value: 'beginner', label: '入门' },
              { value: 'intermediate', label: '进阶' },
              { value: 'advanced', label: '高级' },
              { value: 'expert', label: '专家' },
            ]}
          />
          <AdminSelect
            label="项目类型"
            value={form.projectType}
            onChange={(projectType) => setForm((v) => ({ ...v, projectType: projectType as ProjectType }))}
            options={[
              { value: 'notebook', label: 'Notebook' },
              { value: 'model_deployment', label: '模型部署' },
              { value: 'model_training', label: '模型训练' },
              { value: 'model_inference', label: '模型推理' },
              { value: 'api_integration', label: 'API 集成' },
              { value: 'sandbox', label: '沙盒' },
              { value: 'repository', label: '代码仓库' },
              { value: 'csghub_space', label: 'CSGHub Space' },
            ]}
          />
          <AdminField label="预计分钟" value={form.estimatedTime} onChange={(estimatedTime) => setForm((v) => ({ ...v, estimatedTime }))} type="number" required />
          <AdminField label="排序" value={form.orderIndex} onChange={(orderIndex) => setForm((v) => ({ ...v, orderIndex }))} type="number" />
        </div>
        <AdminField label="标签" value={form.tags} onChange={(tags) => setForm((v) => ({ ...v, tags }))} placeholder="例如：部署, API, Python" />
        <div className="grid sm:grid-cols-2 gap-4">
          <AdminField label="学习目标" value={form.objectives} onChange={(objectives) => setForm((v) => ({ ...v, objectives }))} multiline />
          <AdminField label="完成要求" value={form.requirements} onChange={(requirements) => setForm((v) => ({ ...v, requirements }))} multiline />
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(event) => setForm((v) => ({ ...v, isActive: event.target.checked }))}
            className="w-4 h-4 accent-brand-700"
          />
          对学员可见
        </label>
        <div className="flex items-center gap-3">
          <AdminButton type="submit" disabled={!canSave || saveMutation.isPending}>
            {saveMutation.isPending ? '保存中…' : editingId ? '保存修改' : '创建项目'}
          </AdminButton>
          {saveMutation.isError && (
            <span className="text-xs text-danger-700">
              保存失败：{(saveMutation.error as any)?.message}
            </span>
          )}
        </div>
      </form>

      <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
        <div className="px-5 py-3.5 border-b border-neutral-200/80 bg-neutral-50 font-semibold text-xs text-neutral-500">
          实践项目 · {projectsQuery.data?.length ?? 0}
        </div>
        {projectsQuery.isLoading ? (
          <div className="p-8 text-center text-sm text-neutral-500">加载中…</div>
        ) : projectsQuery.isError ? (
          <div className="p-8 text-center text-sm text-danger-700">
            加载失败：{(projectsQuery.error as any)?.message}
          </div>
        ) : projectsQuery.data?.length ? (
          projectsQuery.data.map((project) => (
            <div
              key={project.id}
              className="px-5 py-4 border-b border-neutral-200/60 last:border-b-0 flex items-start justify-between gap-4 hover:bg-neutral-50/70 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sm text-neutral-900">{project.title}</span>
                  <span className="rounded-full bg-brand-50 text-brand-900 px-2.5 py-0.5 text-[11px] font-semibold">
                    {project.difficulty}
                  </span>
                  {!project.isActive && (
                    <span className="rounded-full bg-neutral-100 text-neutral-600 px-2.5 py-0.5 text-[11px] font-semibold">
                      未发布
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-500 mt-1 line-clamp-2">{markdownSummary(project.description)}</p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  onClick={() => editProject(project)}
                  className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                  title="编辑"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => { if (confirm(`删除实践项目「${project.title}」?`)) deleteMutation.mutate(project.id); }}
                  className="p-2 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                  title="删除"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="p-8 text-center text-sm text-neutral-500">暂无实践项目，请在上方创建。</div>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// PricingTab — 价格(接 PATCH /api/v1/courses/:id 真后端)
// ──────────────────────────────────────────────────────────────────────

function PricingTab({ courseId }: { courseId: string }) {
  const { courseQuery, updateCourse } = useCourseEdit(courseId);
  const course = courseQuery.data;
  const { value, setDraft, dirty, saved } = useCourseDraft({
    costType: course?.costType ?? 'free', price: course?.price ?? 0,
  });
  const { costType, price } = value;

  if (courseQuery.isLoading) return <div className="p-8 text-center text-sm text-neutral-600">加载中…</div>;

  const save = () => {
    updateCourse.mutate(
      { costType, price: costType === 'free' ? 0 : price },
      { onSuccess: saved },
    );
  };

  const plans = [
    { id: 'free' as const, title: '免费', sub: '全部课程模块对所有人开放', priceHint: '¥ 0' },
    { id: 'paid' as const, title: '付费买断', sub: '一次付费，永久学习', priceHint: `¥ ${price}` },
    { id: 'charity' as const, title: '公益', sub: '自由付费，部分收入捐赠', priceHint: '¥ 0+ 自定' },
  ];

  return (
    <div className="space-y-4">
      <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
        <h3 className="text-sm font-semibold text-neutral-900 mb-0.5">价格模式</h3>
        <p className="text-xs text-neutral-500 mb-4">选择主要定价方式</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {plans.map((p) => {
            const active = costType === p.id;
            return (
              <label
                key={p.id}
                className={cn(
                  'p-4 rounded-xl border cursor-pointer transition-colors',
                  active
                    ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500/20'
                    : 'border-neutral-200 bg-neutral-0 hover:border-neutral-300 hover:bg-neutral-50/60',
                )}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="plan"
                    checked={active}
                    onChange={() => setDraft({ costType: p.id, price })}
                    className="w-4 h-4 accent-brand-700"
                  />
                  <span className="text-sm font-semibold text-neutral-900">{p.title}</span>
                </div>
                <p className="mt-1.5 text-xs text-neutral-500">{p.sub}</p>
                <p className="mt-2.5 text-base font-mono font-bold text-neutral-900 tabular-nums">
                  {p.priceHint}
                </p>
              </label>
            );
          })}
        </div>
      </div>

      {costType === 'paid' && (
        <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
          <h3 className="text-sm font-semibold text-neutral-900 mb-4">买断定价</h3>
          <AdminField
            label="售价 (¥)"
            type="number"
            value={String(price)}
            onChange={(v) => setDraft({ costType, price: Number(v) })}
          />
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <AdminButton variant="primary" size="sm" onClick={save} disabled={updateCourse.isPending}>
          {updateCourse.isPending ? '保存中…' : '保存修改'}
        </AdminButton>
        {updateCourse.isError && (
          <span role="alert" className="text-sm text-danger-700">{extractErrorMessage(updateCourse.error, '保存失败，请重试')}</span>
        )}
        {updateCourse.isSuccess && !dirty && (
          <span className="inline-flex rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
            已保存
          </span>
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// PublishTab — 发布设置(接 PATCH /api/v1/courses/:id 真后端)
// ──────────────────────────────────────────────────────────────────────

// ──────────────────────────────────────────────────────────────────────
// 讲师挂载 tab (2026-08-04 新增)
//  - 列出当前讲师/导师 link
//  - 增 (POST /admin/courses/:id/instructors)
//  - 删 (DELETE /admin/courses/:id/instructors/:linkId)
//  - 同步 (PUT /admin/courses/:id/instructors) — 整组覆盖
//  注: 这里只调 instructors 模块的 API, 不动 course.instructor 字符串 (那字段做 fallback)
// ──────────────────────────────────────────────────────────────────────

interface CourseInstructorLinkFull {
  id: string;
  courseId: string;
  instructorId: string;
  role: 'instructor' | 'mentor';
  isPrimary: boolean;
  orderIndex: number;
  instructor: {
    id: string;
    slug: string;
    name: string;
    title: string | null;
    avatarUrl: string | null;
    publishedAt: string | null;
  };
}

function InstructorsTab({ courseId }: { courseId: string }) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [newInstructorId, setNewInstructorId] = useState('');
  const [newRole, setNewRole] = useState<'instructor' | 'mentor'>('instructor');
  const [newIsPrimary, setNewIsPrimary] = useState(false);
  const [pendingUnlink, setPendingUnlink] = useState<CourseInstructorLinkFull | null>(null);

  useDirtyForm(!!newInstructorId || newIsPrimary || newRole !== 'instructor');

  // 当前课程下所有讲师 link
  const linksQuery = useQuery({
    queryKey: ['admin-course-instructors', courseId],
    queryFn: async () => {
      const { data } = await api.get<CourseInstructorLinkFull[]>(`/api/v1/admin/courses/${courseId}/instructors`);
      return data;
    },
  });

  // 所有讲师 (下拉选项)
  const allInstructorsQuery = useQuery({
    queryKey: ['admin-instructors', { forSelect: true }],
    queryFn: () => instructorsApi.adminList({ limit: 200 }),
  });

  const linkMutation = useMutation({
    mutationFn: (payload: { instructorId: string; role: 'instructor' | 'mentor'; isPrimary: boolean }) =>
      api.post(`/api/v1/admin/courses/${courseId}/instructors`, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-instructors', courseId] });
      queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      showToast('讲师已挂载', 'success');
      setNewInstructorId('');
      setNewRole('instructor');
      setNewIsPrimary(false);
    },
    onError: (e: any) => showToast(`挂载失败: ${e?.response?.data?.message ?? e.message}`, 'error'),
  });

  const unlinkMutation = useMutation({
    mutationFn: (linkId: string) => api.delete(`/api/v1/admin/courses/${courseId}/instructors/${linkId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-course-instructors', courseId] });
      showToast('已解除', 'success');
      setPendingUnlink(null);
    },
    onError: (e: any) => showToast(`解除失败: ${e?.response?.data?.message ?? e.message}`, 'error'),
  });

  if (linksQuery.isLoading || allInstructorsQuery.isLoading) {
    return <div className="p-8 text-center text-sm text-neutral-600">加载中…</div>;
  }

  const links = linksQuery.data ?? [];
  const allInstructors = allInstructorsQuery.data?.items ?? [];
  const linkedIds = new Set(links.map((l) => l.instructorId));
  const availableInstructors = allInstructors.filter((i) => !linkedIds.has(i.id));

  return (
    <div className="space-y-6">
      {/* 当前挂载列表 */}
      <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
        <h3 className="text-sm font-semibold text-neutral-900 mb-3">
          当前讲师 / 导师 ({links.length})
        </h3>
        {links.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
            还没有挂载讲师。
          </div>
        ) : (
          <div className="rounded-xl border border-neutral-200 divide-y divide-neutral-200/60 overflow-hidden">
            {links.map((link) => (
              <div key={link.id} className="flex items-center gap-4 p-3.5 bg-neutral-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-700 text-sm font-bold text-ink-fg">
                  {link.instructor.avatarUrl ? (
                    <img src={link.instructor.avatarUrl} alt={link.instructor.name} className="h-full w-full object-cover" />
                  ) : (
                    link.instructor.name.charAt(0)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-neutral-900">{link.instructor.name}</span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                        link.role === 'mentor'
                          ? 'bg-neutral-100 text-neutral-700'
                          : 'bg-brand-50 text-brand-900',
                      )}
                    >
                      {link.role === 'mentor' ? '导师' : link.isPrimary ? '主讲' : '讲师'}
                    </span>
                    {!link.instructor.publishedAt && (
                      <span className="rounded-full bg-warning-100 text-warning-700 px-2.5 py-0.5 text-[11px] font-semibold">
                        草稿
                      </span>
                    )}
                  </div>
                  {link.instructor.title && (
                    <div className="text-xs text-neutral-500 mt-0.5">{link.instructor.title}</div>
                  )}
                </div>
                <AdminButton
                  variant="danger"
                  size="sm"
                  onClick={() => setPendingUnlink(link)}
                >
                  解除
                </AdminButton>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 新增挂载 */}
      <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
        <h3 className="text-sm font-semibold text-neutral-900 mb-3">挂载新讲师</h3>
        {availableInstructors.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 p-6 text-center text-sm text-neutral-500">
            {allInstructors.length === 0
              ? '还没有讲师，请先到「讲师管理」创建。'
              : '所有讲师都已挂载，解除一个再添加。'}
          </div>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex-1 min-w-[240px]">
              <div className="text-xs font-medium text-neutral-700 mb-1.5">选择讲师</div>
              <select
                value={newInstructorId}
                onChange={(e) => setNewInstructorId(e.target.value)}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="">— 选择 —</option>
                {availableInstructors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} {i.title ? `(${i.title})` : ''} {!i.publishedAt ? '· 草稿' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-[140px]">
              <div className="text-xs font-medium text-neutral-700 mb-1.5">角色</div>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'instructor' | 'mentor')}
                className={ADMIN_INPUT_CLASS}
              >
                <option value="instructor">主讲 / 讲师</option>
                <option value="mentor">导师</option>
              </select>
            </label>
            {newRole === 'instructor' && (
              <label className="inline-flex items-center gap-2 text-sm text-neutral-700 self-end pb-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIsPrimary}
                  onChange={(e) => setNewIsPrimary(e.target.checked)}
                  className="h-4 w-4 accent-brand-700"
                />
                <span>设为主讲</span>
              </label>
            )}
            <AdminButton
              disabled={!newInstructorId || linkMutation.isPending}
              onClick={() => {
                linkMutation.mutate({ instructorId: newInstructorId, role: newRole, isPrimary: newIsPrimary });
              }}
            >
              {linkMutation.isPending ? '挂载中…' : '挂载'}
            </AdminButton>
          </div>
        )}
        <p className="mt-3 text-xs text-neutral-500">
          注：同 (讲师, 角色) 重复挂载会更新 isPrimary / orderIndex；主讲 (instructor) 同 role 唯一，新挂为主讲会自动取消旧的。
        </p>
      </div>

      {pendingUnlink && (
        <ConfirmDialog
          open={!!pendingUnlink}
          onClose={() => setPendingUnlink(null)}
          title={`解除讲师 ${pendingUnlink.instructor.name}?`}
          description="解除后该讲师/导师不再出现在本课程中, 课程详情页会立即更新。"
          variant="danger"
          confirmText="解除"
          onConfirm={() => unlinkMutation.mutate(pendingUnlink.id)}
        />
      )}
    </div>
  );
}

function PublishTab({ courseId }: { courseId: string }) {
  const { courseQuery, updateCourse } = useCourseEdit(courseId);
  const course = courseQuery.data;
  const { value: { isPublished }, setDraft, dirty, saved } = useCourseDraft({
    isPublished: course?.status === 'published',
  });

  if (courseQuery.isLoading) return <div className="p-8 text-center text-sm text-neutral-500">加载中…</div>;

  const save = () => {
    updateCourse.mutate(
      { status: isPublished ? 'published' : 'unpublished' },
      { onSuccess: saved },
    );
  };

  return (
    <div className="space-y-4">
      <div className={cn(ADMIN_CARD_CLASS, 'p-6')}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-neutral-900">上下架状态</h3>
            <p className="text-xs text-neutral-500 mt-1">
              {isPublished ? '课程已发布，正在招生中' : '课程未发布，只有内部可见'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDraft({ isPublished: !isPublished })}
            className={cn(
              'relative w-12 h-7 rounded-full transition-colors',
              isPublished ? 'bg-brand-700' : 'bg-neutral-200',
            )}
            aria-pressed={isPublished}
            aria-label="上下架"
          >
            <span
              className={cn(
                'absolute top-0.5 left-0 w-6 h-6 bg-neutral-0 rounded-full shadow transition-transform',
                isPublished ? 'translate-x-5' : 'translate-x-0.5',
              )}
            />
          </button>
        </div>
      </div>
      <div className="flex items-center gap-2.5">
        <AdminButton variant="primary" size="sm" onClick={save} disabled={updateCourse.isPending}>
          {updateCourse.isPending ? '处理中…' : isPublished ? '发布课程' : '下架课程'}
        </AdminButton>
        {updateCourse.isError && (
          <span role="alert" className="text-sm text-danger-700">{extractErrorMessage(updateCourse.error, '保存失败，请重试')}</span>
        )}
        {updateCourse.isSuccess && !dirty && (
          <span className="inline-flex rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
            已保存
          </span>
        )}
      </div>
    </div>
  );
}

// ── 编辑模式主组件(改 inline) ───────────────────────────────────────────

function CourseEditInline({
  courseId,
  tab,
  onTabChange,
  onClose,
}: {
  courseId: string;
  tab: Tab;
  onTabChange: (t: Tab) => void;
  onClose: () => void;
}) {
  const { courseQuery, chaptersQuery } = useCourseEdit(courseId);
  const course = courseQuery.data;
  const chapters = chaptersQuery.data ?? [];
  const currentTab = tab;
  const [visited, setVisited] = useState<Tab[]>([tab]);
  useLayoutEffect(() => {
    setVisited(tabs => tabs.includes(tab) ? tabs : [...tabs, tab]);
  }, [tab]);
  const editor = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    editor.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [courseId]);

  if (!courseId) {
    return null;
  }

  const TABS_DYNAMIC: { id: Tab; label: string; count?: string }[] = [
    { id: 'info', label: '基本信息' },
    { id: 'instructors', label: '讲师挂载' },
    { id: 'chapters', label: '课程模块', count: `${chapters.length} 个模块` },
    { id: 'practices', label: '实践项目' },
    { id: 'pricing', label: '价格 / 试看' },
    { id: 'publish', label: '发布设置' },
  ];

  return (
    <div ref={editor} role="region" aria-label="编辑课程" tabIndex={-1} className={cn(ADMIN_CARD_CLASS, 'mt-6 overflow-hidden')}>
      <header className="bg-neutral-0 border-b border-neutral-200/80">
        <div className="px-5 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors shrink-0"
              aria-label="返回课程列表"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-neutral-900 truncate">
                {courseQuery.isLoading ? '加载中…' : course?.title ?? '未知课程'}
              </div>
              <div className="text-xs text-neutral-500 flex items-center gap-2 flex-wrap mt-0.5">
                <span>
                  课程 ID: <span className="font-mono">{courseId}</span>
                </span>
                {course && (
                  <>
                    <span>·</span>
                    <span
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-semibold inline-flex items-center gap-1.5',
                        course.status === 'published'
                          ? 'bg-success-100 text-success-700'
                          : 'bg-neutral-100 text-neutral-600',
                      )}
                    >
                      <span
                        className={cn(
                          'w-1.5 h-1.5 rounded-full',
                          course.status === 'published' ? 'bg-success-500' : 'bg-neutral-400',
                        )}
                      />
                      {course.status === 'published' ? '已发布' : '未发布'}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a href={`/courses/${courseId}`} target="_blank" rel="noopener noreferrer">
              <AdminButton variant="secondary" size="sm">
                查看公开页
              </AdminButton>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
              aria-label="关闭编辑"
              title="关闭编辑"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="px-5 sm:px-6 flex gap-6 overflow-x-auto text-sm">
          {TABS_DYNAMIC.map((t) => {
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onTabChange(t.id)}
                className={cn(
                  'py-3 border-b-2 whitespace-nowrap transition-colors',
                  active
                    ? 'border-brand-700 text-brand-900 font-semibold'
                    : 'border-transparent text-neutral-500 hover:text-neutral-900',
                )}
              >
                {t.label}
                {t.count && <span className="ml-1 text-xs text-neutral-500">· {t.count}</span>}
              </button>
            );
          })}
        </div>
      </header>

      <div className="px-5 sm:px-6 py-6 pb-10 bg-neutral-50/40">
        {courseQuery.isLoading && currentTab !== 'chapters' ? (
          <div className="p-8 text-center text-sm text-neutral-500">加载课程中…</div>
        ) : courseQuery.isError && !course ? (
          <div className="p-8 text-center text-sm text-danger-700">
            加载失败：{(courseQuery.error as any)?.message ?? '未知错误'}
          </div>
        ) : (
          // 首次访问才加载各页签，之后保留组件及其本地草稿。
          visited.map(key => {
            const Panel = COURSE_PANELS[key];
            return <div key={key} hidden={currentTab !== key}><Panel courseId={courseId} /></div>;
          })
        )}
      </div>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────
// 列表和编辑区交替显示，列表保持挂载以便返回时恢复焦点。
const COURSE_PANELS = {
  info: InfoTab,
  instructors: InstructorsTab,
  chapters: ChaptersTab,
  practices: PracticesTab,
  pricing: PricingTab,
  publish: PublishTab,
};

const VALID_TABS = Object.keys(COURSE_PANELS);

export function AdminCoursesPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') as Tab | null;
  const urlCourseId = params.get('id') ?? undefined;

  // 本地 edit state(列表点 edit 按钮触发)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTab, setEditingTab] = useState<Tab>('info');

  const dirtyForms = useRef(new Set<string>());
  const origin = useRef<{ button: HTMLButtonElement; y: number } | null>(null);
  const [discard, setDiscard] = useState<{ id: string | null; tab: Tab } | null>(null);

  useLayoutEffect(() => {
    if (editingId || !origin.current) return;
    const { button, y } = origin.current;
    button.focus({ preventScroll: true });
    window.scrollTo(0, y);
    origin.current = null;
  }, [editingId]);

  // 兼容旧链接。在同一页面切换课程前也要确认未保存的内容。
  useEffect(() => {
    if (!urlCourseId || !tab || !VALID_TABS.includes(tab)) return;
    if (editingId !== urlCourseId && dirtyForms.current.size) {
      setDiscard({ id: urlCourseId, tab });
    } else {
      setEditingId(urlCourseId);
      setEditingTab(tab);
    }
    setParams({}, { replace: true });
  }, [urlCourseId, tab, editingId, setParams]);

  return (
    <div>
      <div hidden={!!editingId}>
        <CourseListView
          onEdit={(id, button) => {
            origin.current = { button, y: window.scrollY };
            setEditingId(id);
            setEditingTab('info');
          }}
          isEditing={!!editingId}
        />
      </div>
      {editingId && (
        <DirtyForms.Provider value={dirtyForms.current}>
          <CourseEditInline
            key={editingId}
            courseId={editingId}
            tab={editingTab}
            onTabChange={setEditingTab}
            onClose={() => {
              if (dirtyForms.current.size) setDiscard({ id: null, tab: 'info' });
              else setEditingId(null);
            }}
          />
        </DirtyForms.Provider>
      )}
      {discard && (
        <ConfirmDialog
          open
          title="放弃未保存的修改？"
          description="当前课程还有未保存的修改，离开后将丢失。"
          confirmText="放弃修改"
          cancelText="继续编辑"
          onClose={() => setDiscard(null)}
          onConfirm={() => {
            setEditingId(discard.id);
            setEditingTab(discard.tab);
          }}
        />
      )}
    </div>
  );
}
