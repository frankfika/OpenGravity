import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Eye, Search } from 'lucide-react';
import {
  adminHackathonsApi,
  pageItems,
  pageTotal,
  type AdminRegistration,
  type RegistrationAttachment,
  type RegistrationField,
  type RegistrationStatusFilter,
} from './types';
import { Drawer } from '../../../components/ui/Drawer';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { useApiMutation } from '../../../hooks/useApiMutation';
import { useToast } from '../../../components/auth/Toast';
import { CsvDownload } from './CsvDownload';
import { registrationContactKind } from '@secondplanet/shared-types';
import {
  AdminPanel,
  ADMIN_INPUT_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';

const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  registered: '有效报名',
  cancelled: '已取消',
  checked_in: '已签到',
};

const PAGE_SIZE = 50;

const STATUS_FILTER_OPTIONS: Array<{ value: '' | RegistrationStatusFilter; label: string }> = [
  { value: '', label: '全部状态' },
  { value: 'active', label: '有效报名（已报名 + 已签到）' },
  { value: 'registered', label: '已报名未签到' },
  { value: 'checked_in', label: '已签到' },
  { value: 'cancelled', label: '已取消' },
];

export function RegistrationsPanel({ hackathonId, title }: { hackathonId: string; title?: string }) {
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | RegistrationStatusFilter>('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AdminRegistration | null>(null);
  const [pendingCancel, setPendingCancel] = useState<AdminRegistration | null>(null);


  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-hackathon-registrations', hackathonId, search, statusFilter, page],
    queryFn: async () => adminHackathonsApi.getRegistrations(hackathonId, {
      ...(search ? { search } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      page,
      limit: PAGE_SIZE,
    }),
  });

  // 签到 / 代取消 —— 原先后台报名面板完全只读（无任何 mutation），「已签到」徽章永远出现不了
  const updateMutation = useApiMutation({
    mutationFn: ({ registrationId, action }: { registrationId: string; action: 'check_in' | 'cancel' }) =>
      adminHackathonsApi.updateRegistration(hackathonId, registrationId, action),
    invalidateKeys: [
      ['admin-hackathon-registrations', hackathonId],
      ['admin-hackathon-registration-summary', hackathonId],
      ['hackathon', hackathonId],
    ],
    onSuccess: () => setPendingCancel(null),
  });

  // 统计走独立端点: 列表接口是分页的(items.length 只是当前页条数),
  // 直接拿它当总数会在报名超过一页时与前台「N 人已报名」对不上,
  // 管理员会误判报名数据丢失。
  const { data: summary, isError: summaryError, refetch: refetchSummary } = useQuery({
    queryKey: ['admin-hackathon-registration-summary', hackathonId],
    queryFn: () => adminHackathonsApi.getRegistrationSummary(hackathonId),
  });

  const items = data ? pageItems<AdminRegistration>(data) : [];
  const total = pageTotal(data);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (data && page > totalPages) setPage(totalPages);
  }, [data, page, totalPages]);

  const applySearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  return (
    <AdminPanel title={`报名名单 (共 ${total} 条)`}>
      <div className="grid gap-3 mb-3 xl:grid-cols-[minmax(0,1fr)_14rem_auto]">
        <form className="flex min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); applySearch(searchInput.trim()); }}>
          <input aria-label="搜索报名人" maxLength={200} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="姓名、邮箱、联系方式或表单答案" className={ADMIN_INPUT_CLASS} />
          <button type="submit" className={ADMIN_OUTLINE_BUTTON_CLASS}><Search className="w-4 h-4" /> 搜索</button>
        </form>
        <select
          aria-label="按报名状态筛选"
          value={statusFilter}
          onChange={(event) => {
            setStatusFilter(event.target.value as '' | RegistrationStatusFilter);
            setPage(1);
          }}
          className={ADMIN_INPUT_CLASS}
        >
          {STATUS_FILTER_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
        <CsvDownload title={title} kind="报名名单" disabled={searchInput.trim() !== search || !total || isError}
          load={() => adminHackathonsApi.exportRegistrationsCsv(hackathonId, {
            ...(search ? { search } : {}), ...(statusFilter ? { status: statusFilter } : {}),
          })} />
      </div>
      <div className="mb-4 flex items-center gap-3 text-xs text-neutral-600">
        <span aria-live="polite">{isLoading ? '正在获取匹配记录…' : isError ? '加载失败，请重试后再导出' : searchInput.trim() !== search ? '关键词已修改，请先搜索再导出' : `导出全部匹配记录（共 ${total} 条），含报名表答案与邀请人`}</span>
        {(searchInput || search || statusFilter) && <button type="button" className="text-brand-700 underline"
          onClick={() => { setSearchInput(''); applySearch(''); setStatusFilter(''); }}>重置筛选</button>}
      </div>

      {summaryError && <div role="alert" className="mb-4 text-xs text-danger-700">报名统计加载失败 <button type="button" onClick={() => refetchSummary()} className="underline">重试统计</button></div>}
      {summary && (
        <div className="flex flex-wrap gap-x-5 gap-y-1.5 mb-4 text-xs text-neutral-600">
          <span>有效报名 <strong className="text-neutral-900">{summary.active}</strong></span>
          <span>已取消 <strong className="text-neutral-900">{summary.cancelled}</strong></span>
        </div>
      )}

      {isLoading ? <div className="py-12 text-center text-sm text-neutral-500">加载报名中...</div> : isError ? (
        <div className="py-12 text-center"><p className="text-sm text-danger-700 mb-3">报名加载失败</p><button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} onClick={() => refetch()}>重试</button></div>
      ) : items.length ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-neutral-0">
          <div className="min-w-[820px] grid grid-cols-12 gap-3 px-4 py-3 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
            <div className="col-span-3">报名人</div><div className="col-span-2">邀请人</div><div className="col-span-2">提交时间</div><div className="col-span-2">报名状态</div><div className="col-span-3 text-right">操作</div>
          </div>
          {items.map((registration) => (
            <div key={registration.id} className="min-w-[820px] grid grid-cols-12 gap-3 px-4 py-3.5 border-b border-neutral-100 last:border-b-0 items-center text-sm hover:bg-neutral-50/70 transition-colors">
              <div className="col-span-3 min-w-0"><div className="font-semibold text-neutral-900 truncate">{registration.user?.name || '未命名用户'}</div><div className="text-xs text-neutral-500 truncate">{registration.user?.email || registration.userId}</div><RegistrationContact registration={registration} /></div>
              <div className="col-span-2 text-xs text-neutral-600 truncate">{registration.invitedBy?.name || registration.invitedBy?.id || <span className="text-neutral-500">{registration.invitedBy === null ? '直接报名' : '来源待确认'}</span>}</div>
              <div className="col-span-2 text-xs text-neutral-600 tabular-nums">{new Date(registration.registeredAt).toLocaleString('zh-CN')}</div>
              <div className="col-span-2"><RegistrationStatusBadge status={registration.status} /></div>
              <div className="col-span-3 flex items-center justify-end gap-2">
                {registration.status === 'registered' && (
                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() => updateMutation.mutate({ registrationId: registration.id, action: 'check_in' })}
                    className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40`}
                  >
                    签到
                  </button>
                )}
                {(registration.status === 'registered' || registration.status === 'checked_in') && (
                  <button
                    type="button"
                    disabled={updateMutation.isPending}
                    onClick={() => setPendingCancel(registration)}
                    className={`${ADMIN_OUTLINE_BUTTON_CLASS} text-danger-700 disabled:opacity-40`}
                  >
                    代取消
                  </button>
                )}
                <button type="button" title="查看报名详情" aria-label="查看报名详情" onClick={() => setSelected(registration)} className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"><Eye className="w-4 h-4" /></button>
              </div>
            </div>
          ))}
        </div>
      ) : <div className="py-12 text-center text-sm text-neutral-500">
          {search || statusFilter ? '没有符合筛选条件的报名' : '暂无报名 — 在「报名表」里配置题目后, 参赛者即可在站内提交报名'}
        </div>}

      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between mt-4 text-xs text-neutral-600">
          <span>第 {page} / {totalPages} 页 · 共 {total} 条</span>
          <div className="flex gap-2">
            <button type="button" aria-label="上一页" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40 disabled:cursor-not-allowed`}>上一页</button>
            <button type="button" aria-label="下一页" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40 disabled:cursor-not-allowed`}>下一页</button>
          </div>
        </div>
      )}

      {selected && <RegistrationDrawer key={selected.id} hackathonId={hackathonId} registration={selected} onClose={() => setSelected(null)} />}

      <ConfirmDialog
        open={!!pendingCancel}
        onClose={() => setPendingCancel(null)}
        onConfirm={() => {
          if (pendingCancel) {
            updateMutation.mutate({ registrationId: pendingCancel.id, action: 'cancel' });
          }
        }}
        title="确认代该报名人取消报名？"
        description="取消后该记录保留在名单里（状态变为已取消），若其邀请人已获积分会同步回收。此操作会写入审计日志。"
        confirmText="确认取消"
      />
    </AdminPanel>
  );
}

function RegistrationContact({ registration }: { registration: AdminRegistration }) {
  const fields = snapshotFields(registration.formSnapshot);
  const answers = new Map(answerEntries(registration.answers));
  const contact = fields.find(field => registrationContactKind(field) && answers.get(field.id));
  if (!contact) return null;
  const text = `${contact.label} · ${formatAnswer(answers.get(contact.id))}`;
  return <div className="mt-1 truncate text-xs text-neutral-700" title={text}>{text}</div>;
}

function RegistrationStatusBadge({ status }: { status?: string | null }) {
  const value = status || 'registered';
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
        value === 'cancelled'
          ? 'bg-neutral-100 text-neutral-500'
          : value === 'checked_in'
            ? 'bg-info-100 text-info-700'
            : 'bg-brand-50 text-brand-900'
      }`}
    >
      {REGISTRATION_STATUS_LABELS[value] ?? value}
    </span>
  );
}

function RegistrationDrawer({ hackathonId, registration, onClose }: {
  hackathonId: string;
  registration: AdminRegistration;
  onClose: () => void;
}) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const { showToast } = useToast();
  const download = async (fieldId: string) => {
    setDownloading(fieldId);
    try {
      const { downloadUrl } = await adminHackathonsApi.getRegistrationAttachmentUrl(hackathonId, registration.id, fieldId);
      window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    } catch {
      showToast('附件下载链接获取失败', 'error');
    } finally {
      setDownloading(null);
    }
  };

  const fields = snapshotFields(registration.formSnapshot);
  const answers = answerEntries(registration.answers);
  return (
    <Drawer open onClose={onClose} title="报名详情" width={620}>
      <div className="p-5 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div><h4 className="text-xl font-bold">{registration.user?.name || '未命名用户'}</h4><p className="text-sm text-neutral-600">{registration.user?.email || registration.userId}</p></div>
          <RegistrationStatusBadge status={registration.status} />
        </div>
        <section>
          <h5 className="text-xs font-semibold text-neutral-500 mb-3">提交时表单快照</h5>
          {answers.length ? <dl className="space-y-3">{answers.map(([id, value]) => {
            const field = fields.find((item) => item.id === id);
            return <div key={id} className="border-b border-neutral-100 pb-3"><dt className="text-xs font-medium text-neutral-600 mb-1">{field?.label || id}{field?.required && <span className="text-danger-700"> *</span>}</dt><dd className="text-sm text-neutral-900 whitespace-pre-wrap break-words">{field?.type === 'file' && isUploadedFile(value) ? <button type="button" disabled={downloading === id} onClick={() => download(id)} className={ADMIN_OUTLINE_BUTTON_CLASS}><Download className="w-4 h-4" />{value.name}</button> : formatAnswer(value)}</dd></div>;
          })}</dl> : <p className="text-sm text-neutral-500">无自定义答案</p>}
        </section>
      </div>
    </Drawer>
  );
}

function snapshotFields(snapshot: AdminRegistration['formSnapshot']): RegistrationField[] {
  return Array.isArray(snapshot) ? snapshot : snapshot?.fields ?? [];
}

function answerEntries(answers: AdminRegistration['answers']): Array<[string, unknown]> {
  if (Array.isArray(answers)) return answers.map((answer) => [answer.fieldId, answer.value]);
  return Object.entries(answers ?? {});
}

function isUploadedFile(value: unknown): value is RegistrationAttachment {
  return !!value && typeof value === 'object' && 'key' in value && 'name' in value;
}

function formatAnswer(value: unknown): string {
  if (value == null || value === '') return '—';
  if (Array.isArray(value)) return value.map(formatAnswer).join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
