/**
 * AdminInstructorsPage — #61/#66/#67 列表分页、搜索、末页删除回退、两种空态与草稿/发布预览测试
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminInstructorsPage } from './AdminInstructorsPage';

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

vi.mock('../../lib/api', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    patch: (...args: unknown[]) => mockPatch(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

interface MockInstructor {
  id: string;
  slug: string;
  name: string;
  nameEn: string | null;
  title: string | null;
  headline: string | null;
  avatarUrl: string | null;
  company: string | null;
  yearsOfExperience: number | null;
  publishedAt: string | null;
  expertiseLinks: Array<{ expertise: { id: string; key: string; label: string } }>;
  _count: { courseLinks: number };
}

function makeInstructors(count: number, overrides: Partial<MockInstructor> = {}): MockInstructor[] {
  return Array.from({ length: count }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `inst-${n}`,
      slug: `instructor-${n}`,
      name: `讲师${n}`,
      nameEn: null,
      title: `云原生专家${n}`,
      headline: `云原生架构实践${n}`,
      avatarUrl: null,
      company: '示例科技',
      yearsOfExperience: 5,
      publishedAt: '2026-01-01T00:00:00.000Z',
      expertiseLinks: [],
      _count: { courseLinks: 1 },
      ...overrides,
    };
  });
}

function setupDataset(initialInstructors: MockInstructor[]) {
  let records = [...initialInstructors];

  mockGet.mockImplementation(async (url: string, config?: { params?: Record<string, unknown> }) => {
    if (url === '/api/v1/instructors/expertises') {
      return { data: [] };
    }

    if (url === '/api/v1/admin/instructors') {
      const params = config?.params ?? {};
      const search = String(params.search ?? '').trim().toLowerCase();
      const page = Number(params.page ?? 1);
      const limit = Number(params.limit ?? 100);

      const filtered = records.filter((inst) => {
        if (!search) return true;
        return (
          inst.name.toLowerCase().includes(search) ||
          (inst.title ?? '').toLowerCase().includes(search) ||
          (inst.headline ?? '').toLowerCase().includes(search)
        );
      });

      const start = (page - 1) * limit;
      return {
        data: {
          items: filtered.slice(start, start + limit),
          total: filtered.length,
          page,
          limit,
          totalPages: Math.ceil(filtered.length / limit),
        },
      };
    }

    return Promise.reject(new Error(`unexpected GET ${url}`));
  });

  mockDelete.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/v1/admin/instructors/')) {
      const id = url.slice('/api/v1/admin/instructors/'.length);
      records = records.filter((inst) => inst.id !== id);
      return { data: { id } };
    }
    return { data: {} };
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AdminInstructorsPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('AdminInstructorsPage 列表分页、搜索、空态与预览', () => {
  it('0 条：显示首次空列表与总数 0，不显示清空搜索和分页控件', async () => {
    setupDataset([]);
    renderPage();

    expect(await screen.findByText('还没有讲师，点击右上角「新建讲师」开始。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /讲师列表 \(0\)/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '清空搜索' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: '讲师列表分页' })).toBeNull();
    expect(mockGet).toHaveBeenCalledWith('/api/v1/admin/instructors', {
      params: { search: undefined, page: 1, limit: 100 },
    });
  });

  it('100 条：恰好满一页时显示总数 100 且上下页均禁用', async () => {
    setupDataset(makeInstructors(100));
    renderPage();

    expect(await screen.findByText('讲师1')).toBeInTheDocument();
    expect(screen.getByText('讲师100')).toBeInTheDocument();
    expect(screen.getByText('讲师列表 (100)')).toBeInTheDocument();

    const nav = screen.getByLabelText('讲师列表分页');
    expect(nav).toHaveTextContent('共 100 条 · 第 1 / 1 页');
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeDisabled();
  });

  it('101 条：翻页保留搜索筛选，变更搜索自动回到第一页', async () => {
    setupDataset(makeInstructors(101));
    renderPage();

    await screen.findByText('讲师1');

    const searchInput = screen.getByLabelText('搜索讲师');
    fireEvent.change(searchInput, { target: { value: '云原生' } });

    const nav = await screen.findByLabelText('讲师列表分页');
    await waitFor(() => {
      expect(nav).toHaveTextContent('共 101 条 · 第 1 / 2 页');
    });
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeEnabled();

    // 翻到第 2 页并保留 search 参数
    fireEvent.click(within(nav).getByRole('button', { name: '下一页' }));
    expect(await screen.findByText('讲师101')).toBeInTheDocument();
    expect(nav).toHaveTextContent('共 101 条 · 第 2 / 2 页');
    expect(within(nav).getByRole('button', { name: '上一页' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: '下一页' })).toBeDisabled();

    expect(mockGet).toHaveBeenCalledWith('/api/v1/admin/instructors', {
      params: { search: '云原生', page: 2, limit: 100 },
    });

    // 在第 2 页修改搜索词，自动回到第 1 页
    fireEvent.change(searchInput, { target: { value: '讲师101' } });
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith('/api/v1/admin/instructors', {
        params: { search: '讲师101', page: 1, limit: 100 },
      });
    });
    await waitFor(() => {
      expect(nav).toHaveTextContent('共 1 条 · 第 1 / 1 页');
    });
  });

  it('软删末页唯一讲师后按原搜索条件自动回到最后有效页', async () => {
    setupDataset(makeInstructors(101));
    renderPage();

    await screen.findByText('讲师1');
    fireEvent.change(screen.getByLabelText('搜索讲师'), { target: { value: '云原生' } });

    const nav = await screen.findByLabelText('讲师列表分页');
    fireEvent.click(within(nav).getByRole('button', { name: '下一页' }));
    expect(await screen.findByText('讲师101')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('删除'));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: '软删' }));

    expect(await screen.findByText('讲师1')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText('讲师列表分页')).toHaveTextContent('共 100 条 · 第 1 / 1 页');
    });
    const updatedNav = screen.getByLabelText('讲师列表分页');
    expect(within(updatedNav).getByRole('button', { name: '上一页' })).toBeDisabled();
    expect(within(updatedNav).getByRole('button', { name: '下一页' })).toBeDisabled();
    expect(mockGet).toHaveBeenLastCalledWith('/api/v1/admin/instructors', {
      params: { search: '云原生', page: 1, limit: 100 },
    });
  });

  it('搜索无结果提供清空搜索，与首次空列表区分', async () => {
    setupDataset(makeInstructors(2));
    renderPage();

    expect(await screen.findByText('讲师1')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('搜索讲师');
    fireEvent.change(searchInput, { target: { value: '无匹配关键词' } });

    expect(await screen.findByText('未找到与「无匹配关键词」匹配的讲师')).toBeInTheDocument();
    expect(screen.queryByText('还没有讲师，点击右上角「新建讲师」开始。')).toBeNull();
    expect(screen.queryByRole('navigation', { name: '讲师列表分页' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }));
    expect(searchInput).toHaveValue('');
    expect(await screen.findByText('讲师1')).toBeInTheDocument();
    expect(screen.getByText('讲师2')).toBeInTheDocument();
  });

  it('草稿讲师不渲染预览链接并说明发布后才可预览，已发布讲师正常提供前台预览链接', async () => {
    const [publishedInst] = makeInstructors(1, {
      id: 'inst-pub',
      slug: 'published-guru',
      name: '已发布讲师',
      publishedAt: '2026-01-01T00:00:00.000Z',
    });
    const [draftInst] = makeInstructors(1, {
      id: 'inst-draft',
      slug: 'draft-guru',
      name: '草稿讲师',
      publishedAt: null,
    });
    setupDataset([publishedInst, draftInst]);
    renderPage();

    const pubRow = (await screen.findByText('已发布讲师')).closest('tr')!;
    const previewLink = within(pubRow).getByRole('link', { name: '前台预览 已发布讲师' });
    expect(previewLink).toHaveAttribute('href', '/instructors/published-guru');
    expect(previewLink).toHaveAttribute('target', '_blank');
    expect(within(pubRow).queryByText('发布后才可预览')).toBeNull();

    const draftRow = screen.getByText('草稿讲师').closest('tr')!;
    expect(within(draftRow).queryByRole('link')).toBeNull();
    expect(within(draftRow).queryByTitle('前台预览')).toBeNull();
    expect(within(draftRow).getByText('发布后才可预览')).toBeInTheDocument();
  });
});
