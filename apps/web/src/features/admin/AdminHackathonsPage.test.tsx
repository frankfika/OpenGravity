import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminHackathonsPage } from './AdminHackathonsPage';

const mockGetAll = vi.fn();
const mockDelete = vi.fn();
const mockCreate = vi.fn();
const mockUpdate = vi.fn();

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getAll: (...args: unknown[]) => mockGetAll(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
    create: (...args: unknown[]) => mockCreate(...args),
    update: (...args: unknown[]) => mockUpdate(...args),
  },
}));

const BASE_HACKATHON = {
  id: 'hack-1',
  title: 'AI Agent 黑客松',
  tagline: '48 小时做一个 Agent',
  description: '原始活动介绍',
  status: 'upcoming' as const,
  channel: 'open' as const,
  eventFormat: 'online' as const,
  isFeatured: false,
  featuredOrder: 0,
  startDate: '2026-12-01T00:00:00.000Z',
  endDate: '2026-12-03T00:00:00.000Z',
  registerStartAt: null,
  registerDeadline: '2026-11-30T00:00:00.000Z',
  submissionDeadline: '2026-12-02T00:00:00.000Z',
  location: '线上',
  rules: '原始规则',
  submissionRequirements: '原始作品要求',
  submissionConfig: {
    enabled: true,
    fields: {
      demoUrl: { enabled: true, required: false },
      repoUrl: { enabled: true, required: false },
      videoUrl: { enabled: true, required: false },
      attachments: { enabled: true, required: false },
    },
  },
  prizes: '原始奖项',
  bannerUrl: '',
  portraitBannerUrl: '',
  allowInvitations: false,
  inviteRewardEnabled: false,
  inviteRewardPoints: 0,
  inviteRewardText: '',
  inviteRewardMaxCount: null,
  registrationMode: 'internal' as 'internal' | 'external',
  registrationFields: [
    { id: 'name', label: '姓名', type: 'text' as const, required: true },
  ],
  registrationUrl: '',
  registrationLabel: '',
  published: true,
};

type ServerHackathon = typeof BASE_HACKATHON & Record<string, unknown>;

const BASIC_KEYS = new Set([
  'title',
  'tagline',
  'description',
  'bannerUrl',
  'portraitBannerUrl',
  'status',
  'channel',
  'eventFormat',
  'isFeatured',
  'featuredOrder',
  'startDate',
  'endDate',
  'registerStartAt',
  'registerDeadline',
  'location',
  'rules',
  'prizes',
  'published',
]);

const REGISTRATION_KEYS = new Set([
  'registrationMode',
  'registrationFields',
  'registrationUrl',
  'registrationLabel',
]);

const SUBMISSION_KEYS = new Set([
  'submissionConfig',
  'submissionDeadline',
  'submissionRequirements',
]);

const INVITATION_KEYS = new Set([
  'allowInvitations',
  'inviteRewardEnabled',
  'inviteRewardPoints',
  'inviteRewardText',
  'inviteRewardMaxCount',
]);

function renderPage(initialEntry = '/admin/hackathons') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ToastProvider>
          <Routes>
            <Route path="/admin/hackathons/:id?" element={<AdminHackathonsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

let serverRecord: ServerHackathon;

beforeEach(() => {
  vi.clearAllMocks();
  serverRecord = structuredClone(BASE_HACKATHON);
  mockGetAll.mockImplementation(async () => [structuredClone(serverRecord)]);
  mockUpdate.mockImplementation(async (_id: string, patch: Record<string, unknown>) => {
    serverRecord = { ...serverRecord, ...patch };
    return structuredClone(serverRecord);
  });
});

describe('AdminHackathonsPage 分区保存与草稿隔离 (#55)', () => {
  it('编辑基础信息草稿后保存报名设置：PATCH 仅含报名字段，不发布基础信息草稿，且草稿保留、刷新后以服务端为准', async () => {
    const view = renderPage();

    fireEvent.click(await screen.findByRole('button', { name: BASE_HACKATHON.title }));
    expect(await screen.findByText('生效范围 · 基础信息')).toBeInTheDocument();

    // 1. 在基础信息中制造未保存草稿（改标题、改地点、取消公开展示）
    fireEvent.change(screen.getByLabelText(/^标题/), { target: { value: '草稿标题-不应被报名保存发布' } });
    fireEvent.change(screen.getByLabelText(/^地点/), { target: { value: '上海草稿地点' } });
    const publishedCheckbox = screen.getByLabelText('公开展示');
    expect(publishedCheckbox).toBeChecked();
    fireEvent.click(publishedCheckbox);
    expect(publishedCheckbox).not.toBeChecked();

    // 2. 切到报名表，应明确提示生效范围以及「基础信息」存在未保存草稿
    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    expect(screen.getByText('生效范围 · 报名表')).toBeInTheDocument();
    expect(screen.getByText(/其他栏目有未保存草稿：基础信息/)).toBeInTheDocument();

    // 3. 修改报名设置为外部链接并保存
    fireEvent.click(screen.getByRole('button', { name: /外部链接/ }));
    fireEvent.change(screen.getByLabelText(/^外链 URL/), { target: { value: 'https://example.com/signup' } });
    fireEvent.change(screen.getByLabelText(/^按钮文案/), { target: { value: '去外部报名' } });
    fireEvent.click(screen.getByRole('button', { name: '保存报名设置' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));

    // 4. 校验 PATCH 请求体：严格只包含报名字段，不包含基础/作品/邀请字段
    const [calledId, payload] = mockUpdate.mock.calls[0] as [string, Record<string, unknown>];
    expect(calledId).toBe('hack-1');
    expect(payload).toEqual({
      registrationMode: 'external',
      registrationUrl: 'https://example.com/signup',
      registrationLabel: '去外部报名',
    });
    for (const key of Object.keys(payload)) {
      expect(REGISTRATION_KEYS.has(key)).toBe(true);
      expect(BASIC_KEYS.has(key)).toBe(false);
      expect(SUBMISSION_KEYS.has(key)).toBe(false);
      expect(INVITATION_KEYS.has(key)).toBe(false);
    }

    expect(await screen.findByText(/报名设置已保存，未提交的「基础信息」草稿已保留/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '报名表' })).toHaveAttribute('aria-selected', 'true');

    // 5. 切回基础信息：未提交的基础信息草稿完整保留，且服务端记录仍保持原始基础信息
    fireEvent.click(screen.getByRole('tab', { name: '基础信息' }));
    expect(screen.getByLabelText(/^标题/)).toHaveValue('草稿标题-不应被报名保存发布');
    expect(screen.getByLabelText(/^地点/)).toHaveValue('上海草稿地点');
    expect(screen.getByLabelText('公开展示')).not.toBeChecked();
    expect(screen.getByText('本区有未保存修改')).toBeInTheDocument();
    expect(serverRecord.title).toBe('AI Agent 黑客松');
    expect(serverRecord.location).toBe('线上');
    expect(serverRecord.published).toBe(true);

    // 6. 模拟刷新页面：重新加载后基础信息仍是原服务端数据，报名设置已持久化
    view.unmount();
    renderPage('/admin/hackathons/hack-1');

    expect(await screen.findByText('编辑 · AI Agent 黑客松')).toBeInTheDocument();
    expect(screen.getByLabelText(/^标题/)).toHaveValue('AI Agent 黑客松');
    expect(screen.getByLabelText(/^地点/)).toHaveValue('线上');
    expect(screen.getByLabelText('公开展示')).toBeChecked();

    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    expect(screen.getByLabelText(/^外链 URL/)).toHaveValue('https://example.com/signup');
    expect(screen.getByLabelText(/^按钮文案/)).toHaveValue('去外部报名');
  });

  it('交叉编辑基础、报名、作品三区时，各自独立 PATCH 仅含本区，且不互相阻塞或覆盖草稿', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: BASE_HACKATHON.title }));

    // 基础信息：故意清空标题（未保存的非法草稿，不应阻塞报名/作品保存）
    fireEvent.change(screen.getByLabelText(/^标题/), { target: { value: '' } });

    // 报名表：添加一个自定义字段（暂不保存）
    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    fireEvent.click(screen.getByRole('button', { name: '添加字段' }));
    const fieldNameInputs = screen.getAllByLabelText(/^字段名称/);
    fireEvent.change(fieldNameInputs[1], { target: { value: '学校或公司' } });

    // 作品设置：修改材料必填与提交要求，并先保存作品设置
    fireEvent.click(screen.getByRole('tab', { name: '作品设置' }));
    expect(screen.getByText('生效范围 · 作品设置')).toBeInTheDocument();
    expect(screen.getByText(/其他栏目有未保存草稿：基础信息、报名表/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Demo 链接必填' }));
    fireEvent.change(screen.getByLabelText(/^作品提交要求/), { target: { value: '请附上 3 分钟演示视频' } });
    fireEvent.click(screen.getByRole('button', { name: '保存作品设置' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const submissionPayload = mockUpdate.mock.calls[0][1] as Record<string, unknown>;
    expect(Object.keys(submissionPayload).sort()).toEqual([
      'submissionConfig',
      'submissionDeadline',
      'submissionRequirements',
    ]);
    expect((submissionPayload.submissionConfig as typeof BASE_HACKATHON.submissionConfig).fields.demoUrl).toEqual({
      enabled: true,
      required: true,
    });
    expect(submissionPayload.submissionRequirements).toBe('请附上 3 分钟演示视频');

    // 验证基础信息与报名表的未保存草稿都被保留
    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    expect(screen.getAllByLabelText(/^字段名称/)).toHaveLength(2);
    expect(screen.getAllByLabelText(/^字段名称/)[1]).toHaveValue('学校或公司');

    // 再切回基础信息填好标题并保存基础信息：PATCH 仅含基础信息，不含报名与作品字段
    fireEvent.click(screen.getByRole('tab', { name: '基础信息' }));
    expect(screen.getByLabelText(/^标题/)).toHaveValue('');
    fireEvent.change(screen.getByLabelText(/^标题/), { target: { value: '正式更新后的标题' } });
    fireEvent.click(screen.getByRole('button', { name: '保存基础信息' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2));
    const basicPayload = mockUpdate.mock.calls[1][1] as Record<string, unknown>;
    expect(basicPayload.title).toBe('正式更新后的标题');
    for (const key of Object.keys(basicPayload)) {
      expect(BASIC_KEYS.has(key)).toBe(true);
      expect(REGISTRATION_KEYS.has(key)).toBe(false);
      expect(SUBMISSION_KEYS.has(key)).toBe(false);
      expect(INVITATION_KEYS.has(key)).toBe(false);
    }

    // 报名表未提交的新增字段草稿仍然保留
    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    expect(screen.getAllByLabelText(/^字段名称/)).toHaveLength(2);
    expect(screen.getAllByLabelText(/^字段名称/)[1]).toHaveValue('学校或公司');

    // 最后保存站内报名表：PATCH 仅含报名模式与字段
    fireEvent.click(screen.getByRole('button', { name: '保存报名设置' }));
    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(3));
    const registrationPayload = mockUpdate.mock.calls[2][1] as Record<string, unknown>;
    expect(Object.keys(registrationPayload).sort()).toEqual(['registrationFields', 'registrationMode']);
    expect(registrationPayload.registrationMode).toBe('internal');
    expect(registrationPayload.registrationFields).toHaveLength(2);
  });

  it('取消本区修改与取消离开编辑均不写入后端，且仅还原目标区草稿', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: BASE_HACKATHON.title }));

    // 同时改动基础信息与作品设置
    fireEvent.change(screen.getByLabelText(/^标题/), { target: { value: '临时标题草稿' } });
    fireEvent.click(screen.getByRole('tab', { name: '作品设置' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Demo 链接必填' }));

    // 切回基础信息点击「取消本区修改」：只还原基础信息，不触发 PATCH，作品设置草稿保留
    fireEvent.click(screen.getByRole('tab', { name: '基础信息' }));
    fireEvent.click(screen.getByRole('button', { name: '取消本区修改' }));

    expect(mockUpdate).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^标题/)).toHaveValue(BASE_HACKATHON.title);

    fireEvent.click(screen.getByRole('tab', { name: '作品设置' }));
    expect(screen.getByRole('checkbox', { name: 'Demo 链接必填' })).toBeChecked();

    // 点击「返回活动列表」触发未保存草稿二次确认：点「继续编辑」留在本页，点「放弃并返回」不写入并返回列表
    fireEvent.click(screen.getByRole('button', { name: '返回活动列表' }));
    const leaveDialog = await screen.findByRole('alertdialog');
    expect(leaveDialog).toHaveTextContent('放弃未保存修改并返回列表？');
    expect(leaveDialog).toHaveTextContent('作品设置');

    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.getByRole('checkbox', { name: 'Demo 链接必填' })).toBeChecked();
    expect(mockUpdate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '返回活动列表' }));
    fireEvent.click(await screen.findByRole('button', { name: '放弃并返回' }));

    expect(await screen.findByRole('table', { name: '黑客松列表' })).toBeInTheDocument();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('新建黑客松保持完整保存，一次性提交基础、报名与作品配置', async () => {
    const createdRecord: ServerHackathon = {
      ...BASE_HACKATHON,
      id: 'hack-new',
      title: '2026 冬季黑客松',
      description: '全新黑客松介绍',
      registrationMode: 'external',
      registrationUrl: 'https://example.com/new-reg',
      registrationLabel: '立即报名',
      submissionRequirements: '提交 Demo 与源码',
    };
    mockCreate.mockResolvedValue(createdRecord);

    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '新增黑客松' }));

    // 新建模式不展示编辑态分区生效范围提示
    expect(screen.queryByText(/生效范围 ·/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^标题/), { target: { value: '2026 冬季黑客松' } });
    fireEvent.change(screen.getByLabelText(/^开始时间/), { target: { value: '2026-12-10T09:00' } });
    fireEvent.change(screen.getByLabelText(/^结束时间/), { target: { value: '2026-12-12T18:00' } });
    fireEvent.change(screen.getByLabelText(/^赛事介绍/), { target: { value: '全新黑客松介绍' } });

    fireEvent.click(screen.getByRole('tab', { name: '报名表' }));
    fireEvent.click(screen.getByRole('button', { name: /外部链接/ }));
    fireEvent.change(screen.getByLabelText(/^外链 URL/), { target: { value: 'https://example.com/new-reg' } });
    fireEvent.change(screen.getByLabelText(/^按钮文案/), { target: { value: '立即报名' } });

    fireEvent.click(screen.getByRole('tab', { name: '作品设置' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Demo 链接必填' }));
    fireEvent.change(screen.getByLabelText(/^作品提交要求/), { target: { value: '提交 Demo 与源码' } });

    fireEvent.click(screen.getByRole('tab', { name: '基础信息' }));
    fireEvent.click(screen.getByRole('button', { name: '创建黑客松' }));

    await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
    expect(mockUpdate).not.toHaveBeenCalled();

    const createPayload = mockCreate.mock.calls[0][0] as Record<string, unknown>;
    expect(createPayload).toMatchObject({
      title: '2026 冬季黑客松',
      description: '全新黑客松介绍',
      registrationMode: 'external',
      registrationUrl: 'https://example.com/new-reg',
      registrationLabel: '立即报名',
      submissionRequirements: '提交 Demo 与源码',
      published: true,
    });
    expect((createPayload.submissionConfig as typeof BASE_HACKATHON.submissionConfig).fields.demoUrl).toEqual({
      enabled: true,
      required: true,
    });

    expect(await screen.findByText(/黑客松已创建/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '报名表' })).toHaveAttribute('aria-selected', 'true');
  });

  it('保存失败时透出错误并保留当前草稿；列表覆盖空数据与错误重试态', async () => {
    mockGetAll.mockRejectedValueOnce({
      response: { status: 403, data: { message: '需要管理员权限' } },
    });
    renderPage();

    expect(await screen.findByText('加载黑客松列表失败')).toBeInTheDocument();

    // 重试后返回空列表
    mockGetAll.mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('暂无黑客松')).toBeInTheDocument();

    // 重新进入编辑并模拟 PATCH 失败：保留草稿并展示后端错误
    mockGetAll.mockResolvedValue([structuredClone(serverRecord)]);
    mockUpdate.mockRejectedValueOnce({
      response: { status: 400, data: { message: '外链地址格式无效' } },
    });
    renderPage('/admin/hackathons/hack-1');

    fireEvent.click(await screen.findByRole('tab', { name: '报名表' }));
    fireEvent.click(screen.getByRole('button', { name: /外部链接/ }));
    fireEvent.change(screen.getByLabelText(/^外链 URL/), { target: { value: 'https://bad.example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '保存报名设置' }));

    expect(await screen.findByText('外链地址格式无效')).toBeInTheDocument();
    expect(screen.getByLabelText(/^外链 URL/)).toHaveValue('https://bad.example.com');
  });
});
