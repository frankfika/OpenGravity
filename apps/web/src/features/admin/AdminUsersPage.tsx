/**
 * AdminUsersPage — admin 用户管理（温暖轻编辑体风格）
 *
 * 功能:
 *   - 顶部:搜索框(邮箱/昵称 模糊) + 账号状态筛选
 *   - 表格:头像 + 昵称 + 邮箱 + 角色 chip + 操作(查看详情 / 改角色)
 *   - 行内"查看" → 右侧 Drawer 弹出 6 section:
 *     1) 基本信息:头像 / 邮箱 / 角色 / 注册时间 / 最后登录
 *     2) 学习概况:报名课程数 / 完成进度 / 累计学习时长(派生自 enrollments)
 *     3) 订单:最近 20 笔(从 findOne 内联返回)
 *     4) 证书:最近 20 张
 *     5) 积分:当前积分 + 最近 20 笔流水
 *     6) 活动日志:读取与该用户相关的审计记录
 *   - 5 操作(在 Drawer 内):
 *     1) 改角色:下拉 student/instructor/admin
 *     2) 授权课程:输入课程 ID 逗号分隔
 *     3) 重置密码:由服务端生成一次性临时密码并吊销旧会话
 *     4) 停用/恢复账号:立即阻断访问并吊销会话，保留历史数据
 */
import { useEffect, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Eye,
  Shield,
  ShieldCheck,
  GraduationCap,
  ShoppingBag,
  Award,
  Coins,
  Calendar,
  RefreshCw,
  Mail,
  User as UserIcon,
  AlertTriangle,
  KeyRound,
  Copy,
  Check,
  X,
  Loader2,
} from 'lucide-react';
import api from '../../lib/api';
import { useToast } from '../../components/auth/Toast';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import { Drawer } from '../../components/ui/Drawer';
import { Skeleton } from '../../components/ui/Skeleton';
import { I18nText } from '../../components/I18nText';
import { useLocaleDate } from '../../hooks/useLocaleDate';
import { cn } from '../../lib/cn';
import { useEnum, useI18n } from '../../lib/cms';
import { auditLogsApi } from '../../lib/auditLogsApi';
import { extractErrorMessage } from '../../lib/apiError';
import {
  AdminButton,
  AdminField,
  AdminPageHeader,
  ADMIN_CARD_CLASS,
  ADMIN_INPUT_CLASS,
} from './components/AdminForm';

interface UserSummary {
  id: string;
  email: string;
  name: string;
  role: 'student' | 'instructor' | 'admin';
  avatarUrl?: string | null;
  isHackathonParticipant?: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
  deletedAt?: string | null;
}

interface UserDetail extends UserSummary {
  points: number;
  level: number;
  passwordResetRequired: boolean;
  enrollments: Array<{
    id: string;
    enrolledAt: string;
    expiresAt?: string | null;
    source: string;
    course?: { id: string; title: string; thumbnail?: string | null; _count?: { lessons: number; chapters: number } } | null;
    degree?: { id: string; title: string } | null;
    // P1 修复(2026-07-24): 完成度
    completedLessonsCount?: number;
    isCompleted?: boolean;
    progressPercent?: number;
  }>;
  orders: Array<{
    id: string;
    status: string;
    amount: number;
    type: string;
    createdAt: string;
    paidAt?: string | null;
  }>;
  certificates: Array<{
    id: string;
    type: string;
    title: string;
    serialNumber: string;
    issuedAt: string;
  }>;
  pointTransactions: Array<{
    id: string;
    amount?: number;
    delta?: number;
    reason: string;
    refType?: string | null;
    deletedAt?: string | null;
    createdAt: string;
  }>;
  _count: {
    enrollments: number;
    orders: number;
    certificates: number;
    progressRecords: number;
    submissions: number;
  };
}

const ROLE_META: Record<string, { label: string; color: string; icon: typeof Shield }> = {
  student: {
    label: '学员',
    color: 'bg-neutral-100 text-neutral-700',
    icon: UserIcon,
  },
  instructor: {
    label: '讲师',
    color: 'bg-info-100 text-info-700',
    icon: GraduationCap,
  },
  admin: {
    label: '管理员',
    color: 'bg-brand-50 text-brand-900',
    icon: ShieldCheck,
  },
};

const UUID_V4_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXAMPLE_COURSE_UUID = '550e8400-e29b-41d4-a716-446655440000';

function parseCourseIds(raw: string): { ids: string[]; invalidIds: string[] } {
  const tokens = raw
    .split(/[,，\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ids: string[] = [];
  const invalidIds: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (UUID_V4_RE.test(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        ids.push(token);
      }
    } else {
      invalidIds.push(token);
    }
  }
  return { ids, invalidIds };
}

// Fallback: order_status 语义色(API 失败时),AdminUsersPage 在订单列里用
const FALLBACK_STATUS_COLOR: Record<string, string> = {
  pending: 'bg-warning-100 text-warning-700',
  paid: 'bg-success-100 text-success-700',
  failed: 'bg-danger-100 text-danger-700',
  refunded: 'bg-info-100 text-info-700',
  cancelled: 'bg-neutral-100 text-neutral-600',
  expired: 'bg-neutral-100 text-neutral-600',
};

interface UserListResponse {
  data: UserSummary[];
  total?: number;
  page?: number;
  limit?: number;
}

const PAGE_SIZE = 100;

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [accountStatus, setAccountStatus] = useState<'active' | 'disabled' | 'all'>('active');
  const [hackathonFilter, setHackathonFilter] = useState<'all' | 'participant' | 'nonParticipant'>('all');
  const [page, setPage] = useState(1);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const trimmedSearch = search.trim();
  const hasSearch = trimmedSearch.length > 0;
  const hasNonDefaultFilters = accountStatus !== 'active' || hackathonFilter !== 'all';

  // 列表
  const {
    data: usersRes,
    isLoading,
    isFetching,
    isPlaceholderData,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-users', trimmedSearch, accountStatus, hackathonFilter, page],
    queryFn: async () => {
      const { data } = await api.get<UserListResponse>(
        '/api/v1/users',
        {
          params: {
            search: trimmedSearch,
            status: accountStatus,
            page,
            limit: PAGE_SIZE,
            ...(hackathonFilter === 'participant'
              ? { hackathonParticipant: 'true' }
              : hackathonFilter === 'nonParticipant'
                ? { hackathonParticipant: 'false' }
                : {}),
          },
        },
      );
      return data;
    },
    placeholderData: keepPreviousData,
  });

  const users = usersRes?.data ?? [];
  const total = typeof usersRes?.total === 'number' ? usersRes.total : users.length;
  const pageLimit =
    typeof usersRes?.limit === 'number' && usersRes.limit > 0 ? usersRes.limit : PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / pageLimit));
  // 翻页占位数据不能用于校正页码；删除/停用末页唯一项后自动回退到最后有效页
  const outOfRange = !!usersRes && !isPlaceholderData && page > totalPages;
  useEffect(() => {
    if (outOfRange) setPage(totalPages);
  }, [outOfRange, totalPages]);
  const displayPage = typeof usersRes?.page === 'number' && usersRes.page > 0 ? usersRes.page : page;

  // 详情
  const {
    data: detail,
    isLoading: detailLoading,
    isFetching: detailFetching,
    isError: detailError,
    error: detailErrorObj,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['admin-user-detail', selectedUserId],
    queryFn: async () => {
      const { data } = await api.get<UserDetail>(`/api/v1/users/${selectedUserId}`);
      return data;
    },
    enabled: !!selectedUserId,
  });

  const selectedUserSummary = users?.find((u) => u.id === selectedUserId) ?? null;
  const activeDetail = detail && detail.id === selectedUserId ? detail : null;

  const handleSelectUser = (userId: string) => {
    setConfirmDelete(false);
    setSelectedUserId(userId);
  };

  const handleCloseDrawer = () => {
    setConfirmDelete(false);
    setSelectedUserId(null);
  };

  // 改角色
  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) =>
      api.patch(`/api/v1/users/${userId}`, { role }),
    onSuccess: (_res, { userId }) => {
      showToast(t('admin.users.toast.role_updated', '角色已更新'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', userId] });
    },
    onError: (err: unknown) => {
      showToast(extractErrorMessage(err, t('admin.users.toast.update_failed', '更新失败')), 'error');
    },
  });

  // 授权课程（错误与成功在抽屉内就地展示，不丢失输入）
  const grantMutation = useMutation({
    mutationFn: ({ userId, courseIds }: { userId: string; courseIds: string[] }) =>
      api.post<{ granted: number }>(`/api/v1/users/${userId}/grant-course`, { courseIds }),
    onSuccess: (_res, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', userId] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-activity', userId] });
    },
  });

  // 开通学位
  const grantDegreeMutation = useMutation({
    mutationFn: ({ userId, degreeIds }: { userId: string; degreeIds: string[] }) =>
      api.post<{ granted: number }>(`/api/v1/users/${userId}/grant-degree`, { degreeIds }),
    onSuccess: (_res, { userId }) => {
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', userId] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-activity', userId] });
    },
  });

  // 停用
  const disableMutation = useMutation({
    mutationFn: (userId: string) => api.delete(`/api/v1/users/${userId}`),
    onSuccess: (_res, userId) => {
      showToast(t('admin.users.toast.disabled', '用户已停用，现有会话已失效'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setConfirmDelete(false);
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', userId] });
    },
    onError: (err: unknown) =>
      showToast(extractErrorMessage(err, t('admin.users.toast.disable_failed', '停用失败')), 'error'),
  });

  const restoreMutation = useMutation({
    mutationFn: (userId: string) => api.post(`/api/v1/users/${userId}/restore`),
    onSuccess: (_res, userId) => {
      showToast(t('admin.users.toast.restored', '用户已恢复，可重新登录'), 'success');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['admin-user-detail', userId] });
    },
    onError: (err: unknown) =>
      showToast(extractErrorMessage(err, t('admin.users.toast.restore_failed', '恢复失败')), 'error'),
  });

  const drawerTitle = activeDetail
    ? `${activeDetail.name} (${activeDetail.email})`
    : selectedUserSummary
      ? `${selectedUserSummary.name} (${selectedUserSummary.email})`
      : t('admin.users.detail_title', '用户详情');

  return (
    <div>
      {/* 顶部 */}
      <AdminPageHeader
        eyebrow={<I18nText k="admin.users.eyebrow" default="Admin · Users" />}
        title={<I18nText k="admin.users.title" default="用户管理" />}
        description={
          usersRes && !isError
            ? t('admin.users.total_summary', '共 {total} 位用户').replace('{total}', String(total))
            : undefined
        }
        actions={
          <div className="flex w-full sm:w-auto flex-wrap sm:flex-nowrap items-center gap-2">
            <label htmlFor="admin-user-status" className="sr-only">
              账号状态
            </label>
            <select
              id="admin-user-status"
              aria-label="账号状态"
              value={accountStatus}
              onChange={(event) => {
                setAccountStatus(event.target.value as typeof accountStatus);
                setPage(1);
              }}
              className={cn(ADMIN_INPUT_CLASS, 'w-auto min-w-[112px]')}
            >
              <option value="active">正常</option>
              <option value="disabled">已停用</option>
              <option value="all">全部</option>
            </select>
            <label htmlFor="admin-user-hackathon" className="sr-only">
              黑客松用户
            </label>
            <select
              id="admin-user-hackathon"
              aria-label="黑客松用户筛选"
              value={hackathonFilter}
              onChange={(event) => {
                setHackathonFilter(event.target.value as typeof hackathonFilter);
                setPage(1);
              }}
              className={cn(ADMIN_INPUT_CLASS, 'w-auto min-w-[132px]')}
            >
              <option value="all">黑客松：全部</option>
              <option value="participant">只看黑客松用户</option>
              <option value="nonParticipant">只看非黑客松用户</option>
            </select>
            <div className="relative flex-1 sm:w-64">
              <label htmlFor="admin-user-search" className="sr-only">搜索用户</label>
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-500 pointer-events-none" />
              <input
                id="admin-user-search"
                type="text"
                placeholder={t('admin.users.search_placeholder', '搜索邮箱 / 昵称...')}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className={cn(ADMIN_INPUT_CLASS, 'pl-10')}
              />
            </div>
          </div>
        }
      />

      {/* 错误态 */}
      {isError && (
        <div className="rounded-2xl border border-danger-500/30 bg-danger-100/60 text-danger-700 p-4 text-sm mb-4">
          <I18nText k="admin.users.load_failed" default="加载用户列表失败" />
          <button onClick={() => refetch()} className="ml-2 font-semibold underline">
            <I18nText k="common.retry" default="重试" />
          </button>
        </div>
      )}

      {/* 表格 */}
      <div className={cn(ADMIN_CARD_CLASS, 'overflow-hidden')}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="md:col-span-1">#</div>
          <div className="md:col-span-4">用户</div>
          <div className="md:col-span-4">邮箱</div>
          <div className="md:col-span-2">角色</div>
          <div className="md:col-span-1 text-right">操作</div>
        </div>
        {isLoading || outOfRange || (isPlaceholderData && users.length === 0) ? (
          <div className="p-5 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} variant="text" className="h-12 w-full" />
            ))}
          </div>
        ) : users.length > 0 ? (
          users.map((user, i) => {
            const roleMeta = ROLE_META[user.role] ?? ROLE_META.student;
            const RoleIcon = roleMeta.icon;
            return (
              <div
                key={user.id}
                className={cn(
                  'grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-4 items-center text-sm',
                  i < users.length - 1 && 'border-b border-neutral-100',
                  'hover:bg-neutral-50/80 transition-colors',
                  user.deletedAt && 'opacity-60',
                )}
              >
                <div className="col-span-12 md:col-span-1 text-xs font-medium text-neutral-500 tabular-nums">
                  {String((displayPage - 1) * pageLimit + i + 1).padStart(2, '0')}
                </div>
                <div className="col-span-12 md:col-span-4 flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-brand-700 text-ink-fg text-xs font-semibold flex items-center justify-center shrink-0">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                  <span className="font-semibold text-neutral-900 truncate">{user.name}</span>
                  {user.deletedAt && (
                    <span className="rounded-full bg-danger-100 text-danger-700 px-2.5 py-0.5 text-[11px] font-semibold shrink-0">
                      已停用
                    </span>
                  )}
                  {user.isHackathonParticipant && (
                    <span
                      className="rounded-full bg-brand-50 text-brand-900 px-2.5 py-0.5 text-[11px] font-semibold shrink-0"
                      title="报名过黑客松的用户"
                    >
                      黑客松
                    </span>
                  )}
                </div>
                <div className="col-span-12 md:col-span-4 text-xs text-neutral-600 truncate flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-neutral-500 shrink-0" />
                  <span className="truncate">{user.email}</span>
                </div>
                <div className="col-span-12 md:col-span-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                      roleMeta.color,
                    )}
                  >
                    <RoleIcon className="w-3 h-3" />
                    {roleMeta.label}
                  </span>
                </div>
                <div className="col-span-12 md:col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => handleSelectUser(user.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 hover:border-neutral-300 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" /> <I18nText k="admin.users.action.detail" default="详情" />
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-16 text-center text-sm text-neutral-500">
            {hasSearch ? (
              <div className="space-y-3">
                <p>
                  {t('admin.users.search_empty', '未找到与「{query}」匹配的用户').replace(
                    '{query}',
                    trimmedSearch,
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <AdminButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearch('');
                      setPage(1);
                    }}
                  >
                    {t('admin.users.clear_search', '清空搜索')}
                  </AdminButton>
                  {hasNonDefaultFilters && (
                    <AdminButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSearch('');
                        setAccountStatus('active');
                        setHackathonFilter('all');
                        setPage(1);
                      }}
                    >
                      {t('admin.users.reset_filters', '重置筛选')}
                    </AdminButton>
                  )}
                </div>
              </div>
            ) : hasNonDefaultFilters ? (
              <div className="space-y-3">
                <p>{t('admin.users.filter_empty', '当前筛选条件下暂无用户')}</p>
                <AdminButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAccountStatus('active');
                    setHackathonFilter('all');
                    setPage(1);
                  }}
                >
                  {t('admin.users.clear_filters', '清空筛选')}
                </AdminButton>
              </div>
            ) : (
              <I18nText k="admin.users.empty_initial" default="暂无用户" />
            )}
          </div>
        )}
      </div>

      {/* 分页 */}
      {usersRes && total > 0 && !outOfRange && !isError && (
        <nav
          aria-label={t('admin.users.pagination', '用户列表分页')}
          className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="text-neutral-500 tabular-nums">
            共 <span className="font-semibold text-neutral-900">{total}</span> 条 · 第{' '}
            <span className="font-semibold text-neutral-900">{page}</span> / {totalPages} 页
            {isFetching && <Loader2 className="w-3 h-3 inline ml-2 animate-spin" aria-hidden="true" />}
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

      {/* 详情 Drawer */}
      <Drawer
        open={!!selectedUserId}
        onClose={handleCloseDrawer}
        title={drawerTitle}
        width={520}
      >
        {detailLoading || (detailFetching && !activeDetail) ? (
          <div className="p-6 space-y-4" aria-busy="true" aria-label="正在加载用户详情">
            <Skeleton variant="text" className="h-6 w-1/2" />
            <Skeleton variant="rectangle" className="h-32 w-full" />
            <Skeleton variant="rectangle" className="h-24 w-full" />
          </div>
        ) : detailError ? (
          <div className="p-6">
            <QueryErrorState
              error={detailErrorObj}
              onRetry={() => {
                void refetchDetail();
              }}
              title={t('admin.users.detail_load_failed', '加载用户详情失败')}
            />
          </div>
        ) : activeDetail ? (
          <UserDetailContent
            key={activeDetail.id}
            detail={activeDetail}
            onChangeRole={(role) => roleMutation.mutate({ userId: activeDetail.id, role })}
            onGrantCourses={(courseIds) =>
              grantMutation.mutateAsync({ userId: activeDetail.id, courseIds }).then((res) => res.data)
            }
            onGrantDegrees={(degreeIds) =>
              grantDegreeMutation.mutateAsync({ userId: activeDetail.id, degreeIds }).then((res) => res.data)
            }
            onResetPassword={async () => {
              const targetId = activeDetail.id;
              const { data } = await api.post<{ temporaryPassword: string }>(
                `/api/v1/users/${targetId}/reset-password`,
              );
              queryClient.invalidateQueries({ queryKey: ['admin-user-detail', targetId] });
              queryClient.invalidateQueries({ queryKey: ['admin-user-activity', targetId] });
              return data;
            }}
            onDisable={() => setConfirmDelete(true)}
            onRestore={() => restoreMutation.mutate(activeDetail.id)}
            isUpdating={
              roleMutation.isPending ||
              grantMutation.isPending ||
              grantDegreeMutation.isPending ||
              disableMutation.isPending ||
              restoreMutation.isPending
            }
          />
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={confirmDelete && Boolean(selectedUserId)}
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          if (!selectedUserId) return;
          await disableMutation.mutateAsync(selectedUserId);
        }}
        title={t('admin.users.disable_confirm.title', '确认停用该用户?')}
        description={t('admin.users.delete_confirm.desc', '账号将被停用并立即吊销登录会话；历史报名、订单、证书和审计记录会保留。')}
        variant="danger"
        confirmText={t('admin.users.disable_confirm.confirm', '确认停用')}
      />
    </div>
  );
}

// =============================================================
// 抽屉内容(6 section)
// =============================================================
function UserDetailContent({
  detail,
  onChangeRole,
  onGrantCourses,
  onGrantDegrees,
  onResetPassword,
  onDisable,
  onRestore,
  isUpdating,
}: {
  detail: UserDetail;
  onChangeRole: (r: string) => void;
  onGrantCourses: (ids: string[]) => Promise<{ granted: number }>;
  onGrantDegrees: (ids: string[]) => Promise<{ granted: number }>;
  onResetPassword: () => Promise<{ temporaryPassword: string }>;
  onDisable: () => void;
  onRestore: () => void;
  isUpdating: boolean;
}) {
  const [courseInput, setCourseInput] = useState('');
  const [showGrant, setShowGrant] = useState(false);
  const [grantPending, setGrantPending] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [grantSuccess, setGrantSuccess] = useState<string | null>(null);

  const [showGrantDegree, setShowGrantDegree] = useState(false);
  const [selectedDegreeId, setSelectedDegreeId] = useState('');
  const [grantDegreePending, setGrantDegreePending] = useState(false);
  const [grantDegreeError, setGrantDegreeError] = useState<string | null>(null);
  const [grantDegreeSuccess, setGrantDegreeSuccess] = useState<string | null>(null);

  // 重置密码：抽屉内确认与一次性交接（仅保存在瞬时组件状态，关闭或切换用户即清除）
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const mountedRef = useRef(true);
  const resetLockRef = useRef(false);
  const grantLockRef = useRef(false);
  const grantDegreeLockRef = useRef(false);
  const resetTriggerRef = useRef<HTMLSpanElement>(null);
  const resetConfirmRef = useRef<HTMLDivElement>(null);
  const handoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (showResetConfirm) {
      resetConfirmRef.current?.focus();
    }
  }, [showResetConfirm]);

  useEffect(() => {
    if (tempPassword) {
      handoverRef.current?.focus();
    }
  }, [tempPassword]);

  const { getColor: getOrderStatusColor } = useEnum('order_status');
  const { t } = useI18n();
  const { formatDate, formatDateTime, formatNumber } = useLocaleDate();
  const activityQuery = useQuery({
    queryKey: ['admin-user-activity', detail.id],
    queryFn: () => auditLogsApi.list({ relatedUserId: detail.id, limit: 10 }),
  });
  const degreesQuery = useQuery({
    queryKey: ['admin-published-degrees'],
    queryFn: async () => {
      const { data } = await api.get<Array<{ id: string; title: string; status?: string }>>('/api/v1/degrees', {
        params: { status: 'published' },
      });
      return (Array.isArray(data) ? data : []).filter((d) => !d.status || d.status === 'published');
    },
    enabled: showGrantDegree,
    staleTime: 60_000,
  });

  const roleMeta = ROLE_META[detail.role] ?? ROLE_META.student;
  const RoleIcon = roleMeta.icon;
  const isDisabled = Boolean(detail.deletedAt);
  const isBusy = isUpdating || resetPending || grantPending || grantDegreePending;
  // 优先 API colorClass, fallback 走原硬编码
  const orderStatusClass = (s: string) =>
    getOrderStatusColor(s) || FALLBACK_STATUS_COLOR[s] || FALLBACK_STATUS_COLOR.pending;

  const focusResetTrigger = () => {
    const btn = resetTriggerRef.current?.querySelector('button');
    btn?.focus();
  };

  const handleOpenResetConfirm = () => {
    if (isDisabled || isBusy) return;
    setTempPassword(null);
    setCopyStatus('idle');
    setResetError(null);
    setShowResetConfirm(true);
  };

  const handleCancelReset = () => {
    if (resetPending) return;
    setShowResetConfirm(false);
    setResetError(null);
    focusResetTrigger();
  };

  const handleConfirmReset = async () => {
    if (resetLockRef.current || resetPending || isDisabled) return;
    resetLockRef.current = true;
    setResetPending(true);
    setResetError(null);
    try {
      const result = await onResetPassword();
      if (!mountedRef.current) return;
      if (!result?.temporaryPassword) {
        setResetError(t('admin.users.reset.empty_result', '未收到临时密码，请重试'));
        return;
      }
      setShowResetConfirm(false);
      setTempPassword(result.temporaryPassword);
      setCopyStatus('idle');
    } catch (err) {
      if (!mountedRef.current) return;
      setResetError(
        extractErrorMessage(err, t('admin.users.toast.reset_failed', '重置密码失败，请稍后重试')),
      );
    } finally {
      resetLockRef.current = false;
      if (mountedRef.current) {
        setResetPending(false);
      }
    }
  };

  const handleCopyTempPassword = async () => {
    if (!tempPassword) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(tempPassword);
        if (mountedRef.current) setCopyStatus('copied');
        return;
      }
      setCopyStatus('failed');
    } catch {
      if (mountedRef.current) setCopyStatus('failed');
    }
  };

  const handleDismissHandover = () => {
    setTempPassword(null);
    setCopyStatus('idle');
    focusResetTrigger();
  };

  const handleGrantCoursesSubmit = async () => {
    if (grantLockRef.current || grantPending || isDisabled) return;
    setGrantError(null);
    setGrantSuccess(null);
    const { ids, invalidIds } = parseCourseIds(courseInput);
    if (ids.length === 0 && invalidIds.length === 0) {
      setGrantError(t('admin.users.grant.empty_course_ids', '请输入至少一个课程 UUID'));
      return;
    }
    if (invalidIds.length > 0) {
      setGrantError(
        t('admin.users.grant.invalid_course_uuids', '课程 ID 须为有效的 UUID v4 格式，请检查：{ids}').replace(
          '{ids}',
          invalidIds.join(', '),
        ),
      );
      return;
    }
    grantLockRef.current = true;
    setGrantPending(true);
    try {
      const res = await onGrantCourses(ids);
      if (!mountedRef.current) return;
      setCourseInput('');
      setShowGrant(false);
      setGrantSuccess(
        t('admin.users.toast.grant_success', '已授权 {count} 门课程').replace('{count}', String(res.granted)),
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setGrantError(
        extractErrorMessage(err, t('admin.users.toast.grant_failed', '授权失败，请检查课程 ID 后重试')),
      );
    } finally {
      grantLockRef.current = false;
      if (mountedRef.current) {
        setGrantPending(false);
      }
    }
  };

  const handleGrantDegreeSubmit = async () => {
    if (grantDegreeLockRef.current || grantDegreePending || isDisabled) return;
    setGrantDegreeError(null);
    setGrantDegreeSuccess(null);
    if (!selectedDegreeId) {
      setGrantDegreeError(t('admin.users.toast.empty_degree_id', '请选择要开通的学位'));
      return;
    }
    grantDegreeLockRef.current = true;
    setGrantDegreePending(true);
    try {
      const res = await onGrantDegrees([selectedDegreeId]);
      if (!mountedRef.current) return;
      setSelectedDegreeId('');
      setShowGrantDegree(false);
      setGrantDegreeSuccess(
        t('admin.users.toast.grant_degree_success', '已开通 {count} 个学位').replace('{count}', String(res.granted)),
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setGrantDegreeError(
        extractErrorMessage(err, t('admin.users.toast.grant_degree_failed', '开通学位失败，请稍后重试')),
      );
    } finally {
      grantDegreeLockRef.current = false;
      if (mountedRef.current) {
        setGrantDegreePending(false);
      }
    }
  };

  return (
    <div className="divide-y divide-neutral-200/70">
      {/* 1) 基本信息 */}
      <section className="p-5">
        <SectionTitle icon={UserIcon} title={t('admin.users.section.basic', '基本信息')} />
        <div className="grid grid-cols-2 gap-4 mt-3 text-sm">
          <Field label={t('admin.users.field.user_id', '用户 ID')} value={<span className="font-mono text-xs text-neutral-700">{detail.id}</span>} />
          <Field label={t('admin.users.field.role', '角色')}>
            <span
              className={cn(
                'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                roleMeta.color,
              )}
            >
              <RoleIcon className="w-3 h-3" /> {roleMeta.label}
            </span>
          </Field>
          <Field label={t('admin.users.field.created_at', '注册时间')} value={formatDate(detail.createdAt)} />
          <Field label={t('admin.users.field.last_login', '最后登录')} value={formatDateTime(detail.lastLoginAt)} />
          <Field
            label={t('admin.users.field.points', '积分')}
            value={`${formatNumber(detail.points)} (Lv.${detail.level})`}
          />
          <Field label={t('admin.users.field.password_reset', '需重置密码')}>
            {detail.passwordResetRequired ? (
              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-warning-100 text-warning-700">
                <I18nText k="admin.users.flag.yes" default="是" />
              </span>
            ) : (
              <span className="text-neutral-500">
                <I18nText k="admin.users.flag.no" default="否" />
              </span>
            )}
          </Field>
          <Field label={t('admin.users.field.hackathon_participant', '黑客松用户')}>
            {detail.isHackathonParticipant ? (
              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-brand-50 text-brand-900">
                黑客松
              </span>
            ) : (
              <span className="text-neutral-500">
                <I18nText k="admin.users.flag.no" default="否" />
              </span>
            )}
          </Field>
          <Field
            label="账号状态"
            value={
              isDisabled ? (
                <span className="inline-flex items-center rounded-full bg-danger-100 text-danger-700 px-2.5 py-0.5 text-[11px] font-semibold">
                  已停用 · {formatDateTime(detail.deletedAt)}
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-success-100 text-success-700 px-2.5 py-0.5 text-[11px] font-semibold">
                  正常
                </span>
              )
            }
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-4">
          <select
            value={detail.role}
            onChange={(e) => onChangeRole(e.target.value)}
            disabled={isBusy || isDisabled}
            aria-label={t('admin.users.field.change_role', '修改角色')}
            className={cn(ADMIN_INPUT_CLASS, 'w-auto py-1.5 text-xs')}
          >
            <option value="student">student</option>
            <option value="instructor">instructor</option>
            <option value="admin">admin</option>
          </select>
          <span ref={resetTriggerRef} className="inline-flex">
            <AdminButton
              size="sm"
              variant="secondary"
              disabled={isBusy || isDisabled}
              onClick={handleOpenResetConfirm}
            >
              <I18nText k="admin.users.action.reset_password" default="重置密码" />
            </AdminButton>
          </span>
          {isDisabled ? (
            <AdminButton size="sm" variant="primary" disabled={isBusy} onClick={onRestore}>
              恢复账号
            </AdminButton>
          ) : (
            <AdminButton size="sm" variant="danger" disabled={isBusy} onClick={onDisable}>
              停用账号
            </AdminButton>
          )}
        </div>
        {showResetConfirm && (
          <div
            ref={resetConfirmRef}
            tabIndex={-1}
            role="region"
            aria-label={t('admin.users.reset.confirm_region', '确认重置密码')}
            className="mt-3 rounded-2xl border border-warning-500/40 bg-warning-100/70 p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-warning-500/40"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-warning-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                <p className="font-semibold text-neutral-900">确认重置该账号密码？</p>
                <p className="text-neutral-700 break-all">
                  目标账号：<span className="font-semibold text-neutral-900">{detail.name}</span>（
                  <span className="font-mono">{detail.email}</span>）
                </p>
                <ul className="list-disc pl-4 space-y-0.5 text-neutral-700">
                  <li>将生成新的一次性临时密码，原密码立即失效。</li>
                  <li>现有登录会话将被立即吊销，账号需在下次登录时修改密码。</li>
                </ul>
              </div>
            </div>
            {resetError && (
              <div
                role="alert"
                className="rounded-xl border border-danger-500/30 bg-danger-100 px-3 py-2 text-xs font-medium text-danger-700 break-words"
              >
                {resetError}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={resetPending}
                onClick={handleCancelReset}
              >
                <I18nText k="common.cancel" default="取消" />
              </AdminButton>
              <AdminButton
                size="sm"
                variant="danger"
                disabled={resetPending || isUpdating || isDisabled}
                onClick={() => void handleConfirmReset()}
              >
                {resetPending
                  ? t('admin.users.action.resetting_password', '重置中…')
                  : t('admin.users.action.confirm_reset_password', '确认重置')}
              </AdminButton>
            </div>
          </div>
        )}
        {tempPassword && (
          <div
            ref={handoverRef}
            tabIndex={-1}
            role="region"
            aria-label={t('admin.users.reset.handover_region', '一次性临时密码交接')}
            className="mt-3 rounded-2xl border border-success-500/40 bg-success-100/70 p-4 space-y-3 focus:outline-none focus:ring-2 focus:ring-success-500/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <KeyRound className="w-4 h-4 text-success-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 text-xs space-y-1">
                  <p className="font-semibold text-neutral-900">临时密码已生成（仅展示一次）</p>
                  <p className="text-neutral-700 break-all">
                    请通过安全渠道交付给 <span className="font-semibold text-neutral-900">{detail.name}</span>（
                    <span className="font-mono">{detail.email}</span>）。关闭本提示、切换用户或关闭抽屉后将立即清除，不会保留。
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissHandover}
                aria-label="关闭并清除临时密码"
                className="p-1 rounded-full text-neutral-600 hover:bg-neutral-0/60 hover:text-neutral-900 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={tempPassword}
                aria-label="一次性临时密码"
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 rounded-xl border border-neutral-200 bg-neutral-0 px-3 py-2 font-mono text-xs font-semibold text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
              <AdminButton
                size="sm"
                variant="primary"
                onClick={() => void handleCopyTempPassword()}
              >
                {copyStatus === 'copied' ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    已复制
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    复制临时密码
                  </>
                )}
              </AdminButton>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span role="status" aria-live="polite" className="text-neutral-700">
                {copyStatus === 'copied'
                  ? '已复制到剪贴板，交接完成后请及时关闭。'
                  : copyStatus === 'failed'
                    ? '无法自动复制，请选中上方临时密码手动复制。'
                    : '该账号下次登录将被要求重新设置密码。'}
              </span>
              <AdminButton
                size="sm"
                variant="secondary"
                onClick={handleDismissHandover}
              >
                我已交接，清除提示
              </AdminButton>
            </div>
          </div>
        )}
        <p className="text-xs text-neutral-500 mt-2.5 leading-relaxed">
          停用后所有访问令牌与刷新会话立即失效；恢复不会删除或重建历史业务数据。
        </p>
      </section>

      {/* 2) 学习概况 */}
      <section className="p-5">
        <SectionTitle icon={GraduationCap} title={t('admin.users.section.learning', '学习概况')} />
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-3">
          <StatBox label={t('admin.users.stat.enrollments', '报名课程')} value={detail._count.enrollments} />
          <StatBox label={t('admin.users.stat.orders', '订单')} value={detail._count.orders} />
          <StatBox label={t('admin.users.stat.certificates', '证书')} value={detail._count.certificates} />
          <StatBox label={t('admin.users.stat.progress', '进度记录')} value={detail._count.progressRecords} />
          <StatBox label={t('admin.users.stat.submissions', '作品提交')} value={detail._count.submissions} />
          <StatBox label={t('admin.users.stat.points', '积分')} value={detail.points} />
        </div>
        {detail.enrollments.length > 0 && (
          <div className="mt-4">
            <h4 className="text-xs font-semibold text-neutral-500 mb-2">
              <I18nText k="admin.users.recent_enrollments" default="最近报名 (前 20)" />
            </h4>
            <ul className="space-y-1.5 text-xs">
              {detail.enrollments.slice(0, 10).map((e) => {
                // P1 修复(2026-07-24): 完成度 + "已完成" 标记
                const total = e.course?._count?.lessons ?? 0;
                const pct = e.progressPercent ?? 0;
                const isDone = e.isCompleted ?? false;
                return (
                  <li
                    key={e.id}
                    className="rounded-xl bg-neutral-50/80 border border-neutral-200/60 py-2 px-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate flex-1 font-medium text-neutral-800">
                        {e.course?.title ?? e.degree?.title ?? t('admin.users.unknown_course', '未知课程')}
                      </span>
                      {e.course && total > 0 && (
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-semibold shrink-0',
                            isDone
                              ? 'bg-success-100 text-success-700'
                              : pct > 0
                                ? 'bg-brand-50 text-brand-900'
                                : 'bg-neutral-100 text-neutral-500',
                          )}
                        >
                          {isDone ? '✓ 已完成' : `${pct}%`}
                        </span>
                      )}
                      <span className="text-neutral-500 whitespace-nowrap tabular-nums">
                        {formatDate(e.enrolledAt)}
                      </span>
                    </div>
                    {e.course && total > 0 && !isDone && pct > 0 && (
                      <div className="mt-1.5 h-1.5 rounded-full bg-neutral-200/80 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-brand-500 transition-[width]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* 3) 订单 */}
      <section className="p-5">
        <SectionTitle
          icon={ShoppingBag}
          title={t('admin.users.section.orders', '订单 ({count})').replace('{count}', String(detail._count.orders))}
        />
        {detail.orders.length === 0 ? (
          <p className="text-xs text-neutral-500 mt-2">
            <I18nText k="admin.users.no_orders" default="无订单" />
          </p>
        ) : (
          <ul className="space-y-1.5 mt-3 text-xs">
            {detail.orders.slice(0, 10).map((o) => (
              <li
                key={o.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50/80 border border-neutral-200/60 py-2 px-3"
              >
                <div className="min-w-0">
                  <div className="font-mono font-medium text-neutral-900">{o.id.slice(0, 8).toUpperCase()}</div>
                  <div className="text-neutral-500">{o.type} · ¥{Number(o.amount).toFixed(2)}</div>
                </div>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                    orderStatusClass(o.status),
                  )}
                >
                  {o.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 4) 证书 */}
      <section className="p-5">
        <SectionTitle
          icon={Award}
          title={t('admin.users.section.certificates', '证书 ({count})').replace('{count}', String(detail._count.certificates))}
        />
        {detail.certificates.length === 0 ? (
          <p className="text-xs text-neutral-500 mt-2">
            <I18nText k="admin.users.no_certificates" default="未获证书" />
          </p>
        ) : (
          <ul className="space-y-1.5 mt-3 text-xs">
            {detail.certificates.slice(0, 10).map((c) => (
              <li
                key={c.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-neutral-50/80 border border-neutral-200/60 py-2 px-3"
              >
                <div className="min-w-0">
                  <div className="font-medium text-neutral-900 truncate">{c.title}</div>
                  <div className="font-mono text-[11px] text-neutral-500">{c.serialNumber}</div>
                </div>
                <span className="text-xs text-neutral-500 whitespace-nowrap tabular-nums">
                  {formatDate(c.issuedAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 5) 积分 */}
      <section className="p-5">
        <SectionTitle
          icon={Coins}
          title={t('admin.users.section.points', '积分 (当前 {count})').replace('{count}', String(detail.points))}
        />
        {detail.pointTransactions.length === 0 ? (
          <p className="text-xs text-neutral-500 mt-2">
            <I18nText k="admin.users.no_point_history" default="无流水" />
          </p>
        ) : (
          <ul className="space-y-1.5 mt-3 text-xs">
            {detail.pointTransactions.slice(0, 10).map((p) => {
              const amount = p.amount ?? p.delta ?? 0;
              const isRevoked = Boolean(p.deletedAt);
              return (
                <li
                  key={p.id}
                  className={cn(
                    'flex items-center justify-between gap-2 rounded-xl border border-neutral-200/60 py-2 px-3',
                    isRevoked ? 'bg-neutral-50/70 text-neutral-500' : 'bg-neutral-50/80',
                  )}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span className={cn('truncate', isRevoked ? 'text-neutral-500' : 'text-neutral-700')}>
                      {p.reason}
                    </span>
                    {isRevoked && (
                      <span
                        className="inline-flex items-center rounded-full bg-neutral-200 text-neutral-600 px-2 py-0.5 text-[11px] font-semibold shrink-0"
                        title={p.deletedAt ? `已回收 · ${formatDateTime(p.deletedAt)}` : '已回收'}
                      >
                        已回收
                      </span>
                    )}
                  </div>
                  <span
                    className={cn(
                      'font-semibold tabular-nums shrink-0',
                      isRevoked
                        ? 'text-neutral-500 line-through'
                        : amount >= 0
                          ? 'text-success-700'
                          : 'text-danger-700',
                    )}
                  >
                    {amount >= 0 ? '+' : ''}
                    {amount}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 6) 授权课程与开通学位 */}
      <section className="p-5 space-y-4">
        <SectionTitle icon={RefreshCw} title={t('admin.users.section.grant', '授权课程与学位')} />
        <div className="flex flex-wrap gap-2">
          {!showGrant && (
            <AdminButton
              size="sm"
              variant="secondary"
              disabled={isBusy || isDisabled}
              onClick={() => {
                setGrantError(null);
                setGrantSuccess(null);
                setShowGrant(true);
              }}
            >
              <I18nText k="admin.users.action.grant_new" default="授权新课程" />
            </AdminButton>
          )}
          {!showGrantDegree && (
            <AdminButton
              size="sm"
              variant="secondary"
              disabled={isBusy || isDisabled}
              onClick={() => {
                setGrantDegreeError(null);
                setGrantDegreeSuccess(null);
                setShowGrantDegree(true);
              }}
            >
              <I18nText k="admin.users.action.grant_degree" default="开通学位" />
            </AdminButton>
          )}
        </div>
        {grantSuccess && (
          <div
            role="status"
            className="rounded-xl border border-success-500/30 bg-success-100 px-3 py-2 text-xs font-medium text-success-700"
          >
            {grantSuccess}
          </div>
        )}
        {grantDegreeSuccess && (
          <div
            role="status"
            className="rounded-xl border border-success-500/30 bg-success-100 px-3 py-2 text-xs font-medium text-success-700"
          >
            {grantDegreeSuccess}
          </div>
        )}
        {showGrant && (
          <div className="space-y-3 rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-3.5">
            <AdminField
              label={t('admin.users.field.course_ids', '课程 ID（UUID，逗号分隔）')}
              value={courseInput}
              onChange={(value) => {
                setCourseInput(value);
                if (grantError) setGrantError(null);
              }}
              disabled={grantPending || isUpdating || isDisabled}
              placeholder={t('admin.users.placeholder.course_ids', `例如：${EXAMPLE_COURSE_UUID}`)}
            />
            <p className="text-[11px] text-neutral-500">
              支持多个课程 UUID，使用英文逗号、中文逗号或换行分隔。
            </p>
            {grantError && (
              <div
                role="alert"
                className="rounded-xl border border-danger-500/30 bg-danger-100 px-3 py-2 text-xs font-medium text-danger-700 break-words"
              >
                {grantError}
              </div>
            )}
            <div className="flex gap-2">
              <AdminButton
                size="sm"
                variant="primary"
                disabled={grantPending || isUpdating || isDisabled}
                onClick={() => void handleGrantCoursesSubmit()}
              >
                {grantPending
                  ? t('admin.users.action.granting', '授权中…')
                  : <I18nText k="admin.users.action.confirm_grant" default="确认授权" />}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={grantPending}
                onClick={() => {
                  setShowGrant(false);
                  setCourseInput('');
                  setGrantError(null);
                }}
              >
                <I18nText k="common.cancel" default="取消" />
              </AdminButton>
            </div>
          </div>
        )}
        {showGrantDegree && (
          <div className="space-y-3 rounded-xl border border-neutral-200/80 bg-neutral-50/60 p-3.5">
            <div>
              <label htmlFor="admin-grant-degree-select" className="block text-xs font-medium text-neutral-700 mb-1.5">
                {t('admin.users.field.degree_id', '选择已发布学位')}
              </label>
              {degreesQuery.isLoading ? (
                <p className="text-xs text-neutral-500 py-1.5">加载学位列表…</p>
              ) : degreesQuery.isError ? (
                <button
                  type="button"
                  onClick={() => degreesQuery.refetch()}
                  className="text-xs font-semibold text-danger-700 underline py-1"
                >
                  学位列表加载失败，点击重试
                </button>
              ) : (degreesQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-neutral-500 py-1.5">暂无已发布学位</p>
              ) : (
                <select
                  id="admin-grant-degree-select"
                  aria-label="选择已发布学位"
                  value={selectedDegreeId}
                  onChange={(e) => {
                    setSelectedDegreeId(e.target.value);
                    if (grantDegreeError) setGrantDegreeError(null);
                  }}
                  disabled={grantDegreePending || isUpdating || isDisabled}
                  className={ADMIN_INPUT_CLASS}
                >
                  <option value="">请选择学位…</option>
                  {(degreesQuery.data ?? []).map((degree) => (
                    <option key={degree.id} value={degree.id}>
                      {degree.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
            {grantDegreeError && (
              <div
                role="alert"
                className="rounded-xl border border-danger-500/30 bg-danger-100 px-3 py-2 text-xs font-medium text-danger-700 break-words"
              >
                {grantDegreeError}
              </div>
            )}
            <div className="flex gap-2">
              <AdminButton
                size="sm"
                variant="primary"
                disabled={grantDegreePending || isUpdating || isDisabled || !selectedDegreeId}
                onClick={() => void handleGrantDegreeSubmit()}
              >
                {grantDegreePending
                  ? t('admin.users.action.granting_degree', '开通中…')
                  : <I18nText k="admin.users.action.confirm_grant_degree" default="确认开通" />}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="secondary"
                disabled={grantDegreePending}
                onClick={() => {
                  setShowGrantDegree(false);
                  setSelectedDegreeId('');
                  setGrantDegreeError(null);
                }}
              >
                <I18nText k="common.cancel" default="取消" />
              </AdminButton>
            </div>
          </div>
        )}
      </section>

      {/* 7) 活动日志 */}
      <section className="p-5">
        <SectionTitle icon={Calendar} title={t('admin.users.section.activity', '活动日志')} />
        {activityQuery.isLoading ? (
          <p className="mt-2 text-xs text-neutral-500">加载中…</p>
        ) : activityQuery.isError ? (
          <button
            type="button"
            onClick={() => activityQuery.refetch()}
            className="mt-2 text-xs font-semibold text-danger-700 underline"
          >
            活动日志加载失败，点击重试
          </button>
        ) : activityQuery.data?.data.length ? (
          <ul className="mt-3 space-y-1.5">
            {activityQuery.data.data.map((log) => (
              <li key={log.id} className="rounded-xl bg-neutral-50/80 border border-neutral-200/60 px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-neutral-900">{log.action}</span>
                  <span className="whitespace-nowrap text-[11px] text-neutral-500 tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </span>
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-neutral-500">
                  {log.entity}{log.entityId ? ` · ${log.entityId}` : ''}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-neutral-500">暂无活动记录</p>
        )}
      </section>
    </div>
  );
}

function SectionTitle({ icon: Icon, title }: { icon: typeof UserIcon; title: string }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold text-neutral-900">
      <Icon className="w-4 h-4 text-brand-900" />
      {title}
    </h3>
  );
}

function Field({ label, children, value }: { label: string; children?: React.ReactNode; value?: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-medium text-neutral-500 mb-0.5">
        {label}
      </div>
      <div className="text-sm font-medium text-neutral-900">{children ?? value}</div>
    </div>
  );
}

function StatBox({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-3 text-center">
      <div className="text-2xl font-bold text-neutral-900 tabular-nums">{value}</div>
      <div className="text-xs font-medium text-neutral-500 mt-1">
        {label}
      </div>
    </div>
  );
}
