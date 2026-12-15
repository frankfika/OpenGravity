/**
 * AdminAuditLogsPage — 审计日志
 *
 * 列表 + 过滤(entity / action / userId)+ 分页
 * 数据源:GET /api/v1/audit-logs
 *
 * 7 tab 切换常见 entity (后端支持大小写不敏感匹配):
 *   - all        (无过滤)
 *   - order      (entity=order)
 *   - review     (entity=review)
 *   - course     (entity=course)
 *   - user       (entity=user)
 *   - degree     (entity=degree)
 *   - hackathon  (entity=hackathon)
 */
import { useState, useMemo, useId } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { Search, FileText, ShoppingCart, Star, BookOpen, Users, GraduationCap, Trophy, Loader2 } from 'lucide-react';
import { auditLogsApi, type AuditLogEntry } from '../../lib/auditLogsApi';
import { Drawer } from '../../components/ui/Drawer';
import { AdminPageHeader, ADMIN_CARD_CLASS } from './components/AdminForm';

type AuditTabId = 'all' | 'order' | 'review' | 'course' | 'user' | 'degree' | 'hackathon';

const TABS: {
  id: AuditTabId;
  label: string;
  entity?: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'all', label: '全部', icon: FileText },
  { id: 'order', label: '订单', entity: 'order', icon: ShoppingCart },
  { id: 'review', label: '评价', entity: 'review', icon: Star },
  { id: 'course', label: '课程', entity: 'course', icon: BookOpen },
  { id: 'user', label: '用户', entity: 'user', icon: Users },
  { id: 'degree', label: '学位', entity: 'degree', icon: GraduationCap },
  { id: 'hackathon', label: '黑客松', entity: 'hackathon', icon: Trophy },
];

const ENTITY_LABELS: Record<string, string> = {
  order: '订单',
  review: '评价',
  course: '课程',
  chapter: '章节',
  lesson: '课时',
  resource: '资源',
  user: '用户',
  degree: '学位',
  hackathon: '黑客松',
  hackathon_registration: '黑客松报名',
  announcement: '公告',
  submission: '作品提交',
  certificate: '证书',
  enrollment: '报名',
  notification: '通知',
  instructor: '讲师',
  instructor_expertise: '讲师擅长',
  course_instructor_link: '课程讲师关联',
  ai_config: 'AI 配置',
  ai_runtime_control: 'AI 运行控制',
  enterprise_inquiry: '企业咨询',
};

function getEntityLabel(entity: string): string {
  return ENTITY_LABELS[entity.trim().toLowerCase()] ?? entity;
}

const PAGE_SIZE = 20;

function formatDetails(details: AuditLogEntry['details'], indent?: number) {
  if (details == null) return '暂无详情';
  return JSON.stringify(details, (key, value) => {
    // 保留 usedInviteToken 等布尔标记，列表预览和详情使用相同的遮蔽规则。
    const sensitive = /password|secret|token|authorization|cookie|api[_-]?key|email|phone/i.test(key);
    return sensitive && value != null && typeof value !== 'boolean' ? '[已隐藏]' : value;
  }, indent);
}

export function AdminAuditLogsPage() {
  const [tab, setTab] = useState<AuditTabId>('all');
  const [userIdFilter, setUserIdFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);
  // P2-3 a11y: 两个过滤框的可访问名(sr-only label, 不改视觉)
  const userIdFilterId = useId();
  const actionFilterId = useId();

  const activeTab = TABS.find((t) => t.id === tab)!;

  const queryParams = useMemo(
    () => ({
      entity: activeTab.entity,
      userId: userIdFilter || undefined,
      action: actionFilter || undefined,
      page,
      limit: PAGE_SIZE,
    }),
    [activeTab.entity, userIdFilter, actionFilter, page],
  );

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ['admin-audit-logs', queryParams],
    queryFn: () => auditLogsApi.list(queryParams),
    placeholderData: keepPreviousData,
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      {/* Header */}
      <AdminPageHeader
        eyebrow="Admin · Audit Logs"
        title="审计日志"
        description="全部敏感操作记录 · 仅 admin 可读 · 后端 guard 校验角色"
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        {TABS.map((t) => {
          const active = t.id === tab;
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setPage(1);
              }}
              className={`rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-neutral-900 text-neutral-0'
                  : 'bg-neutral-100 text-neutral-600 hover:text-neutral-900 hover:bg-neutral-200/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className={`${ADMIN_CARD_CLASS} p-4 mb-4 flex flex-col md:flex-row gap-3`}>
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 focus-within:border-brand-500 focus-within:bg-neutral-0 focus-within:ring-2 focus-within:ring-brand-500/20 transition-colors">
          <Search className="w-4 h-4 text-neutral-500 shrink-0" />
          <label htmlFor={userIdFilterId} className="sr-only">
            按 userId 过滤
          </label>
          <input
            id={userIdFilterId}
            type="text"
            value={userIdFilter}
            onChange={(e) => {
              setUserIdFilter(e.target.value);
              setPage(1);
            }}
            placeholder="按 userId 过滤"
            className="flex-1 py-2 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none font-mono"
          />
        </div>
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 focus-within:border-brand-500 focus-within:bg-neutral-0 focus-within:ring-2 focus-within:ring-brand-500/20 transition-colors">
          <Search className="w-4 h-4 text-neutral-500 shrink-0" />
          <label htmlFor={actionFilterId} className="sr-only">
            按 action 过滤
          </label>
          <input
            id={actionFilterId}
            type="text"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="按 action 过滤（如 course.create）"
            className="flex-1 py-2 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none font-mono"
          />
        </div>
      </div>

      {/* Table */}
      <div className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="col-span-3">时间</div>
          <div className="col-span-2">操作人</div>
          <div className="col-span-2">动作</div>
          <div className="col-span-2">实体</div>
          <div className="col-span-3">详情</div>
        </div>
        {isLoading ? (
          <div className="p-16 text-center text-sm text-neutral-500 flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
            加载中…
          </div>
        ) : isError ? (
          <div className="p-16 text-center text-sm text-danger-700">
            加载失败：{(error as any)?.message ?? '未知错误'}
          </div>
        ) : !data || data.data.length === 0 ? (
          <div className="p-16 text-center text-sm text-neutral-500">暂无日志</div>
        ) : (
          data.data.map((log) => (
            <div
              key={log.id}
              className="grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-5 py-4 text-sm border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50/70 transition-colors items-center"
            >
              <div className="col-span-12 md:col-span-3 text-xs font-mono text-neutral-500">
                {new Date(log.createdAt).toLocaleString('zh-CN')}
              </div>
              <div className="col-span-12 md:col-span-2 font-mono text-xs truncate text-neutral-800">
                {log.userId ? (
                  <span title={log.userId}>
                    {log.userId.slice(0, 8)}…
                  </span>
                ) : (
                  <span className="text-neutral-500">system</span>
                )}
              </div>
              <div className="col-span-12 md:col-span-2 min-w-0">
                <span className="inline-block max-w-full break-all rounded-lg px-2.5 py-1 bg-neutral-100 text-neutral-700 text-[11px] font-semibold font-mono">
                  {log.action}
                </span>
              </div>
              <div className="col-span-12 md:col-span-2 min-w-0 break-words text-xs">
                <span className="font-semibold text-neutral-900" title={log.entity}>
                  {getEntityLabel(log.entity)}
                </span>
                {log.entityId && (
                  <span className="text-neutral-500 font-mono text-[11px] ml-1">
                    · {log.entityId.slice(0, 6)}…
                  </span>
                )}
              </div>
              <div className="col-span-12 md:col-span-3 min-w-0 text-xs text-neutral-500">
                <p className="truncate font-mono">{formatDetails(log.details)}</p>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-label={`查看详情（${log.action}）`}
                  onClick={() => setSelected(log)}
                  className="mt-1 py-1 font-semibold text-brand-700 hover:underline"
                >
                  查看详情
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <Drawer open={!!selected} title="审计详情" onClose={() => setSelected(null)}>
        {selected && (
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-4 break-words p-6 text-sm">
            <dt className="text-neutral-500">时间</dt>
            <dd>{new Date(selected.createdAt).toLocaleString('zh-CN')}</dd>
            <dt className="text-neutral-500">操作人</dt>
            <dd className="font-mono">{selected.userId || 'system'}</dd>
            <dt className="text-neutral-500">动作</dt>
            <dd className="font-mono">{selected.action}</dd>
            <dt className="text-neutral-500">实体</dt>
            <dd>
              {getEntityLabel(selected.entity)}
              {selected.entityId && <span className="block font-mono">{selected.entityId}</span>}
            </dd>
            <dt className="col-span-2 text-neutral-500">详情</dt>
            <dd className="col-span-2 min-w-0">
              <pre tabIndex={0} className="whitespace-pre-wrap rounded-xl bg-neutral-50 p-4 text-xs leading-relaxed">
                {formatDetails(selected.details, 2)}
              </pre>
            </dd>
          </dl>
        )}
      </Drawer>

      {/* Pagination */}
      {data && data.total > 0 && (
        <div className="flex items-center justify-between mt-4 text-xs">
          <div className="text-neutral-500">
            共 <span className="font-semibold text-neutral-900">{data.total}</span> 条 · 第{' '}
            <span className="font-semibold text-neutral-900">{page}</span> / {totalPages} 页
            {isFetching && <Loader2 className="w-3 h-3 inline ml-2 animate-spin" />}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              上一页
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="rounded-full border border-neutral-200 bg-neutral-0 px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
