import { MarkdownContent } from '../../../components/MarkdownContent';
import { MarkdownEditor } from '../../../components/MarkdownEditor';
import { markdownSummary } from '../../../lib/markdownSummary';
/**
 * SubmissionsPanel — 黑客松「作品 / 评审」面板 (P1-3 / P1-4)
 *
 * 评审链路此前只有后端接口, 前端没有入口:
 *   - 作品列表: GET  /api/v1/hackathons/:id/submissions/all  (管理员)
 *   - 提交评审: POST /api/v1/hackathons/:id/submissions/:submissionId/judge
 *
 * 评分 0-100; 评审结果为 winner 时后端自动签发「黑客松证书」, 所以提交前二次确认。
 */
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { CsvDownload } from './CsvDownload';
import { useQuery } from '@tanstack/react-query';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { useApiMutation } from '../../../hooks/useApiMutation';
import { useToast } from '../../../components/auth/Toast';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import {
  AdminField,
  AdminPanel,
  AdminSelect,
  ADMIN_INPUT_CLASS,
  ADMIN_ACTION_BUTTON_CLASS,
  ADMIN_OUTLINE_BUTTON_CLASS,
} from '../components/AdminForm';
import type { Submission, SubmissionStatus } from '@secondplanet/shared-types';

/** 后端 listSubmissions 会带上 user / scoredBy, shared-types 的 Submission 只声明了 scoredBy */
type AdminSubmission = Submission & {
  user?: { id: string; name: string; email?: string; avatarUrl?: string | null } | null;
};

const STATUS_OPTIONS: Array<{ value: SubmissionStatus; label: string }> = [
  { value: 'under_review', label: '评审中' },
  { value: 'shortlisted', label: '入围' },
  { value: 'winner', label: '获奖(自动发证书)' },
  { value: 'rejected', label: '未通过' },
];

const STATUS_LABELS: Record<string, string> = {
  draft: '草稿 · 未提交',
  submitted: '已提交',
  under_review: '评审中',
  shortlisted: '入围',
  winner: '获奖',
  rejected: '未通过',
};

interface ReviewDraft {
  score: string;
  feedback: string;
  status: SubmissionStatus;
}

function safeMaterialsUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

const PAGE_SIZE = 20;

export function SubmissionsPanel({ hackathonId, title }: { hackathonId: string; title?: string }) {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<SubmissionStatus | ''>('');
  const [page, setPage] = useState(1);
  const filters = { ...(search && { search }), ...(status && { status }) };
  const { showToast } = useToast();
  const [importing,setImporting]=useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ReviewDraft>({ score: '', feedback: '', status: 'under_review' });
  const [pendingSubmit, setPendingSubmit] = useState<{ submission: AdminSubmission; draft: ReviewDraft } | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-hackathon-submissions', hackathonId, filters, page],
    queryFn: () => hackathonsApi.listSubmissions(hackathonId, { ...filters, page, limit: PAGE_SIZE }),
  });
  const submissions = (data?.items ?? []) as AdminSubmission[];
  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);

  const judgeMutation = useApiMutation({
    mutationFn: ({ submissionId, payload }: { submissionId: string; payload: { score: number; feedback?: string; status?: SubmissionStatus } }) =>
      hackathonsApi.judgeSubmission(hackathonId, submissionId, payload),
    successMessage: '评审已提交',
    invalidateKeys: [['admin-hackathon-submissions', hackathonId]],
    onSuccess: () => {
      setEditingId(null);
      setDraft({ score: '', feedback: '', status: 'under_review' });
    },
  });

  async function downloadAttachment(submissionId: string, index: number) {
    setDownloading(`${submissionId}-${index}`);
    try {
      const { downloadUrl } = await hackathonsApi.getSubmissionAttachmentUrl(hackathonId, submissionId, index);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      showToast('附件下载失败，请重试', 'error');
    } finally {
      setDownloading(null);
    }
  }

  const beginReview = (submission: AdminSubmission) => {
    if (editingId === submission.id) return;
    if (editingId && !window.confirm('切换作品会丢弃当前未提交的评审，确定切换？')) return;
    const initialStatus = STATUS_OPTIONS.some((opt) => opt.value === submission.status)
      ? submission.status
      : 'under_review';
    setEditingId(submission.id);
    setDraft({
      score: submission.score == null ? '' : String(submission.score),
      feedback: submission.feedback ?? '',
      status: initialStatus,
    });
  };

  return (
    <AdminPanel title={`参赛作品 (共 ${total} 条)`}>
      <div className="grid gap-3 mb-3 xl:grid-cols-[minmax(0,1fr)_14rem_auto]">
        <form className="flex min-w-0 gap-2" onSubmit={event => {
          event.preventDefault();
          setSearch(input.trim());
          setPage(1);
        }}>
          <input aria-label="搜索参赛作品" maxLength={200} className={ADMIN_INPUT_CLASS}
            placeholder="作品名称、作者或邮箱" value={input} onChange={e => setInput(e.target.value)} />
          <button type="submit" className={ADMIN_OUTLINE_BUTTON_CLASS}><Search className="w-4 h-4" /> 搜索</button>
        </form>
        <select aria-label="按作品状态筛选" className={ADMIN_INPUT_CLASS} value={status}
          onChange={e => { setStatus(e.target.value as SubmissionStatus | ''); setPage(1); }}>
          <option value="">全部状态</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{value === 'draft' ? '草稿' : label}</option>)}
        </select>
        <CsvDownload title={title} kind="参赛作品" load={() => hackathonsApi.exportSubmissionsCsv(hackathonId, filters)}
          disabled={!total || isError || input.trim() !== search} />
      </div>
      <div className="mb-4 flex items-center gap-3 text-xs text-neutral-600">
        <span aria-live="polite">{isLoading ? '正在获取匹配记录…' : isError ? '加载失败，请重试后再导出' : input.trim() !== search ? '关键词已修改，请先搜索再导出' : `导出全部匹配记录（共 ${total} 条），含作者、评审结果和材料链接，不含提取码`}</span>
        {(input || search || status) && <button type="button" className="text-brand-700 underline"
          onClick={() => { setInput(''); setSearch(''); setStatus(''); setPage(1); }}>重置筛选</button>}
      </div>
      {isLoading ? (
        <div className="py-12 text-center text-sm text-neutral-500">加载作品中...</div>
      ) : isError ? (
        <div className="py-12 text-center">
          <p className="text-sm text-danger-700 mb-3">作品加载失败</p>
          <button type="button" className={ADMIN_OUTLINE_BUTTON_CLASS} onClick={() => refetch()}>重试</button>
        </div>
      ) : (submissions?.length ?? 0) > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-neutral-0">
          <div className="min-w-[720px] grid grid-cols-12 gap-3 px-4 py-3 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
            <div className="col-span-4">作品</div>
            <div className="col-span-2">状态</div>
            <div className="col-span-1">评分</div>
            <div className="col-span-3">评语 / 评审人</div>
            <div className="col-span-2 text-right">操作</div>
          </div>
          {submissions?.map((submission) => (
            <div key={submission.id} className="min-w-[720px] grid grid-cols-12 gap-3 px-4 py-3.5 border-b border-neutral-100 last:border-b-0 items-start text-sm hover:bg-neutral-50/70 transition-colors">
              <div className="col-span-4 min-w-0">
                <div className="font-semibold text-neutral-900 break-words">{submission.title}</div>
                <div className="text-xs text-neutral-500 truncate">
                  {submission.user?.name ?? '个人作品'}{submission.user?.email && ` · ${submission.user.email}`}
                </div>
              </div>
              <div className="col-span-2">
                <span className="inline-flex items-center rounded-full bg-neutral-100 text-neutral-700 px-2.5 py-0.5 text-[11px] font-semibold">
                  {STATUS_LABELS[submission.status] ?? submission.status}
                </span>
              </div>
              <div className="col-span-1 font-mono text-xs text-neutral-700 tabular-nums">
                {submission.score ?? '—'}
              </div>
              <div className="col-span-3 min-w-0">
                <div className="text-xs text-neutral-600 truncate">{markdownSummary(submission.feedback || '') || '—'}</div>
                {submission.scoredBy?.name && (
                  <div className="text-[11px] text-neutral-500 truncate">
                    评审人: {submission.scoredBy.name}
                  </div>
                )}
              </div>
              <div className="col-span-2 flex flex-wrap justify-end gap-1">
                <button type="button" aria-expanded={expandedId === submission.id} onClick={() => setExpandedId(expandedId === submission.id ? null : submission.id)} className="rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-900 hover:bg-brand-50">
                  {expandedId === submission.id ? '收起详情' : '查看作品'}
                </button>
                {submission.status !== 'draft' && <button
                  type="button"
                  onClick={() => beginReview(submission)}
                  className="rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-900 hover:bg-brand-50 transition-colors"
                >
                  {submission.scoredAt ? '重新评审' : '评审'}
                </button>}
              </div>
              {expandedId === submission.id && (
                <section className="col-span-12 space-y-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4" aria-label={`作品详情 · ${submission.title}`}>
                  <dl className="grid gap-3 text-xs sm:grid-cols-2">
                    <div><dt className="text-neutral-500">提交人</dt><dd className="mt-1 break-words">{submission.user?.name || submission.userId || '未知'}</dd></div>
                    <div><dt className="text-neutral-500">提交时间</dt><dd className="mt-1">{submission.submittedAt ? new Date(submission.submittedAt).toLocaleString('zh-CN') : '尚未提交'}</dd></div>
                  </dl>
                  <div><h4 className="text-xs font-semibold text-neutral-700">作品介绍</h4><MarkdownContent>{submission.description || '未填写介绍'}</MarkdownContent></div>
                  <dl className="space-y-3 text-sm">
                    {[
                      { label: '演示地址', url: submission.demoUrl },
                      { label: '代码仓库', url: submission.repoUrl },
                      { label: '演示视频', url: submission.videoUrl },
                    ].filter((item) => item.url).map(({ label, url }) => (
                      <div key={label}><dt className="text-xs font-semibold text-neutral-700">{label}</dt><dd className="mt-1 break-all">
                        {/^(https?:)\/\//i.test(url!) ? <a href={url!} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">{url}</a> : <span>{url}</span>}
                      </dd></div>
                    ))}
                  </dl>
                  {submission.materialsUrl && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-neutral-700">网盘材料</h4>
                      {safeMaterialsUrl(submission.materialsUrl) ? (
                        <a href={safeMaterialsUrl(submission.materialsUrl)!} target="_blank" rel="noopener noreferrer" className="text-sm text-brand-700 underline">打开网盘下载</a>
                      ) : <p className="break-all text-sm text-neutral-600">链接格式无效：{submission.materialsUrl}</p>}
                      {submission.materialsAccessCode && <p className="text-sm text-neutral-700">提取码 <code className="select-all rounded bg-neutral-0 px-2 py-1 font-mono">{submission.materialsAccessCode}</code></p>}
                    </div>
                  )}
                  {!!submission.attachments?.length && (
                    <div className="space-y-2"><h4 className="text-xs font-semibold text-neutral-700">历史附件</h4>
                      {submission.attachments.map((attachment, index) => (
                        <button key={attachment.key} type="button" disabled={downloading === `${submission.id}-${index}`} onClick={() => downloadAttachment(submission.id, index)} className="block max-w-full text-left text-sm text-brand-700 underline break-all disabled:opacity-50">
                          {downloading === `${submission.id}-${index}` ? '正在获取下载链接…' : attachment.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {submission.feedback && <div><h4 className="text-xs font-semibold text-neutral-700">完整评语</h4><MarkdownContent>{submission.feedback}</MarkdownContent></div>}
                </section>
              )}
              {editingId === submission.id && (
                <div className="col-span-12 space-y-3 pt-2">
                  <div className="grid md:grid-cols-2 gap-3">
                    <AdminField
                      label="评分 (0-100)"
                      type="number"
                      min={0}
                      max={100}
                      required
                      value={draft.score}
                      onChange={(score) => setDraft((prev) => ({ ...prev, score }))}
                    />
                    <AdminSelect
                      label="评审结果"
                      value={draft.status}
                      onChange={(status) => setDraft((prev) => ({ ...prev, status: status as SubmissionStatus }))}
                      options={STATUS_OPTIONS}
                    />
                  </div>
                  <MarkdownEditor
                    onBusyChange={setImporting}
                    label="评语"
                    value={draft.feedback}
                    onChange={(feedback) => setDraft((prev) => ({ ...prev, feedback }))}
                    disabled={judgeMutation.isPending}
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingSubmit({ submission, draft })}
                      disabled={
                        importing ||
                        judgeMutation.isPending ||
                        !draft.score.trim() ||
                        !Number.isFinite(Number(draft.score)) ||
                        Number(draft.score) < 0 ||
                        Number(draft.score) > 100
                      }
                      className={ADMIN_ACTION_BUTTON_CLASS}
                    >
                      提交评审
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className={ADMIN_OUTLINE_BUTTON_CLASS}>
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="py-12 text-center text-sm text-neutral-500">{search || status ? '没有符合筛选条件的作品' : '暂无作品'}</div>
      )}

      {pages > 1 && <div className="flex items-center justify-between mt-4 text-xs text-neutral-600">
        <span>第 {page} / {pages} 页 · 共 {total} 条</span>
        <div className="flex gap-2">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}
            className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40`}>上一页</button>
          <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)}
            className={`${ADMIN_OUTLINE_BUTTON_CLASS} disabled:opacity-40`}>下一页</button>
        </div>
      </div>}

      <ConfirmDialog
        open={!!pendingSubmit}
        onClose={() => setPendingSubmit(null)}
        onConfirm={async () => {
          const target = pendingSubmit;
          setPendingSubmit(null);
          if (!target) return;
          const score = Number(target.draft.score);
          if (!Number.isFinite(score) || score < 0 || score > 100) return;
          await judgeMutation.mutateAsync({
            submissionId: target.submission.id,
            payload: {
              score,
              feedback: target.draft.feedback.trim() || undefined,
              status: target.draft.status,
            },
          });
        }}
        title="确认提交该作品的评审？"
        description={
          pendingSubmit
            ? `「${pendingSubmit.submission.title}」将记为 ${pendingSubmit.draft.score} 分 / ${STATUS_LABELS[pendingSubmit.draft.status] ?? pendingSubmit.draft.status}。${
                pendingSubmit.draft.status === 'winner' ? '获奖会立即签发黑客松证书。' : ''
              }`
            : ''
        }
        variant={pendingSubmit?.draft.status === 'winner' ? 'warning' : 'info'}
        confirmText="确认提交"
      />
    </AdminPanel>
  );
}
