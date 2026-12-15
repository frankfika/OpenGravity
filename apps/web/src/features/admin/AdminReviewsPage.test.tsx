import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { reviewsApi, type Review } from '../../lib/reviewsApi';
import { AdminReviewsPage } from './AdminReviewsPage';

vi.mock('../../lib/reviewsApi', () => ({
  reviewsApi: { listAll: vi.fn(), adminRemove: vi.fn() },
}));

function setup(count: number, content?: string) {
  let records: Review[] = Array.from({ length: count }, (_, i) => ({
    id: String(i + 1), courseId: 'course', userId: 'user', rating: 4, helpful: 0,
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    content: content ?? '评价内容' + (i + 1),
    user: { id: 'user', name: '用户' + (i + 1), avatarUrl: null },
  }));
  vi.mocked(reviewsApi.listAll).mockImplementation(async ({ page = 1, limit = 20 } = {}) => ({
    items: records.slice((page - 1) * limit, page * limit), total: records.length, page, limit,
  }));
  vi.mocked(reviewsApi.adminRemove).mockImplementation(async id => {
    records = records.filter(row => row.id !== id);
    return { ok: true, id };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AdminReviewsPage /></QueryClientProvider>);
}

afterEach(() => { vi.resetAllMocks(); });

it('软删末页唯一评价后按原筛选回到最后一个有效页', async () => {
  setup(21);
  fireEvent.change(screen.getByLabelText('按 courseId 过滤'), { target: { value: 'course' } });
  fireEvent.change(screen.getByLabelText('评分'), { target: { value: '4' } });
  fireEvent.click(await screen.findByText('下一页'));
  await screen.findByText('评价内容21');
  fireEvent.click(screen.getByTitle('软删'));
  fireEvent.click(screen.getByText('确认软删'));
  expect(await screen.findByText('评价内容1')).toBeVisible();
  await waitFor(() => expect(screen.getByText('下一页')).toBeDisabled());
  expect(screen.getByText('上一页')).toBeDisabled();
  expect(screen.getByText('20').parentElement).toHaveTextContent(/共 20 条 · 第 1 \/ 1 页/);
  expect(reviewsApi.listAll).toHaveBeenLastCalledWith({
    courseId: 'course', rating: 4, onlyDeleted: false, page: 1, limit: 20,
  });
});

it('取消不发请求，503 在弹窗内提示并允许重试，防止连点，最后一条删除后显示空态', async () => {
  setup(1);
  let fail!: (error: unknown) => void;
  vi.mocked(reviewsApi.adminRemove).mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  const trigger = await screen.findByTitle('软删');
  fireEvent.click(trigger);
  fireEvent.click(screen.getByText('取消'));
  expect(reviewsApi.adminRemove).not.toHaveBeenCalled();
  fireEvent.click(trigger);
  const dialog = within(screen.getByRole('alertdialog'));
  const confirm = dialog.getByText('确认软删');
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(reviewsApi.adminRemove).toHaveBeenCalledTimes(1));
  fail({ response: { status: 503, data: { message: '服务暂不可用' } } });
  expect(await dialog.findByRole('alert')).toHaveTextContent('服务暂不可用');
  expect(dialog.getByText('评价内容1')).toBeVisible();
  expect(reviewsApi.listAll).toHaveBeenCalledTimes(1);
  fireEvent.click(dialog.getByText('重试软删'));
  expect(await screen.findByText('暂无评价')).toBeVisible();
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByText('下一页')).toBeNull();
  expect(vi.mocked(reviewsApi.adminRemove).mock.calls).toEqual([['1'], ['1']]);
});

it('失败后关闭并选择另一条评价，清除上次错误', async () => {
  setup(2);
  vi.mocked(reviewsApi.adminRemove).mockRejectedValueOnce(new Error('Network Error'));
  const triggers = await screen.findAllByTitle('软删');
  fireEvent.click(triggers[0]);
  fireEvent.click(screen.getByText('确认软删'));
  expect(await screen.findByRole('alert')).toHaveTextContent('软删失败');
  fireEvent.click(screen.getByText('取消'));
  fireEvent.click(triggers[1]);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('alertdialog')).toHaveTextContent('评价内容2');
  expect(screen.getByText('确认软删')).toBeEnabled();
});

it('独立阅读 1000 字多行全文，Escape 关闭并还原焦点，不触发软删', async () => {
  const content = '文'.repeat(997) + '\n末尾';
  setup(1, content);
  const trigger = await screen.findByRole('button', { name: /查看全文/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '评价全文' });
  expect(within(dialog).getByText(/末尾/).textContent).toBe(content);
  expect(screen.queryByRole('alertdialog')).toBeNull();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(trigger).toHaveFocus();
  expect(reviewsApi.adminRemove).not.toHaveBeenCalled();
});
