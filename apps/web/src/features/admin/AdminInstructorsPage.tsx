import { MarkdownEditor } from '../../components/MarkdownEditor';
/**
 * AdminInstructorsPage — 讲师管理 (admin)
 *
 * 2026-08-04 新建: 之前 admin 后台缺讲师管理, 讲师是孤儿数据, 只能 SQL 操作。
 *
 * 2026-12-13 #53: 编辑提交区分「未改动」与「主动清空」——
 *   未改动字段省略 (后端保持原值), 清空的字符串送 null, 专长变化时整组提交 (含 [])。
 *   之前把空串/空数组统一转 undefined, 清空公司/专长后 PATCH 实际丢字段, 旧资料复原。
 *
 * 三大块:
 *   1. 讲师列表 — 头像 / 名字 / 头衔 / 状态 (草稿/已发布) / 关联课程数
 *   2. 创建/编辑讲师 — 完整 DTO (name, slug, title, bio, avatar, social, 专长)
 *   3. 专长 (Expertise) 管理 — 简单 CRUD (增删改 label / key)
 *
 * 复用:
 *   - instructorsApi.admin* (lib/instructorsApi.ts)
 *   - useApiMutation / ConfirmDialog / Toast (admin 通用)
 */
import { useEffect, useState, useId } from 'react';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Edit2,
  Trash2,
  ExternalLink,
  Star,
  UserCheck,
  UserX,
  Tags,
  Save,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { useToast } from '../../components/auth/Toast';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import api from '../../lib/api';
import {
  instructorsApi,
  type InstructorSummary,
  type InstructorExpertiseOption,
  type CreateInstructorRequest,
  type UpdateInstructorRequest,
} from '../../lib/instructorsApi';
import { AdminPageHeader, AdminButton, ADMIN_INPUT_CLASS } from './components/AdminForm';
import { cn } from '../../lib/cn';

interface InstructorForm {
  name: string;
  nameEn: string;
  slug: string;
  title: string;
  titleEn: string;
  headline: string;
  headlineEn: string;
  bio: string;
  bioEn: string;
  avatarUrl: string;
  company: string;
  yearsOfExperience: string; // 用 string 存 input,提交转 number
  linkedinUrl: string;
  githubUrl: string;
  twitterUrl: string;
  websiteUrl: string;
  published: boolean;
  expertiseIds: string[];
}

const emptyForm: InstructorForm = {
  name: '',
  nameEn: '',
  slug: '',
  title: '',
  titleEn: '',
  headline: '',
  headlineEn: '',
  bio: '',
  bioEn: '',
  avatarUrl: '',
  company: '',
  yearsOfExperience: '',
  linkedinUrl: '',
  githubUrl: '',
  twitterUrl: '',
  websiteUrl: '',
  published: false,
  expertiseIds: [],
};

/**
 * PATCH 语义 (#53): undefined = 未改动 (后端保持原值), null = 主动清空。
 * 后端 @IsOptional() 放行 null, @SafeUrl 拒绝空串, 故清空字符串字段必须送 null;
 * expertiseIds 只要出现即整组覆盖, 取消全部专长送 []。
 */
type AdminInstructorUpdatePayload = {
  [K in keyof UpdateInstructorRequest]?: UpdateInstructorRequest[K] | null;
};

const OPTIONAL_STRING_KEYS = [
  'nameEn',
  'title',
  'titleEn',
  'headline',
  'headlineEn',
  'bio',
  'bioEn',
  'avatarUrl',
  'company',
  'linkedinUrl',
  'githubUrl',
  'twitterUrl',
  'websiteUrl',
] as const;

/** 编辑态 payload: 与打开表单时的快照 diff, 未改动省略, 清空送 null, 专长整组提交 */
function buildUpdatePayload(
  current: InstructorForm,
  initial: InstructorForm,
): AdminInstructorUpdatePayload {
  const payload: AdminInstructorUpdatePayload = {
    name: current.name.trim(),
    published: current.published,
  };

  for (const key of OPTIONAL_STRING_KEYS) {
    const value = current[key].trim();
    if (value === initial[key].trim()) continue;
    payload[key] = value === '' ? null : value;
  }

  // slug 不可置空: 留空视为未改动, 后端沿用原 slug
  const slug = current.slug.trim();
  if (slug && slug !== initial.slug.trim()) payload.slug = slug;

  const years = current.yearsOfExperience.trim();
  if (years !== initial.yearsOfExperience.trim()) {
    payload.yearsOfExperience = years === '' ? null : Number(years);
  }

  const expertiseUnchanged =
    current.expertiseIds.length === initial.expertiseIds.length &&
    current.expertiseIds.every((id) => initial.expertiseIds.includes(id));
  if (!expertiseUnchanged) payload.expertiseIds = current.expertiseIds;

  return payload;
}

const PAGE_SIZE = 100;

export function AdminInstructorsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [tab, setTab] = useState<'list' | 'expertises'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<InstructorForm>(emptyForm);
  // 打开编辑表单时的快照, 提交时 diff 出「主动清空」(#53)
  const [initialForm, setInitialForm] = useState<InstructorForm>(emptyForm);
  const [pendingDelete, setPendingDelete] = useState<InstructorSummary | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  // P2-3 a11y: 搜索框的可访问名(sr-only label, 不改视觉)
  const searchId = useId();

  const trimmedSearch = search.trim();
  const hasSearch = trimmedSearch.length > 0;

  // 讲师列表
  const listQuery = useQuery({
    queryKey: ['admin-instructors', { search: trimmedSearch, page }],
    queryFn: () =>
      instructorsApi.adminList({
        search: trimmedSearch || undefined,
        page,
        limit: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const items = listQuery.data?.items ?? [];
  const total = listQuery.data?.total ?? 0;
  const pageLimit =
    typeof listQuery.data?.limit === 'number' && listQuery.data.limit > 0
      ? listQuery.data.limit
      : PAGE_SIZE;
  const totalPages = Math.max(
    1,
    typeof listQuery.data?.totalPages === 'number' && listQuery.data.totalPages > 0
      ? listQuery.data.totalPages
      : Math.ceil(total / pageLimit),
  );
  // 翻页占位数据不能用于校正页码；软删末页唯一项后自动回退到最后有效页
  const outOfRange = !!listQuery.data && !listQuery.isPlaceholderData && page > totalPages;
  useEffect(() => {
    if (outOfRange) setPage(totalPages);
  }, [outOfRange, totalPages]);

  // 专长列表
  const expertisesQuery = useQuery({
    queryKey: ['admin-instructors', 'expertises'],
    queryFn: () => instructorsApi.listExpertises(),
  });

  const createMutation = useMutation({
    mutationFn: (payload: CreateInstructorRequest) => instructorsApi.adminCreate(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-instructors'] });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
      showToast('讲师已创建', 'success');
      setShowForm(false);
      setForm(emptyForm);
    },
    onError: (e: any) => {
      showToast(`创建失败: ${e?.response?.data?.message ?? e.message}`, 'error');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AdminInstructorUpdatePayload }) =>
      // null = 主动清空, 后端 DTO @IsOptional() 放行; 共享类型暂未含 null, 待 Leader 协调
      instructorsApi.adminUpdate(id, payload as UpdateInstructorRequest),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-instructors'] });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
      showToast('讲师已更新', 'success');
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      setInitialForm(emptyForm);
    },
    onError: (e: any) => {
      showToast(`更新失败: ${e?.response?.data?.message ?? e.message}`, 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => instructorsApi.adminDelete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-instructors'] });
      queryClient.invalidateQueries({ queryKey: ['instructors'] });
      showToast('讲师已软删', 'success');
      setPendingDelete(null);
    },
    onError: (e: any) => {
      showToast(`删除失败: ${e?.response?.data?.message ?? e.message}`, 'error');
    },
  });

  const startEdit = async (id: string) => {
    try {
      const data = await instructorsApi.adminGet(id);
      const loaded: InstructorForm = {
        name: data.name ?? '',
        nameEn: data.nameEn ?? '',
        slug: data.slug ?? '',
        title: data.title ?? '',
        titleEn: data.titleEn ?? '',
        headline: data.headline ?? '',
        headlineEn: data.headlineEn ?? '',
        bio: data.bio ?? '',
        bioEn: data.bioEn ?? '',
        avatarUrl: data.avatarUrl ?? '',
        company: data.company ?? '',
        yearsOfExperience: data.yearsOfExperience != null ? String(data.yearsOfExperience) : '',
        linkedinUrl: data.linkedinUrl ?? '',
        githubUrl: data.githubUrl ?? '',
        twitterUrl: data.twitterUrl ?? '',
        websiteUrl: data.websiteUrl ?? '',
        published: !!data.publishedAt,
        expertiseIds: data.expertiseLinks.map((l) => l.expertise.id),
      };
      setForm(loaded);
      setInitialForm(loaded);
      setEditingId(id);
      setShowForm(true);
    } catch (e: any) {
      showToast(`加载讲师失败: ${e.message}`, 'error');
    }
  };

  const startCreate = () => {
    setForm(emptyForm);
    setInitialForm(emptyForm);
    setEditingId(null);
    setShowForm(true);
  };

  const cancelForm = () => {
    setShowForm(false);
    setEditingId(null);
    setForm(emptyForm);
    setInitialForm(emptyForm);
  };

  const submitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('请填写讲师姓名', 'error');
      return;
    }
    if (editingId) {
      // #53: diff 初始快照, 主动清空送 null / [], 未改动省略
      updateMutation.mutate({ id: editingId, payload: buildUpdatePayload(form, initialForm) });
      return;
    }
    const payload: CreateInstructorRequest = {
      name: form.name.trim(),
      nameEn: form.nameEn.trim() || undefined,
      slug: form.slug.trim() || undefined,
      title: form.title.trim() || undefined,
      titleEn: form.titleEn.trim() || undefined,
      headline: form.headline.trim() || undefined,
      headlineEn: form.headlineEn.trim() || undefined,
      bio: form.bio.trim() || undefined,
      bioEn: form.bioEn.trim() || undefined,
      avatarUrl: form.avatarUrl.trim() || undefined,
      company: form.company.trim() || undefined,
      yearsOfExperience: form.yearsOfExperience ? Number(form.yearsOfExperience) : undefined,
      linkedinUrl: form.linkedinUrl.trim() || undefined,
      githubUrl: form.githubUrl.trim() || undefined,
      twitterUrl: form.twitterUrl.trim() || undefined,
      websiteUrl: form.websiteUrl.trim() || undefined,
      published: form.published,
      expertiseIds: form.expertiseIds.length > 0 ? form.expertiseIds : undefined,
    };
    createMutation.mutate(payload);
  };

  const toggleExpertise = (id: string) => {
    setForm((f) => ({
      ...f,
      expertiseIds: f.expertiseIds.includes(id)
        ? f.expertiseIds.filter((x) => x !== id)
        : [...f.expertiseIds, id],
    }));
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Instructors"
        title="讲师管理"
        description="管理讲师档案、前台展示状态与专长标签"
        actions={
          tab === 'list' && !showForm ? (
            <AdminButton onClick={startCreate}>
              <Plus className="w-4 h-4" /> 新建讲师
            </AdminButton>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="mb-6 flex items-center gap-2 border-b border-neutral-200/80">
        <button
          type="button"
          onClick={() => setTab('list')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
            tab === 'list'
              ? 'border-brand-700 text-brand-900 font-semibold'
              : 'border-transparent text-neutral-500 hover:text-neutral-900',
          )}
        >
          <UserCheck className="w-4 h-4" /> 讲师列表 ({listQuery.data?.total ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('expertises')}
          className={cn(
            'inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors',
            tab === 'expertises'
              ? 'border-brand-700 text-brand-900 font-semibold'
              : 'border-transparent text-neutral-500 hover:text-neutral-900',
          )}
        >
          <Tags className="w-4 h-4" /> 专长管理 ({expertisesQuery.data?.length ?? 0})
        </button>
      </div>

      {tab === 'list' && (
        <>
          {showForm ? (
            <InstructorFormView
              form={form}
              setForm={setForm}
              expertises={expertisesQuery.data ?? []}
              toggleExpertise={toggleExpertise}
              onSubmit={submitForm}
              onCancel={cancelForm}
              isEditing={!!editingId}
              isSubmitting={createMutation.isPending || updateMutation.isPending}
            />
          ) : (
            <>
              {/* 搜索 */}
              <div className="mb-4 flex items-center gap-2">
                <label htmlFor={searchId} className="sr-only">
                  搜索讲师
                </label>
                <input
                  id={searchId}
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="搜索讲师名字 / 头衔 / headline…"
                  className={cn(ADMIN_INPUT_CLASS, 'max-w-sm')}
                />
              </div>

              {/* 讲师表格 */}
              {listQuery.isLoading || outOfRange || (listQuery.isPlaceholderData && items.length === 0) ? (
                <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-8 text-center text-sm text-neutral-500 shadow-sm">
                  加载中…
                </div>
              ) : listQuery.isError ? (
                <div className="rounded-2xl border border-danger-500/30 bg-danger-100 text-danger-700 p-4 text-sm">
                  加载失败: {(listQuery.error as any)?.message}
                  <button
                    type="button"
                    onClick={() => {
                      void listQuery.refetch();
                    }}
                    className="ml-2 font-semibold underline"
                  >
                    重试
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 p-10 text-center text-sm text-neutral-500">
                  {hasSearch ? (
                    <div className="space-y-3">
                      <p>未找到与「{trimmedSearch}」匹配的讲师</p>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSearch('');
                          setPage(1);
                        }}
                      >
                        清空搜索
                      </AdminButton>
                    </div>
                  ) : (
                    '还没有讲师，点击右上角「新建讲师」开始。'
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-neutral-50 border-b border-neutral-200/80">
                        <tr className="text-left text-xs font-semibold text-neutral-500">
                          <th className="px-5 py-3.5">讲师</th>
                          <th className="px-4 py-3.5">头衔 / 公司</th>
                          <th className="px-4 py-3.5">专长</th>
                          <th className="px-4 py-3.5 text-center">课程</th>
                          <th className="px-4 py-3.5">状态</th>
                          <th className="px-5 py-3.5 text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((inst) => (
                          <tr
                            key={inst.id}
                            className="border-b last:border-b-0 border-neutral-200/60 hover:bg-neutral-50/70 transition-colors"
                          >
                            <td className="px-5 py-3.5">
                              <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-700 text-sm font-bold text-ink-fg">
                                  {inst.avatarUrl ? (
                                    <img
                                      src={inst.avatarUrl}
                                      alt={inst.name}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    inst.name.charAt(0)
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-semibold text-neutral-900">{inst.name}</div>
                                  {inst.nameEn && (
                                    <div className="text-xs text-neutral-500">{inst.nameEn}</div>
                                  )}
                                  <div className="text-xs font-mono text-neutral-500">
                                    /{inst.slug}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="text-neutral-900">
                                {inst.title || <span className="text-neutral-500">—</span>}
                              </div>
                              {inst.company && (
                                <div className="text-xs text-neutral-500">{inst.company}</div>
                              )}
                            </td>
                            <td className="px-4 py-3.5">
                              <div className="flex flex-wrap gap-1.5 max-w-[220px]">
                                {inst.expertiseLinks.length === 0 ? (
                                  <span className="text-neutral-500 text-xs">无</span>
                                ) : (
                                  inst.expertiseLinks.slice(0, 3).map(({ expertise }) => (
                                    <span
                                      key={expertise.id}
                                      className="rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold"
                                    >
                                      {expertise.label}
                                    </span>
                                  ))
                                )}
                                {inst.expertiseLinks.length > 3 && (
                                  <span className="text-[11px] font-medium text-neutral-500 self-center">
                                    +{inst.expertiseLinks.length - 3}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5 text-center font-mono tabular-nums text-neutral-700">
                              {inst._count.courseLinks}
                            </td>
                            <td className="px-4 py-3.5">
                              {inst.publishedAt ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
                                  <UserCheck className="w-3 h-3" /> 已发布
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 text-neutral-600 px-2.5 py-0.5 text-[11px] font-semibold">
                                  <UserX className="w-3 h-3" /> 草稿
                                </span>
                              )}
                            </td>
                            <td className="px-5 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1">
                                {inst.publishedAt ? (
                                  <a
                                    href={`/instructors/${inst.slug}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                                    title="前台预览"
                                    aria-label={`前台预览 ${inst.name}`}
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                ) : (
                                  <span
                                    className="px-2 py-1 text-xs text-neutral-500 whitespace-nowrap"
                                    title="草稿状态，发布后才可前台预览"
                                  >
                                    发布后才可预览
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startEdit(inst.id)}
                                  className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                                  title="编辑"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDelete(inst)}
                                  className="p-2 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                                  title="删除"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 分页 */}
              {listQuery.data && total > 0 && !outOfRange && !listQuery.isError && (
                <nav
                  aria-label="讲师列表分页"
                  className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="text-neutral-500 tabular-nums">
                    共 <span className="font-semibold text-neutral-900">{total}</span> 条 · 第{' '}
                    <span className="font-semibold text-neutral-900">{page}</span> / {totalPages} 页
                    {listQuery.isFetching && (
                      <Loader2 className="w-3 h-3 inline ml-2 animate-spin" aria-hidden="true" />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page <= 1}
                      className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      上一页
                    </button>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages}
                      className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      下一页
                    </button>
                  </div>
                </nav>
              )}
            </>
          )}
        </>
      )}

      {tab === 'expertises' && (
        <ExpertisesTab
          expertises={expertisesQuery.data ?? []}
          isLoading={expertisesQuery.isLoading}
          onChanged={() => {
            queryClient.invalidateQueries({ queryKey: ['admin-instructors', 'expertises'] });
            queryClient.invalidateQueries({ queryKey: ['instructors', 'expertises'] });
          }}
          showToast={showToast}
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          open={!!pendingDelete}
          onClose={() => setPendingDelete(null)}
          title="软删讲师"
          description={
            <span className="block space-y-2">
              <span className="block">
                确认软删 <strong>{pendingDelete.name}</strong> ?
              </span>
              <span className="flex items-start gap-2 rounded-xl border border-warning-500/30 bg-warning-100 p-3 text-xs text-warning-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  软删会: 1) 置为草稿, 前台不再展示; 2) 解除该讲师的所有课程挂载。
                  物理删除需 Prisma 脚本, 业务端不开放。
                </span>
              </span>
            </span>
          }
          confirmText="软删"
          variant="danger"
          onConfirm={async () => {
            await deleteMutation.mutateAsync(pendingDelete.id);
          }}
        />
      )}
    </div>
  );
}

// =============================================================
// 讲师表单
// =============================================================

function InstructorFormView({
  form,
  setForm,
  expertises,
  toggleExpertise,
  onSubmit,
  onCancel,
  isEditing,
  isSubmitting,
}: {
  form: InstructorForm;
  setForm: React.Dispatch<React.SetStateAction<InstructorForm>>;
  expertises: InstructorExpertiseOption[];
  toggleExpertise: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
  isEditing: boolean;
  isSubmitting: boolean;
}) {
  const [importing,setImporting]=useState(false);
  return (
    <form
      onSubmit={(e)=>importing?e.preventDefault():onSubmit(e)}
      className="space-y-6 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-6 shadow-sm"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-neutral-900">
          {isEditing ? '编辑讲师' : '新建讲师'}
        </h3>
        <button
          type="button"
          onClick={onCancel}
          className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
          aria-label="关闭"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 基本信息 */}
      <Section title="基本信息">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="姓名" required>
            <Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} required />
          </Field>
          <Field label="英文名">
            <Input value={form.nameEn} onChange={(v) => setForm({ ...form, nameEn: v })} />
          </Field>
          <Field label="Slug (留空自动生成)">
            <Input
              value={form.slug}
              onChange={(v) => setForm({ ...form, slug: v })}
              placeholder="e.g. sky-walker"
              mono
            />
          </Field>
          <Field label="头像 URL">
            <Input
              value={form.avatarUrl}
              onChange={(v) => setForm({ ...form, avatarUrl: v })}
              placeholder="https://..."
            />
          </Field>
        </div>
      </Section>

      {/* 头衔 & 公司 */}
      <Section title="头衔 / 公司">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="头衔 (中文)">
            <Input
              value={form.title}
              onChange={(v) => setForm({ ...form, title: v })}
              placeholder="首席云架构师"
            />
          </Field>
          <Field label="头衔 (英文)">
            <Input value={form.titleEn} onChange={(v) => setForm({ ...form, titleEn: v })} />
          </Field>
          <Field label="公司">
            <Input value={form.company} onChange={(v) => setForm({ ...form, company: v })} />
          </Field>
          <Field label="从业年限">
            <Input
              type="number"
              value={form.yearsOfExperience}
              onChange={(v) => setForm({ ...form, yearsOfExperience: v })}
              placeholder="0"
            />
          </Field>
        </div>
      </Section>

      {/* headline & bio */}
      <Section title="一句话简介 / 长 bio">
        <div className="space-y-4">
          <Field label="Headline (中文) — 列表卡片用">
            <Input
              value={form.headline}
              onChange={(v) => setForm({ ...form, headline: v })}
              placeholder="把复杂云原生系统拆成可读代码"
            />
          </Field>
          <Field label="Headline (英文)">
            <Input
              value={form.headlineEn}
              onChange={(v) => setForm({ ...form, headlineEn: v })}
            />
          </Field>
          <MarkdownEditor label="讲师简介（中文）" publicImages imageScope="editor-image" maxLength={5000}
            disabled={importing || isSubmitting} onBusyChange={setImporting} value={form.bio} onChange={bio => setForm(prev=>({...prev,bio}))} />
          <MarkdownEditor label="讲师简介（英文）" publicImages imageScope="editor-image" maxLength={5000}
            disabled={importing || isSubmitting} onBusyChange={setImporting} value={form.bioEn} onChange={bioEn => setForm(prev=>({...prev,bioEn}))} />
        </div>
      </Section>

      {/* 社交链接 */}
      <Section title="社交链接">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="LinkedIn">
            <Input
              value={form.linkedinUrl}
              onChange={(v) => setForm({ ...form, linkedinUrl: v })}
            />
          </Field>
          <Field label="GitHub">
            <Input value={form.githubUrl} onChange={(v) => setForm({ ...form, githubUrl: v })} />
          </Field>
          <Field label="Twitter / X">
            <Input
              value={form.twitterUrl}
              onChange={(v) => setForm({ ...form, twitterUrl: v })}
            />
          </Field>
          <Field label="个人网站">
            <Input
              value={form.websiteUrl}
              onChange={(v) => setForm({ ...form, websiteUrl: v })}
            />
          </Field>
        </div>
      </Section>

      {/* 专长 */}
      <Section title={`专长 (${form.expertiseIds.length} / ${expertises.length})`}>
        {expertises.length === 0 ? (
          <p className="text-sm text-neutral-500">
            还没有专长，请先到「专长管理」标签页创建。
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {expertises.map((e) => {
              const active = form.expertiseIds.includes(e.id);
              return (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => toggleExpertise(e.id)}
                  className={cn(
                    'inline-flex min-h-8 items-center rounded-full px-3.5 py-1 text-xs font-semibold transition-colors',
                    active
                      ? 'bg-brand-700 text-ink-fg'
                      : 'border border-neutral-200 bg-neutral-0 text-neutral-700 hover:border-neutral-300 hover:bg-neutral-50',
                  )}
                >
                  {e.label}
                </button>
              );
            })}
          </div>
        )}
      </Section>

      {/* 发布 */}
      <Section title="发布状态">
        <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.published}
            onChange={(e) => setForm({ ...form, published: e.target.checked })}
            className="h-4 w-4 accent-brand-700"
          />
          <span>立即发布 (前台 /instructors 列表可看到)</span>
        </label>
      </Section>

      {/* 提交 */}
      <div className="flex items-center justify-end gap-2 border-t border-neutral-200/80 pt-4">
        <AdminButton type="button" variant="secondary" onClick={onCancel}>
          取消
        </AdminButton>
        <AdminButton type="submit" disabled={isSubmitting || importing}>
          <Save className="w-4 h-4" />
          {isSubmitting ? '提交中…' : isEditing ? '保存修改' : '创建讲师'}
        </AdminButton>
      </div>
    </form>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold text-neutral-500">{title}</h4>
      {children}
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="text-xs font-medium text-neutral-700 mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-danger-700">*</span>}
      </div>
      {children}
    </label>
  );
}

function Input({
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
  mono,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  mono?: boolean;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      className={cn(ADMIN_INPUT_CLASS, mono && 'font-mono')}
    />
  );
}

// =============================================================
// 专长 (Expertise) 管理 tab
// =============================================================

function ExpertisesTab({
  expertises,
  isLoading,
  onChanged,
  showToast,
}: {
  expertises: InstructorExpertiseOption[];
  isLoading: boolean;
  onChanged: () => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ key: '', label: '', labelEn: '', orderIndex: 0 });

  // 专长管理端点 (P2 fix: 改顶部 static import, 不再 dynamic import)
  const [pendingDeleteExpertise, setPendingDeleteExpertise] =
    useState<InstructorExpertiseOption | null>(null);

  const createMut = useMutation({
    mutationFn: async (payload: typeof form) => {
      const { data } = await api.post('/api/v1/admin/instructors/expertises', payload);
      return data;
    },
    onSuccess: () => {
      onChanged();
      showToast('专长已创建', 'success');
      setShowCreate(false);
      setForm({ key: '', label: '', labelEn: '', orderIndex: 0 });
    },
    onError: (e: any) =>
      showToast(`创建失败: ${e?.response?.data?.message ?? e.message}`, 'error'),
  });

  const updateMut = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: Partial<typeof form> }) => {
      const { data } = await api.patch(`/api/v1/admin/instructors/expertises/${id}`, payload);
      return data;
    },
    onSuccess: () => {
      onChanged();
      showToast('专长已更新', 'success');
      setEditingId(null);
    },
    onError: (e: any) =>
      showToast(`更新失败: ${e?.response?.data?.message ?? e.message}`, 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { data } = await api.delete(`/api/v1/admin/instructors/expertises/${id}`);
      return data;
    },
    onSuccess: () => {
      onChanged();
      showToast('专长已删除', 'success');
      setPendingDeleteExpertise(null);
    },
    onError: (e: any) =>
      showToast(`删除失败: ${e?.response?.data?.message ?? e.message}`, 'error'),
  });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-base font-bold text-neutral-900">专长标签</h3>
        {!showCreate && (
          <AdminButton
            size="sm"
            onClick={() => {
              setForm({ key: '', label: '', labelEn: '', orderIndex: 0 });
              setShowCreate(true);
            }}
          >
            <Plus className="w-4 h-4" /> 新建专长
          </AdminButton>
        )}
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!form.key.trim() || !form.label.trim()) {
              showToast('key 和 label 必填', 'error');
              return;
            }
            createMut.mutate(form);
          }}
          className="mb-5 rounded-2xl border border-neutral-200/80 bg-neutral-0 p-5 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Field label="Key (英文, 唯一)" required>
              <Input
                value={form.key}
                onChange={(v) => setForm({ ...form, key: v })}
                placeholder="e.g. devops"
                mono
              />
            </Field>
            <Field label="Label (中文)" required>
              <Input
                value={form.label}
                onChange={(v) => setForm({ ...form, label: v })}
                placeholder="DevOps"
              />
            </Field>
            <Field label="Label (英文)">
              <Input value={form.labelEn} onChange={(v) => setForm({ ...form, labelEn: v })} />
            </Field>
            <Field label="排序">
              <Input
                type="number"
                value={String(form.orderIndex)}
                onChange={(v) => setForm({ ...form, orderIndex: Number(v) || 0 })}
              />
            </Field>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-neutral-200/80 pt-3">
            <AdminButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowCreate(false)}
            >
              取消
            </AdminButton>
            <AdminButton type="submit" size="sm" disabled={createMut.isPending}>
              <Save className="w-3.5 h-3.5" /> 创建
            </AdminButton>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 p-8 text-center text-sm text-neutral-500 shadow-sm">
          加载中…
        </div>
      ) : expertises.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-300 bg-neutral-0 p-10 text-center text-sm text-neutral-500">
          还没有专长。
        </div>
      ) : (
        <div className="rounded-2xl border border-neutral-200/80 bg-neutral-0 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 border-b border-neutral-200/80">
                <tr className="text-left text-xs font-semibold text-neutral-500">
                  <th className="px-5 py-3.5">标识</th>
                  <th className="px-4 py-3.5">中文名称</th>
                  <th className="px-4 py-3.5">英文名称</th>
                  <th className="px-4 py-3.5 text-center">排序</th>
                  <th className="px-4 py-3.5 text-center">状态</th>
                  <th className="px-5 py-3.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {expertises.map((e) => (
                  <tr
                    key={e.id}
                    className="border-b last:border-b-0 border-neutral-200/60 hover:bg-neutral-50/70 transition-colors"
                  >
                    {editingId === e.id ? (
                      <>
                        <td className="px-5 py-2.5 font-mono text-xs text-neutral-600">{e.key}</td>
                        <td className="px-4 py-2.5">
                          <Input
                            value={form.label}
                            onChange={(v) => setForm({ ...form, label: v })}
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <Input
                            value={form.labelEn}
                            onChange={(v) => setForm({ ...form, labelEn: v })}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <Input
                            type="number"
                            value={String(form.orderIndex)}
                            onChange={(v) => setForm({ ...form, orderIndex: Number(v) || 0 })}
                          />
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          {e.isActive ? (
                            <span className="inline-flex rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
                              启用
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-neutral-100 text-neutral-500 px-2.5 py-0.5 text-[11px] font-semibold">
                              停用
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                updateMut.mutate({
                                  id: e.id,
                                  payload: {
                                    label: form.label,
                                    labelEn: form.labelEn,
                                    orderIndex: form.orderIndex,
                                  },
                                });
                              }}
                              className="p-2 rounded-lg text-success-700 hover:bg-success-100 transition-colors"
                              title="保存"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                              title="取消"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-5 py-3.5 font-mono text-xs text-neutral-600">{e.key}</td>
                        <td className="px-4 py-3.5 font-semibold text-neutral-900">{e.label}</td>
                        <td className="px-4 py-3.5 text-neutral-600">{e.labelEn || '—'}</td>
                        <td className="px-4 py-3.5 text-center font-mono tabular-nums text-neutral-700">
                          {e.orderIndex}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {e.isActive ? (
                            <Star className="inline w-3.5 h-3.5 fill-current text-success-500" />
                          ) : (
                            <span className="inline-flex rounded-full bg-neutral-100 text-neutral-500 px-2.5 py-0.5 text-[11px] font-semibold">
                              停用
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setForm({
                                  key: e.key,
                                  label: e.label,
                                  labelEn: e.labelEn ?? '',
                                  orderIndex: e.orderIndex,
                                });
                                setEditingId(e.id);
                              }}
                              className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                              title="编辑"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteExpertise(e)}
                              className="p-2 rounded-lg text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors"
                              title="删除"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pendingDeleteExpertise && (
        <ConfirmDialog
          open={!!pendingDeleteExpertise}
          onClose={() => setPendingDeleteExpertise(null)}
          title={`删除专长 "${pendingDeleteExpertise.label}"?`}
          description="会级联删除所有讲师关联, 且不可恢复。"
          variant="danger"
          confirmText="删除"
          onConfirm={() => deleteMut.mutate(pendingDeleteExpertise.id)}
        />
      )}
    </div>
  );
}
