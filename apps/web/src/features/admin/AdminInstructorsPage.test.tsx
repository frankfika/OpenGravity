/**
 * AdminInstructorsPage — #53 编辑提交语义回归
 *
 * 之前 submitForm 把空串/空数组统一转 undefined, 导致:
 *   清空公司、取消最后一项专长后 PATCH 丢字段, 提示「已更新」但旧资料仍在。
 *
 * 修复后 PATCH 语义:
 *   - 未改动字段省略 (后端保持原值)
 *   - 主动清空的字符串字段送 null (后端 @IsOptional 放行, Prisma 置空)
 *   - 专长有变化时整组提交, 取消全部送 expertiseIds: []
 *   - 保存失败保留表单输入
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

const instructorDetail = {
  id: 'inst-1',
  slug: 'zhang-san',
  name: '张三',
  nameEn: 'San Zhang',
  title: '测试专家',
  titleEn: null,
  headline: null,
  headlineEn: null,
  bio: null,
  bioEn: null,
  avatarUrl: null,
  company: '示例公司',
  yearsOfExperience: 5,
  linkedinUrl: null,
  githubUrl: null,
  twitterUrl: null,
  websiteUrl: null,
  publishedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2025-12-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  orderIndex: 0,
  expertiseLinks: [{ expertise: { id: 'exp-1', key: 'qa', label: '软件测试' } }],
  courseLinks: [],
  _count: { courseLinks: 0 },
};

const listResponse = {
  items: [instructorDetail],
  total: 1,
  page: 1,
  limit: 100,
  totalPages: 1,
};

const expertises = [
  { id: 'exp-1', key: 'qa', label: '软件测试', labelEn: null, isActive: true, orderIndex: 0 },
  { id: 'exp-2', key: 'devops', label: 'DevOps', labelEn: null, isActive: true, orderIndex: 1 },
];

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

/** 渲染列表 → 点「编辑」→ 等表单回填完成 */
async function openEditForm() {
  renderPage();
  fireEvent.click(await screen.findByTitle('编辑'));
  await screen.findByDisplayValue('示例公司');
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGet.mockImplementation((url: string) => {
    if (url === '/api/v1/admin/instructors/inst-1') {
      return Promise.resolve({ data: instructorDetail });
    }
    if (url === '/api/v1/admin/instructors') return Promise.resolve({ data: listResponse });
    if (url === '/api/v1/instructors/expertises') return Promise.resolve({ data: expertises });
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
});

describe('AdminInstructorsPage #53 清空与更新', () => {
  it('清空公司并取消最后一项专长 → PATCH 送 company: null 与 expertiseIds: []', async () => {
    mockPatch.mockResolvedValue({ data: instructorDetail });
    await openEditForm();

    fireEvent.change(screen.getByLabelText('公司'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: '软件测试' }));
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    const [url, payload] = mockPatch.mock.calls[0];
    expect(url).toBe('/api/v1/admin/instructors/inst-1');
    expect(payload.company).toBeNull();
    expect(payload.expertiseIds).toEqual([]);
  });

  it('只改头衔 → PATCH 仅携带改动字段, 未改动资料不提交', async () => {
    mockPatch.mockResolvedValue({ data: instructorDetail });
    await openEditForm();

    fireEvent.change(screen.getByLabelText('头衔 (中文)'), {
      target: { value: '资深测试专家' },
    });
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    const payload = mockPatch.mock.calls[0][1];
    expect(payload).toMatchObject({ name: '张三', title: '资深测试专家', published: true });
    // 未改动的可选项保持省略, 后端保留原值
    expect(payload).not.toHaveProperty('company');
    expect(payload).not.toHaveProperty('nameEn');
    expect(payload).not.toHaveProperty('yearsOfExperience');
    expect(payload).not.toHaveProperty('expertiseIds');
    expect(payload).not.toHaveProperty('slug');
  });

  it('增选专长 → 提交完整 id 列表 (整组覆盖)', async () => {
    mockPatch.mockResolvedValue({ data: instructorDetail });
    await openEditForm();

    fireEvent.click(screen.getByRole('button', { name: 'DevOps' }));
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1].expertiseIds).toEqual(['exp-1', 'exp-2']);
  });

  it('清空从业年限 → PATCH 送 yearsOfExperience: null', async () => {
    mockPatch.mockResolvedValue({ data: instructorDetail });
    await openEditForm();

    fireEvent.change(screen.getByLabelText('从业年限'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    await waitFor(() => expect(mockPatch).toHaveBeenCalledTimes(1));
    expect(mockPatch.mock.calls[0][1].yearsOfExperience).toBeNull();
  });

  it('保存失败 → 提示错误且表单保留已填内容', async () => {
    mockPatch.mockRejectedValue({ response: { data: { message: '服务器开小差' } } });
    await openEditForm();

    fireEvent.change(screen.getByLabelText('公司'), { target: { value: '新公司' } });
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    expect(await screen.findByText(/更新失败/)).toBeInTheDocument();
    // 表单未关闭, 输入保留, 可修正后重试
    expect(screen.getByLabelText('公司')).toHaveValue('新公司');
    expect(screen.getByRole('button', { name: /保存修改/ })).toBeInTheDocument();
  });

  it('姓名清空 → 阻止提交并提示必填, 不发起 PATCH', async () => {
    await openEditForm();

    fireEvent.change(screen.getByLabelText(/姓名/), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /保存修改/ }));

    expect(await screen.findByText('请填写讲师姓名')).toBeInTheDocument();
    expect(mockPatch).not.toHaveBeenCalled();
  });

  it('新建: 空可选项仍省略 (不误送 null), 专长为空不提交 expertiseIds', async () => {
    mockPost.mockResolvedValue({ data: instructorDetail });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /新建讲师/ }));
    fireEvent.change(await screen.findByLabelText(/姓名/), { target: { value: '李四' } });
    fireEvent.click(screen.getByRole('button', { name: '创建讲师' }));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    const payload = mockPost.mock.calls[0][1];
    expect(payload).toMatchObject({ name: '李四', published: false });
    expect(payload.company).toBeUndefined();
    expect(payload.expertiseIds).toBeUndefined();
  });
});
