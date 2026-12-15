import { MarkdownEditor } from '../../components/MarkdownEditor';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2, Edit2, Sparkles, Check, X } from 'lucide-react';
import { useApiMutation } from '../../hooks/useApiMutation';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import api from '../../lib/api';
import { aiApi } from '../../lib/aiApi';
import { AiGeneratePanel } from '../../components/AiGeneratePanel';
import {
  AdminPageHeader,
  AdminField,
  AdminSelect,
  AdminButton,
  AdminLabel,
  ADMIN_INPUT_CLASS,
} from './components/AdminForm';

interface Degree {
  id: string;
  title: string;
  description?: string;
  learningPoints?: string | string[];
  icon?: string;
  costType: string;
  price: number;
  thumbnail?: string;
  status: string;
  // 后端 shapeDegree 返回 stepNumber + course 完整信息；这里宽口径只取需要的
  courses: Array<{
    id: string;
    title: string;
    orderIndex: number;
  }>;
}

interface CourseListItem {
  id: string;
  title: string;
  instructor?: string;
  status: string;
  costType: string;
}

const EMPTY_FORM = {
  title: '',
  description: '',
  learningPoints: '',
  price: 0,
  icon: 'sparkles',
  costType: 'paid',
  thumbnail: '',
  courseIds: [] as string[],
};

function learningPointsToString(v: string | string[] | undefined): string {
  if (!v) return '';
  if (Array.isArray(v)) return v.join('\n');
  try {
    const parsed = JSON.parse(v);
    if (Array.isArray(parsed)) return parsed.join('\n');
  } catch {
    // 不是 JSON 字符串,直接返回
  }
  return v;
}

function learningPointsToPayload(v: string): string[] {
  return v.split('\n').map((s) => s.trim()).filter(Boolean);
}

export function AdminDegreesPage() {
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importing,setImporting]=useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingDelete, setPendingDelete] = useState<Degree | null>(null);

  // P1-1: 拉取失败时不能退化成「暂无学习路径」空态 —— 管理员会把网络故障
  // 误读成「一个路径都没建」。错误态优先于空态。
  const {
    data: degrees,
    isLoading: degreesLoading,
    isError: degreesFailed,
    error: degreesError,
    refetch: refetchDegrees,
  } = useQuery({
    queryKey: ['admin-degrees'],
    queryFn: async () => {
      const { data } = await api.get<Degree[]>('/api/v1/degrees');
      return data;
    },
  });

  // 拉全量课程供选择(只显示 published, 草稿/归档对学位无意义)
  const { data: courses, isPending: coursesPending, isError: coursesFailed, refetch: retryCourses } = useQuery({
    queryKey: ['admin-courses-for-degree'],
    queryFn: async () => {
      const { data } = await api.get<CourseListItem[]>('/api/v1/courses?status=published');
      return data ?? [];
    },
  });

  const [courseSearch, setCourseSearch] = useState('');

  const filteredCourses = useMemo(() => {
    if (!courses) return [];
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) => c.title.toLowerCase().includes(q) || (c.instructor ?? '').toLowerCase().includes(q),
    );
  }, [courses, courseSearch]);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setIsCreating(false);
    setEditingId(null);
    setCourseSearch('');
  };

  const startEdit = (degree: Degree) => {
    setEditingId(degree.id);
    setForm({
      title: degree.title ?? '',
      description: degree.description ?? '',
      learningPoints: learningPointsToString(degree.learningPoints),
      price: degree.price ?? 0,
      icon: degree.icon ?? 'sparkles',
      costType: degree.costType ?? 'paid',
      thumbnail: degree.thumbnail ?? '',
      // 按后端返回的 orderIndex 排序, 还原选择顺序
      courseIds: [...(degree.courses ?? [])]
        .sort((a, b) => a.orderIndex - b.orderIndex)
        .map((c) => c.id),
    });
    setIsCreating(true);
  };

  const toggleCourse = (courseId: string) => {
    setForm((f) => {
      const has = f.courseIds.includes(courseId);
      return {
        ...f,
        courseIds: has ? f.courseIds.filter((id) => id !== courseId) : [...f.courseIds, courseId],
      };
    });
  };

  const moveCourse = (courseId: string, direction: -1 | 1) => {
    setForm((f) => {
      const idx = f.courseIds.indexOf(courseId);
      if (idx === -1) return f;
      const next = idx + direction;
      if (next < 0 || next >= f.courseIds.length) return f;
      const arr = [...f.courseIds];
      const [item] = arr.splice(idx, 1);
      arr.splice(next, 0, item);
      return { ...f, courseIds: arr };
    });
  };

  const createMutation = useApiMutation({
    mutationFn: (payload: any) => api.post('/api/v1/degrees', payload),
    successMessage: '学习路径已创建',
    invalidateKeys: [['admin-degrees'], ['degrees']],
  });

  // P2-4c: 路径更新 mutation
  const updateMutation = useApiMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) =>
      api.patch(`/api/v1/degrees/${id}`, payload),
    successMessage: '学习路径已更新',
    invalidateKeys: [['admin-degrees'], ['degrees']],
  });

  // 路径 ↔ 课程 绑定 (覆盖式, 顺序敏感)
  const linkCoursesMutation = useApiMutation({
    mutationFn: ({ id, courseIds }: { id: string; courseIds: string[] }) =>
      api.post(`/api/v1/degrees/${id}/courses`, {
        courses: courseIds.map((courseId, orderIndex) => ({ courseId, orderIndex })),
      }),
    successMessage: '课程已绑定',
    invalidateKeys: [['admin-degrees'], ['degrees']],
  });

  const deleteMutation = useApiMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/degrees/${id}`),
    successMessage: '学习路径已删除',
    invalidateKeys: [['admin-degrees'], ['degrees']],
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (importing) return;
    const payload = {
      title: form.title,
      description: form.description,
      learningPoints: JSON.stringify(learningPointsToPayload(form.learningPoints)),
      price: Number(form.price),
      icon: form.icon,
      costType: form.costType,
      thumbnail: form.thumbnail || undefined,
    };

    try {
      let degreeId = editingId;
      if (editingId) {
        await updateMutation.mutateAsync({ id: editingId, payload });
        // 更新走两步: 先改基本信息, 再整体替换课程绑定
        if (degreeId) {
          await linkCoursesMutation.mutateAsync({ id: degreeId, courseIds: form.courseIds });
        }
      } else {
        // 创建走单次请求: 后端在同一事务内完成 创建+绑定, 不会留下孤儿学位
        const res: any = await createMutation.mutateAsync({
          ...payload,
          courses: form.courseIds.map((courseId, orderIndex) => ({ courseId, orderIndex })),
        });
        degreeId = res?.data?.id ?? res?.id;
      }
      resetForm();
    } catch {
      // useApiMutation 内部已 toast
    }
  };

  const isSubmitting =
    createMutation.isPending ||
    updateMutation.isPending ||
    linkCoursesMutation.isPending;
  const isFormOpen = isCreating || !!editingId;

  return (
    <div>
      {/* Header */}
      <AdminPageHeader
        eyebrow="Admin · Learning Paths"
        title="学习路径管理"
        actions={
          <AdminButton
            onClick={() => {
              if (isFormOpen) resetForm();
              else setIsCreating(true);
            }}
          >
            <Plus className="w-4 h-4" /> {isFormOpen ? '取消' : '新增路径'}
          </AdminButton>
        }
      />

      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-6 mb-8 shadow-sm"
        >
          <h3 className="text-base font-bold text-neutral-900 mb-4">
            {editingId ? '编辑学习路径' : '新建学习路径'}
          </h3>

          {!editingId && (
            <AiGeneratePanel
              type="degree"
              placeholder="例：AI 全栈工程师 / 金融大模型应用专家 / 智能体开发"
              onGenerate={(topic, hint) => aiApi.generateDegree(topic, hint)}
              onApply={(draft) => {
                setForm((f) => ({
                  ...f,
                  title: draft.title ?? '',
                  description: draft.description ?? '',
                  learningPoints: draft.learningPoints ?? '',
                  price: draft.price ?? 0,
                  icon: draft.icon ?? 'sparkles',
                  costType: draft.costType ?? 'paid',
                  thumbnail: draft.thumbnail ?? '',
                }));
              }}
            />
          )}

          <AdminField
            label="学位标题"
            required
            value={form.title}
            onChange={(v) => setForm({ ...form, title: v })}
          />
          <div className="mt-4">
            <MarkdownEditor publicImages imageScope="editor-image" onBusyChange={setImporting}
              label="学位描述"
              required
              value={form.description}
              onChange={(description) => setForm(prev => ({ ...prev, description }))}
            />
          </div>
          <div className="grid md:grid-cols-3 gap-4 mt-4">
            <AdminField
              label="价格"
              type="number"
              value={String(form.price)}
              onChange={(v) => setForm({ ...form, price: Number(v) })}
            />
            <AdminField
              label="图标 (lucide 名)"
              value={form.icon}
              onChange={(v) => setForm({ ...form, icon: v })}
            />
            <AdminSelect
              label="类型"
              value={form.costType}
              onChange={(v) => setForm({ ...form, costType: v })}
              options={[
                { value: 'free', label: '免费' },
                { value: 'paid', label: '付费' },
                { value: 'charity', label: '公益' },
              ]}
            />
          </div>
          <div className="mt-4">
            <AdminField
              label="封面图 URL"
              value={form.thumbnail}
              onChange={(v) => setForm({ ...form, thumbnail: v })}
            />
          </div>
          <div className="mt-4">
            <AdminField
              label="学习要点（每行一个）"
              multiline
              rows={4}
              value={form.learningPoints}
              onChange={(v) => setForm({ ...form, learningPoints: v })}
            />
          </div>

          {/* 学位 ↔ 课程 绑定 (P0 修复: 加 course 选择 UI) */}
          <div className="mt-6 pt-5 border-t border-neutral-200">
            <AdminLabel htmlFor="admin-degree-course-search">
              绑定课程 ({form.courseIds.length} 门已选，顺序 = 学位学习路径)
            </AdminLabel>

            {/* 已选顺序(可上下移动 / 移除) */}
            {form.courseIds.length > 0 && (
              <ol className="mb-3 rounded-xl border border-neutral-200 divide-y divide-neutral-200/60 overflow-hidden">
                {form.courseIds.map((cid, idx) => {
                  const c = courses?.find((x) => x.id === cid);
                  return (
                    <li
                      key={cid}
                      className="flex items-center gap-2 px-3.5 py-2.5 text-sm bg-neutral-0"
                    >
                      <span className="font-mono text-xs font-semibold text-neutral-500 w-6">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="flex-1 truncate text-neutral-900 font-medium">
                        {c?.title ?? cid}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveCourse(cid, -1)}
                        disabled={idx === 0}
                        className="px-2 py-1 text-xs font-semibold rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors disabled:opacity-30"
                        title="上移"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCourse(cid, 1)}
                        disabled={idx === form.courseIds.length - 1}
                        className="px-2 py-1 text-xs font-semibold rounded-lg border border-neutral-200 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors disabled:opacity-30"
                        title="下移"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCourse(cid)}
                        className="p-1.5 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                        title="移除"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* 候选课程列表(带搜索) */}
            <input
              id="admin-degree-course-search"
              type="text"
              value={courseSearch}
              onChange={(e) => setCourseSearch(e.target.value)}
              placeholder="搜索课程标题或讲师..."
              className={`${ADMIN_INPUT_CLASS} mb-2.5`}
            />
            <div className="max-h-64 overflow-y-auto rounded-xl border border-neutral-200 divide-y divide-neutral-200/60">
              {coursesPending ? (
                <div role="status" className="p-4 text-sm">加载课程中…</div>
              ) : coursesFailed ? (
                <div role="alert" className="p-4 text-sm text-danger-700">
                  加载已发布课程失败
                  <AdminButton variant="secondary" size="sm" onClick={() => retryCourses()}>重试</AdminButton>
                </div>
              ) : !courses.length ? (
                <div className="p-4 text-center text-xs text-neutral-500">暂无已发布课程</div>
              ) : filteredCourses.length === 0 ? (
                <div className="p-4 text-center text-xs text-neutral-500">无匹配课程</div>
              ) : (
                filteredCourses.map((c) => {
                  const selected = form.courseIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleCourse(c.id)}
                      className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors ${
                        selected
                          ? 'bg-brand-50 text-brand-900 font-medium'
                          : 'bg-neutral-0 text-neutral-700 hover:bg-neutral-50'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                          selected
                            ? 'border-brand-700 bg-brand-700 text-ink-fg'
                            : 'border-neutral-300 bg-neutral-0'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3" />}
                      </span>
                      <span className="flex-1 truncate">{c.title}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          selected
                            ? 'bg-brand-100 text-brand-900'
                            : 'bg-neutral-100 text-neutral-600'
                        }`}
                      >
                        {c.status}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <p className="mt-2 text-xs text-neutral-500">
              提示：已选课程的顺序 = 学位学习路径的步骤顺序，提交后绑定到学位。
            </p>
          </div>

          <div className="flex gap-2 mt-6 pt-4 border-t border-neutral-200/80">
            <AdminButton type="submit" disabled={importing || isSubmitting}>
              {editingId ? '保存修改' : '保存学位'}
            </AdminButton>
            <AdminButton type="button" variant="secondary" onClick={resetForm}>
              取消
            </AdminButton>
          </div>
        </form>
      )}

      {/* Degree list */}
      <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 overflow-hidden shadow-sm">
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 border-b border-neutral-200/80 bg-neutral-50 text-xs font-semibold text-neutral-500">
          <div className="col-span-12 md:col-span-1">#</div>
          <div className="col-span-12 md:col-span-5">路径名称</div>
          <div className="col-span-12 md:col-span-2">类型</div>
          <div className="col-span-12 md:col-span-1">价格</div>
          <div className="col-span-12 md:col-span-1">课程数</div>
          <div className="col-span-12 md:col-span-2 text-right">操作</div>
        </div>
        {degrees?.map((degree, i) => (
          <div
            key={degree.id}
            className={`grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-4 items-center text-sm ${
              i < (degrees?.length ?? 0) - 1 ? 'border-b border-neutral-200/60' : ''
            } hover:bg-neutral-50/70 transition-colors`}
          >
            <div className="col-span-12 md:col-span-1 text-xs font-mono text-neutral-500">
              {String(i + 1).padStart(2, '0')}
            </div>
            <div className="col-span-12 md:col-span-5 font-semibold tracking-tight text-neutral-900 truncate">{degree.title}</div>
            <div className="col-span-12 md:col-span-2 text-xs">
              <span
                className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  degree.costType === 'free'
                    ? 'bg-brand-50 text-brand-900'
                    : 'bg-neutral-100 text-neutral-700'
                }`}
              >
                {degree.costType === 'free' ? '免费' : degree.costType === 'charity' ? '公益' : '付费'}
              </span>
            </div>
            <div className="col-span-12 md:col-span-1 font-semibold text-sm tabular-nums">
              {degree.costType === 'free' ? '—' : `¥${degree.price}`}
            </div>
            <div className="col-span-12 md:col-span-1 font-semibold text-sm tabular-nums">{degree.courses.length}</div>
            <div className="col-span-12 md:col-span-2 flex items-center justify-end gap-1">
              <button
                onClick={() => startEdit(degree)}
                disabled={isFormOpen && editingId === degree.id}
                className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors disabled:opacity-30"
                title="编辑"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setPendingDelete(degree)}
                className="p-2 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                title="删除"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {degreesFailed ? (
          <QueryErrorState
            error={degreesError}
            onRetry={() => void refetchDegrees()}
            title="加载学习路径失败"
            className="border-0 py-10"
          />
        ) : degreesLoading ? (
          <div className="p-12 text-center text-sm text-neutral-500">加载中...</div>
        ) : (
          (!degrees || degrees.length === 0) && (
            <div className="p-16 text-center">
              <Sparkles className="w-6 h-6 mx-auto mb-3 text-neutral-500" />
              <p className="text-sm text-neutral-600">暂无学习路径，点击“新增路径”或使用 AI 智能填充快速创建</p>
            </div>
          )
        )}
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          await deleteMutation.mutateAsync(id);
        }}
        title="确认删除该学习路径?"
        description={
          pendingDelete
            ? `「${pendingDelete.title}」将彻底删除，关联的 ${pendingDelete.courses.length} 门课程订阅映射将失效，且不可恢复。`
            : ''
        }
        variant="danger"
        confirmText="确认删除"
      />
    </div>
  );
}
