/**
 * AdminUsersPage — #61/#67 列表分页、筛选、末页停用回退与两种空态测试
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminUsersPage } from './AdminUsersPage';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();
const mockApiDelete = vi.fn();

vi.mock('../../lib/api', () => {
  const client = {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
    delete: (...args: unknown[]) => mockApiDelete(...args),
  };
  return {
    default: client,
    api: client,
  };
});

vi.mock('../../lib/cms', () => ({
  useI18n: () => ({
    locale: 'zh-CN',
    isError: false,
    error: null,
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
  useEnum: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    getLabel: (v: string) => v,
    getColor: () => undefined,
    getIcon: () => undefined,
  }),
}));

interface MockUser {
  id: string;
  email: string;
  name: string;
  role: 'student' | 'instructor' | 'admin';
  isHackathonParticipant: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  deletedAt: string | null;
}

function makeUsers(count: number, overrides: Partial<MockUser> = {}): MockUser[] {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `user-${n}`,
      email: `user-${n}@example.test`,
      name: `用户${n}`,
      role: 'student',
      isHackathonParticipant: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      lastLoginAt: '2026-06-01T00:00:00.000Z',
      deletedAt: null,
      ...overrides,
    };
  });
}

function makeUserDetail(user: MockUser) {
  return {
    ...user,
    points: 0,
    level: 1,
    passwordResetRequired: false,
    enrollments: [],
    orders: [],
    certificates: [],
    pointTransactions: [],
    _count: {
      enrollments: 0,
      orders: 0,
      certificates: 0,
      progressRecords: 0,
      submissions: 0,
    },
  };
}

function setupDataset(initialUsers: MockUser[]) {
  let records = [...initialUsers];

  mockApiGet.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === '/api/v1/users') {
      const params = config?.params ?? {};
      const search = String(params.search ?? '').trim().toLowerCase();
      const status = String(params.status ?? 'active');
      const hackathon = params.hackathonParticipant;
      const page = Number(params.page ?? 1);
      const limit = Number(params.limit ?? 100);

      const filtered = records.filter((u) => {
        if (status === 'active' && u.deletedAt) return false;
        if (status === 'disabled' && !u.deletedAt) return false;
        if (hackathon === 'true' && !u.isHackathonParticipant) return false;
        if (hackathon === 'false' && u.isHackathonParticipant) return false;
        if (
          search &&
          !u.name.toLowerCase().includes(search) &&
          !u.email.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const start = (page - 1) * limit;
      return {
        data: {
          data: filtered.slice(start, start + limit),
          total: filtered.length,
          page,
          limit,
        },
      };
    }

    if (url.startsWith('/api/v1/users/')) {
      const id = url.slice('/api/v1/users/'.length);
      const found = records.find((u) => u.id === id);
      if (found) return { data: makeUserDetail(found) };
    }

    if (url === '/api/v1/audit-logs') {
      return { data: { data: [], total: 0, page: 1, limit: 10 } };
    }

    return { data: [] };
  });

  mockApiDelete.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/v1/users/')) {
      const id = url.slice('/api/v1/users/'.length);
      records = records.map((u) =>
        u.id === id ? { ...u, deletedAt: '2026-06-10T00:00:00.000Z' } : u,
      );
      return { data: { ok: true } };
    }
    return { data: {} };
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AdminUsersPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AdminUsersPage 列表分页、筛选与空态', () => {
  it('0 条：显示首次空列表与总数 0，不展示清空搜索和分页控件', async () => {
    setupDataset([]);
    renderPage();

    expect(await screen.findByText('暂无用户')).toBeInTheDocument();
    expect(screen.getByText('共 0 位用户')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /清空/ })).toBeNull();
    expect(screen.queryByRole('navigation', { name: '用户列表分页' })).toBeNull();
    expect(mockApiGet).toHaveBeenCalledWith('/api/v1/users', {
      params: { search: '', status: 'active', page: 1, limit: 100 },
    });
  });

  it('100 条：恰好满一页时显示总数 100 且上下页均禁用', async () => {
    setupDataset(makeUsers(100));
    renderPage();

    expect(await screen.findByText('用户1')).toBeInTheDocument();
    expect(screen.getByText('用户100')).toBeInTheDocument();
    expect(screen.getByText('共 100 位用户')).toBeInTheDocument();

    const nav = screen.getByLabelText('用户列表分页');
    expect(nav).toHaveTextContent('共 100 条 · 第 1 / 1 页');
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeDisabled();
  });

  it('101 条：翻页保留所有筛选条件，变更任意筛选自动回到第一页', async () => {
    setupDataset(
      makeUsers(101, {
        isHackathonParticipant: true,
        deletedAt: '2026-06-01T00:00:00.000Z',
      }),
    );
    renderPage();

    await screen.findByText('暂无用户');

    // 应用全部 3 个筛选条件
    fireEvent.change(screen.getByLabelText('账号状态'), { target: { value: 'disabled' } });
    fireEvent.change(screen.getByLabelText('黑客松用户筛选'), { target: { value: 'participant' } });
    fireEvent.change(screen.getByLabelText('搜索用户'), { target: { value: 'user-' } });

    expect(await screen.findByText('用户1')).toBeInTheDocument();
    const nav = screen.getByLabelText('用户列表分页');
    expect(nav).toHaveTextContent('共 101 条 · 第 1 / 2 页');
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeEnabled();

    // 翻到第 2 页，保留所有筛选
    fireEvent.click(within(nav).getByRole('button', { name: '下一页' }));
    const user101 = await screen.findByText('用户101');
    expect(user101).toBeInTheDocument();
    expect(user101.closest('.grid')).toHaveTextContent('101');
    expect(nav).toHaveTextContent('共 101 条 · 第 2 / 2 页');
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeDisabled();

    expect(mockApiGet).toHaveBeenLastCalledWith('/api/v1/users', {
      params: {
        search: 'user-',
        status: 'disabled',
        hackathonParticipant: 'true',
        page: 2,
        limit: 100,
      },
    });

    // 在第 2 页变更筛选，自动回到第 1 页
    fireEvent.change(screen.getByLabelText('搜索用户'), { target: { value: 'user-101' } });
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenLastCalledWith('/api/v1/users', {
        params: {
          search: 'user-101',
          status: 'disabled',
          hackathonParticipant: 'true',
          page: 1,
          limit: 100,
        },
      });
    });
    await waitFor(() => {
      expect(nav).toHaveTextContent('共 1 条 · 第 1 / 1 页');
    });

    // 恢复搜索回到第 2 页，再变更状态下拉也回到第 1 页
    fireEvent.change(screen.getByLabelText('搜索用户'), { target: { value: 'user-' } });
    await waitFor(() => expect(nav).toHaveTextContent('共 101 条 · 第 1 / 2 页'));
    fireEvent.click(within(nav).getByRole('button', { name: '下一页' }));
    await waitFor(() => expect(nav).toHaveTextContent('共 101 条 · 第 2 / 2 页'));

    fireEvent.change(screen.getByLabelText('账号状态'), { target: { value: 'all' } });
    await waitFor(() => {
      expect(mockApiGet).toHaveBeenLastCalledWith('/api/v1/users', {
        params: {
          search: 'user-',
          status: 'all',
          hackathonParticipant: 'true',
          page: 1,
          limit: 100,
        },
      });
    });
    await waitFor(() => expect(nav).toHaveTextContent('共 101 条 · 第 1 / 2 页'));
  });

  it('停用末页唯一用户后按原筛选自动回到最后有效页', async () => {
    setupDataset(makeUsers(101, { isHackathonParticipant: true }));
    renderPage();

    await screen.findByText('用户1');
    fireEvent.change(screen.getByLabelText('黑客松用户筛选'), { target: { value: 'participant' } });
    fireEvent.change(screen.getByLabelText('搜索用户'), { target: { value: 'user-' } });

    const nav = await screen.findByLabelText('用户列表分页');
    fireEvent.click(within(nav).getByRole('button', { name: '下一页' }));
    expect(await screen.findByText('用户101')).toBeInTheDocument();

    // 打开用户 101 详情并确认停用
    fireEvent.click(screen.getByRole('button', { name: /详情/ }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: '停用账号' }));
    const alertDialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(alertDialog).getByRole('button', { name: '确认停用' }));

    // 自动回退到第 1 页并保留原筛选
    expect(await screen.findByText('用户1')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText('用户列表分页')).toHaveTextContent('共 100 条 · 第 1 / 1 页');
    });
    const updatedNav = screen.getByLabelText('用户列表分页');
    expect(within(updatedNav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(updatedNav).getByRole('button', { name: '下一页' })).toBeDisabled();
    expect(mockApiGet).toHaveBeenCalledWith('/api/v1/users', {
      params: {
        search: 'user-',
        status: 'active',
        hackathonParticipant: 'true',
        page: 1,
        limit: 100,
      },
    });
  });

  it('搜索无结果和筛选无结果均提供清空，并区分首次空列表', async () => {
    setupDataset(makeUsers(2));
    renderPage();

    expect(await screen.findByText('用户1')).toBeInTheDocument();

    // 搜索无结果
    const searchInput = screen.getByLabelText('搜索用户');
    fireEvent.change(searchInput, { target: { value: '不存在' } });
    expect(await screen.findByText('未找到与「不存在」匹配的用户')).toBeInTheDocument();
    expect(screen.queryByText('暂无用户')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('用户1')).toBeInTheDocument();

    // 仅状态筛选无结果
    fireEvent.change(screen.getByLabelText('账号状态'), { target: { value: 'disabled' } });
    expect(await screen.findByText('当前筛选条件下暂无用户')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '清空筛选' }));
    expect(screen.getByLabelText('账号状态')).toHaveValue('active');
    expect(await screen.findByText('用户1')).toBeInTheDocument();
  });
});
