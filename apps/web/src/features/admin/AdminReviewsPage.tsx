/**
 * AdminReviewsPage — 全站评价管理
 *
 * 数据源:
 *   GET    /api/v1/reviews?page=&limit=&courseId=&rating=&onlyDeleted=
 *   DELETE /api/v1/reviews/:id
 *
 * 软删:content 置 [已删除], 保留 userId 用于审计追溯。
 * 列表展示评分、内容、用户、是否已软删、helpful 数、创建时间。
 */
import { useState, useMemo, useId, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Star, Trash2, Search, Loader2, Eye, EyeOff } from 'lucide-react';
import { reviewsApi, type Review } from '../../lib/reviewsApi';
import { extractErrorMessage } from '../../lib/apiError';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Drawer } from '../../components/ui/Drawer';
import { AdminPageHeader, ADMIN_CARD_CLASS } from './components/AdminForm';

const PAGE_SIZE = 20;

export function AdminReviewsPage() {
  const queryClient = useQueryClient();
  const [ratingFilter, setRatingFilter] = useState<number | ''>('');
  const [courseIdFilter, setCourseIdFilter] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [confirming, setConfirming] = useState<Review | null>(null);
  const [reading, setReading] = useState<Review | null>(null);
  // P2-3 a11y: 过滤框/下拉的可访问名
  const courseIdFilterId = useId();
  const ratingFilterId = useId();

  const queryParams = useMemo(
    () => ({
      page,
      limit: PAGE_SIZE,
      rating: ratingFilter === '' ? undefined : Number(ratingFilter),
      courseId: courseIdFilter || undefined,
      onlyDeleted: showDeleted,
    }),
    [page, ratingFilter, courseIdFilter, showDeleted],
  );

  const { data, isLoading, isError, error, isFetching, isPlaceholderData } = useQuery({
    queryKey: ['admin-reviews', queryParams],
    queryFn: () => reviewsApi.listAll(queryParams),
    placeholderData: keepPreviousData,
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => reviewsApi.adminRemove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    },
  });

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  // 翻页时保留的上一页结果不能用于校正当前页码。
  const outOfRange = !!data && !isPlaceholderData && page > totalPages;
  useEffect(() => {
    if (outOfRange) setPage(totalPages);
  }, [outOfRange, totalPages]);

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Reviews"
        title="评价管理"
        description="审核课程评价，删除操作仅管理员可执行，删除记录将保留审计信息。"
      />

      {/* Filters */}
      <div className={`${ADMIN_CARD_CLASS} p-4 mb-4 flex flex-col md:flex-row items-stretch md:items-center gap-3`}>
        <div className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 focus-within:border-brand-500 focus-within:bg-neutral-0 focus-within:ring-2 focus-within:ring-brand-500/20 transition-colors">
          <Search className="w-4 h-4 text-neutral-500 shrink-0" />
          <label htmlFor={courseIdFilterId} className="sr-only">
            按 courseId 过滤
          </label>
          <input
            id={courseIdFilterId}
            type="text"
            value={courseIdFilter}
            onChange={(e) => {
              setCourseIdFilter(e.target.value);
              setPage(1);
            }}
            placeholder="按 courseId 过滤"
            className="flex-1 py-2 bg-transparent text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none font-mono"
          />
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor={ratingFilterId} className="text-xs font-medium text-neutral-600 whitespace-nowrap">
            评分
          </label>
          <select
            id={ratingFilterId}
            value={ratingFilter}
            onChange={(e) => {
              setRatingFilter(e.target.value === '' ? '' : Number(e.target.value));
              setPage(1);
            }}
            className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-3.5 py-2 text-sm text-neutral-900 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors"
          >
            <option value="">全部</option>
            <option value="5">5 星</option>
            <option value="4">4 星</option>
            <option value="3">3 星</option>
            <option value="2">2 星</option>
            <option value="1">1 星</option>
          </select>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowDeleted((s) => !s);
            setPage(1);
          }}
          className={`rounded-full px-4 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
            showDeleted
              ? 'bg-brand-700 text-ink-fg dark:text-neutral-950 hover:bg-brand-900'
              : 'border border-neutral-200 bg-neutral-0 text-neutral-700 hover:bg-neutral-50'
          }`}
        >
          {showDeleted ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          {showDeleted ? '显示全部' : '仅显示已删'}
        </button>
      </div>

      {/* Table */}
      <div className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="col-span-2">用户 / 课程</div>
          <div className="col-span-1">评分</div>
          <div className="col-span-5">内容</div>
          <div className="col-span-1 text-center">有帮助</div>
          <div className="col-span-2">时间</div>
          <div className="col-span-1 text-right">操作</div>
        </div>

        {isLoading || outOfRange || (isPlaceholderData && !data?.items.length) ? (
          <div className="p-16 text-center text-sm text-neutral-500 flex flex-col items-center gap-2">
            <Loader2 className="w-5 h-5 animate-spin text-neutral-500" />
            加载中…
          </div>
        ) : isError ? (
          <div className="p-16 text-center text-sm text-danger-700">
            加载失败：{(error as any)?.message ?? '未知错误'}
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-16 text-center text-sm text-neutral-500">暂无评价</div>
        ) : (
          data.items.map((r) => {
            const isDeleted = r.content === '[已删除]';
            return (
              <div
                key={r.id}
                className={`grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-4 px-5 py-4 text-sm border-b border-neutral-100 last:border-b-0 hover:bg-neutral-50/70 transition-colors ${
                  isDeleted ? 'opacity-50' : ''
                }`}
              >
                <div className="col-span-12 md:col-span-2 min-w-0">
                  <div className="text-xs font-semibold text-neutral-900 truncate">{r.user.name}</div>
                  <div className="text-[11px] font-mono text-neutral-500 truncate mt-0.5">
                    {r.userId.slice(0, 8)}… · {r.courseId.slice(0, 6)}…
                  </div>
                </div>
                <div className="col-span-12 md:col-span-1 flex items-center gap-0.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={`w-3.5 h-3.5 ${
                        i < r.rating
                          ? 'text-cert-500 fill-cert-500'
                          : 'text-neutral-300'
                      }`}
                    />
                  ))}
                </div>
                <div className="col-span-12 md:col-span-5 min-w-0 text-xs text-neutral-700 leading-relaxed">
                  {isDeleted ? (
                    <span className="italic text-neutral-500">[已删除]</span>
                  ) : (
                    <>
                      <span className="line-clamp-3 whitespace-pre-wrap break-words">{r.content}</span>
                      <button
                        type="button"
                        aria-label={`查看全文（${r.user.name}）`}
                        aria-haspopup="dialog"
                        onClick={() => setReading(r)}
                        className="mt-1 py-1 font-semibold text-brand-700 hover:underline"
                      >
                        查看全文
                      </button>
                    </>
                  )}
                </div>
                <div className="col-span-12 md:col-span-1 text-center text-xs font-mono text-neutral-600">
                  {r.helpful}
                </div>
                <div className="col-span-12 md:col-span-2 text-xs font-mono text-neutral-500">
                  {new Date(r.createdAt).toLocaleString('zh-CN')}
                </div>
                <div className="col-span-12 md:col-span-1 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirming(r)}
                    disabled={isDeleted || removeMutation.isPending || isFetching}
                    className="rounded-full p-2 text-neutral-500 hover:bg-danger-100 hover:text-danger-700 transition-colors disabled:opacity-30"
                    title={isDeleted ? '已删除' : '软删'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {data && data.total > 0 && !outOfRange && (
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

      <Drawer open={!!reading} title="评价全文" onClose={() => setReading(null)}>
        {reading && (
          <article tabIndex={0} className="space-y-4 break-words p-6 text-sm">
            <p className="font-semibold">{reading.user.name} · {reading.rating} 星</p>
            <p className="whitespace-pre-wrap leading-relaxed">{reading.content}</p>
          </article>
        )}
      </Drawer>

      <ConfirmDialog
        open={!!confirming}
        onClose={() => {
          setConfirming(null);
          removeMutation.reset();
        }}
        onConfirm={async () => {
          if (!confirming) return;
          await removeMutation.mutateAsync(confirming.id);
        }}
        title="确认软删这条评价？"
        description={
          confirming ? (
            <span className="block space-y-2.5">
              <span className="block">
                用户 <span className="font-semibold text-neutral-900">{confirming.user.name}</span>{' '}
                的评价将被置为「[已删除]」并隐藏，userId 保留用于审计追溯。
              </span>
              <span className="rounded-xl border border-neutral-200/80 bg-neutral-50 p-3 text-xs italic text-neutral-600 line-clamp-3 break-words">
                {confirming.content}
              </span>
              {removeMutation.isError && (
                <span role="alert" className="block break-words text-danger-700">
                  软删失败，{extractErrorMessage(removeMutation.error, '请稍后重试')}
                </span>
              )}
            </span>
          ) : undefined
        }
        variant="danger"
        confirmText={removeMutation.isError ? '重试软删' : '确认软删'}
      />
    </div>
  );
}
