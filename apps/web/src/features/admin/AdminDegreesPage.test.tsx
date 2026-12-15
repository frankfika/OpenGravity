/**
 * AdminDegreesPage — 列表加载失败时的错误态 (P1-1)
 *
 * 之前 API 失败时页面渲染「暂无学习路径，点击新增路径…」——
 * 管理员会以为一个路径都没建, 从而重复创建。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminDegreesPage } from './AdminDegreesPage';

const mockApiGet = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('../../lib/aiApi', () => ({
  aiApi: { generate: vi.fn() },
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminDegreesPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockApiGet.mockImplementation((url: string) => {
    if (url.includes('/degrees')) return Promise.reject({ response: { status: 500, data: {} } });
    return Promise.resolve({ data: [] });
  });
});

describe('AdminDegreesPage 错误态', () => {
  it('API 失败 → 展示错误态 + 重试按钮, 不再显示「暂无学习路径」', async () => {
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('加载学习路径失败');
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
    expect(screen.queryByText(/暂无学习路径/)).toBeNull();
  });

  it('点重试 → 重新拉列表', async () => {
    renderPage();
    await screen.findByRole('alert');

    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) {
        return Promise.resolve({ data: [{ id: 'd1', title: 'AI 工程路径', costType: 'free', price: 0, status: 'published', courses: [] }] });
      }
      return Promise.resolve({ data: [] });
    });

    fireEvent.click(screen.getByRole('button', { name: '重试' }));

    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(await screen.findByText('AI 工程路径')).toBeInTheDocument();
  });

  it('真的没有路径 → 展示空态(不是错误态)', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
    renderPage();

    expect(await screen.findByText(/暂无学习路径/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('P2-3: 「绑定课程」标题与课程搜索框真正关联(label for ↔ input id)', async () => {
    mockApiGet.mockImplementation((url: string) => {
      if (url.includes('/degrees')) return Promise.resolve({ data: [] });
      return Promise.resolve({ data: [] });
    });
    renderPage();

    // 表单默认收起, 先点「新增路径」展开
    fireEvent.click(await screen.findByRole('button', { name: /新增路径/ }));

    const search = await screen.findByLabelText(/绑定课程/);
    expect(search.tagName).toBe('INPUT');
    expect(search).toHaveAttribute('placeholder', '搜索课程标题或讲师...');
  });
});

it('课程请求失败时重试保留路径草稿与绑定，区分搜索无命中', async () => {
  const degree = { id: 'd', title: '入门路径', courses: [{ id: 'c', orderIndex: 0 }], costType: 'free' };
  mockApiGet.mockImplementation(async (url: string) => {
    if (url.includes('/degrees')) return { data: [degree] };
    throw new Error('503');
  });
  renderPage();
  await screen.findByText('入门路径');
  fireEvent.click(screen.getByTitle('编辑'));
  expect(await screen.findByRole('alert')).toHaveTextContent('加载已发布课程失败');
  expect(screen.queryByText('无匹配课程')).toBeNull();
  const title = screen.getByLabelText(/学位标题/);
  fireEvent.change(title, { target: { value: '新路径' } });
  mockApiGet.mockResolvedValueOnce({ data: [{ id: 'c', title: '入门课', instructor: '王老师' }] });
  fireEvent.click(screen.getByText('重试'));
  await waitFor(() => expect(screen.getAllByText('入门课').length).toBeGreaterThan(0));
  expect(title).toHaveValue('新路径');
  fireEvent.change(screen.getByLabelText(/绑定课程/), { target: { value: '无结果' } });
  expect(screen.getByText('无匹配课程')).toBeVisible();
  expect(screen.getByText(/1 门已选/)).toBeVisible();
});

it('没有已发布课程时独立显示空态', async () => {
  mockApiGet.mockResolvedValue({ data: [] });
  renderPage();
  fireEvent.click(screen.getByRole('button', { name: /新增路径/ }));
  expect(await screen.findByText('暂无已发布课程')).toBeVisible();
});
