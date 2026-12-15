import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ToastProvider } from '../../../components/auth/Toast';
import {
  hackathonAudienceApi,
  type AudienceItem,
  type AudienceSummary,
  type HackathonAudienceResponse,
} from '../../../lib/hackathonAudienceApi';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import { AudiencePanel } from './AudiencePanel';
import { formatAudienceRate } from './AudienceSummaryCards';
import { AdminHackathonsPage } from '../AdminHackathonsPage';
import { AdminHackathonPeoplePage } from '../AdminHackathonPeoplePage';

vi.mock('../../../lib/hackathonAudienceApi', () => ({
  hackathonAudienceApi: {
    getAudience: vi.fn(),
    updateFollowUp: vi.fn(),
  },
}));

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getAll: vi.fn(),
    getById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    getRegistrations: vi.fn(),
    getRegistrationSummary: vi.fn(),
    listInvitations: vi.fn(),
    getInvitationStatistics: vi.fn(),
    getAllSubmissions: vi.fn(),
  },
}));

const EVENTS = [
  { id: 'h1', title: '2026 春季黑客松', startDate: '2026-03-01T00:00:00.000Z' },
  { id: 'h1-same', title: '2026 同日开赛活动', startDate: '2026-03-01T00:00:00.000Z' },
  { id: 'h2', title: '2026 夏季黑客松', startDate: '2026-06-01T00:00:00.000Z' },
  { id: 'h3', title: '2026 秋季黑客松', startDate: '2026-09-01T00:00:00.000Z' },
];

const BASE_SUMMARY: AudienceSummary = {
  total: 12,
  active: 10,
  cancelled: 2,
  returning: 4,
  checkedIn: 7,
  submitted: 5,
  winners: 2,
  rejoined: 1,
  invited: 3,
  converted: 4,
  prospects: 5,
  contacted: 2,
  interested: 1,
  declined: 1,
};

const BASE_ITEMS: AudienceItem[] = [
  {
    userId: 'u1',
    name: '林小满',
    email: 'lin@example.com',
    eventCount: 2,
    registeredAt: '2026-02-20T10:00:00.000Z',
    eventTitle: '2026 春季黑客松',
    active: true,
    checkedIn: true,
    submitted: true,
    winner: true,
    rejoined: false,
    invited: true,
    returning: true,
    converted: false,
    followUp: 'pending',
    canFollowUp: true,
  },
  {
    userId: 'u2',
    name: '周远',
    email: 'zhou@example.com',
    eventCount: 1,
    registeredAt: '2026-02-21T12:00:00.000Z',
    eventTitle: '2026 春季黑客松',
    active: true,
    checkedIn: false,
    submitted: false,
    winner: false,
    rejoined: true,
    invited: false,
    returning: false,
    converted: false,
    followUp: 'contacted',
    canFollowUp: false, // 例如在目标活动已取消报名
  },
  {
    userId: 'u3',
    name: '陈星',
    email: 'chen@example.com',
    eventCount: 3,
    registeredAt: '2026-02-22T09:30:00.000Z',
    eventTitle: '2026 春季黑客松',
    active: true,
    checkedIn: true,
    submitted: true,
    winner: false,
    rejoined: false,
    invited: false,
    returning: true,
    converted: true,
    followUp: 'interested',
    canFollowUp: false, // 已回流目标活动
  },
];

function makeResponse(overrides: Partial<HackathonAudienceResponse> = {}): HackathonAudienceResponse {
  return {
    events: EVENTS,
    summary: BASE_SUMMARY,
    items: BASE_ITEMS,
    total: BASE_ITEMS.length,
    page: 1,
    limit: 20,
    ...overrides,
  };
}

function createTestClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderPanel(props: { initialSourceId?: string; initialSourceTitle?: string } = {}) {
  const client = createTestClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ToastProvider>
          <AudiencePanel {...props} />
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hackathonAudienceApi.getAudience).mockResolvedValue(makeResponse());
  vi.mocked(hackathonAudienceApi.updateFollowUp).mockResolvedValue({ status: 'contacted' });
  vi.mocked(hackathonsApi.getAll).mockResolvedValue([
    {
      id: 'h1',
      title: '2026 春季黑客松',
      description: '活动介绍',
      status: 'upcoming',
      channel: 'open',
      startDate: '2026-03-01T00:00:00.000Z',
      endDate: '2026-03-03T00:00:00.000Z',
      published: true,
    },
  ] as never);
  vi.mocked(hackathonsApi.getById).mockResolvedValue({
    id: 'h1',
    title: '2026 春季黑客松',
    description: '活动介绍',
    startDate: '2026-03-01T00:00:00.000Z',
    endDate: '2026-03-03T00:00:00.000Z',
    registrationFields: [],
  } as never);
  vi.mocked(hackathonsApi.getRegistrations).mockResolvedValue({ items: [] } as never);
  vi.mocked(hackathonsApi.getRegistrationSummary).mockResolvedValue({
    total: 0,
    active: 0,
    cancelled: 0,
  } as never);
  vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.getInvitationStatistics).mockResolvedValue([]);
  vi.mocked(hackathonsApi.getAllSubmissions).mockResolvedValue([]);
});

describe('formatAudienceRate', () => {
  it('0 分母返回破折号，非 0 返回一位小数百分比', () => {
    expect(formatAudienceRate(0, 0)).toBe('—');
    expect(formatAudienceRate(5, 0)).toBe('—');
    expect(formatAudienceRate(7, 10)).toBe('70.0%');
    expect(formatAudienceRate(1, 3)).toBe('33.3%');
  });
});

describe('AudiencePanel — 跨届报名库与回流跟进', () => {
  it('默认加载跨届总库，展示核心转化率，且未选来源时禁用目标活动与目标专属分群', async () => {
    renderPanel();

    expect(screen.getByRole('status')).toHaveTextContent('正在加载报名库数据…');
    expect(await screen.findByText('林小满')).toBeInTheDocument();

    expect(hackathonAudienceApi.getAudience).toHaveBeenCalledWith({
      sourceId: undefined,
      targetId: undefined,
      search: undefined,
      segment: 'all',
      channel: 'all',
      followUp: 'all',
      page: 1,
      limit: 20,
    });

    expect(screen.getByLabelText('来源活动')).toHaveValue('');
    expect(screen.getByLabelText('目标活动')).toBeDisabled();
    expect(screen.getByLabelText('跟进状态')).toBeDisabled();
    expect(screen.getByRole('button', { name: /待邀约/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /已回流/ })).toBeDisabled();

    // 签到率 7/10 = 70.0%，提交率 5/10 = 50.0%
    expect(screen.getByText('70.0%')).toBeInTheDocument();
    expect(screen.getByText('50.0%')).toBeInTheDocument();
  });

  it('有效人数为 0 时，签到率、提交率与回流率均显示破折号', async () => {
    vi.mocked(hackathonAudienceApi.getAudience).mockResolvedValue(
      makeResponse({
        summary: {
          ...BASE_SUMMARY,
          total: 2,
          active: 0,
          cancelled: 2,
          checkedIn: 0,
          submitted: 0,
          returning: 0,
          converted: 0,
          prospects: 0,
        },
        items: [],
        total: 0,
      }),
    );

    renderPanel({ initialSourceId: 'h1' });
    await screen.findByText('当前范围内暂无报名记录');

    fireEvent.change(screen.getByLabelText('目标活动'), { target: { value: 'h2' } });
    await waitFor(() =>
      expect(screen.getByLabelText('目标活动回流分析')).toBeInTheDocument(),
    );

    const kpiSection = screen.getByLabelText('报名库汇总指标');
    expect(within(kpiSection).getAllByText('—').length).toBeGreaterThanOrEqual(2);
    const targetSection = screen.getByLabelText('目标活动回流分析');
    expect(within(targetSection).getByText('—')).toBeInTheDocument();
  });

  it('选择来源后目标活动仅列出开赛更晚场次；选定目标后显示回流率并支持一键看分群、搜索与分页', async () => {
    vi.mocked(hackathonAudienceApi.getAudience).mockImplementation(async (params) =>
      makeResponse({
        total: 42,
        page: params?.page ?? 1,
        limit: 20,
      }),
    );

    renderPanel();
    await screen.findByText('林小满');

    // 选择 2026 春季黑客松（03-01）作为来源
    fireEvent.change(screen.getByLabelText('来源活动'), { target: { value: 'h1' } });
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceId: 'h1', targetId: undefined, page: 1 }),
      ),
    );

    // 目标下拉仅含 06-01 与 09-01，不含自身与同日开赛（03-01）
    const targetSelect = screen.getByLabelText('目标活动');
    expect(targetSelect).not.toBeDisabled();
    const targetOptions = Array.from(targetSelect.querySelectorAll('option')).map((o) => o.value);
    expect(targetOptions).toEqual(['', 'h2', 'h3']);

    // 选择目标活动 h2
    fireEvent.change(targetSelect, { target: { value: 'h2' } });
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceId: 'h1', targetId: 'h2', page: 1 }),
      ),
    );

    // 显示回流率 = 4 / 10 = 40.0%
    const targetPanel = await screen.findByLabelText('目标活动回流分析');
    expect(within(targetPanel).getByText('40.0%')).toBeInTheDocument();

    // 一键分群：待邀约 / 未交作品 / 已回流
    fireEvent.click(screen.getByRole('button', { name: /待邀约/ }));
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ sourceId: 'h1', targetId: 'h2', segment: 'prospects', page: 1 }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: '未交作品' }));
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ segment: 'unsubmitted', page: 1 }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: /已回流/ }));
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ segment: 'converted', page: 1 }),
      ),
    );

    // 渠道筛选 + 搜索 + 翻页
    fireEvent.change(screen.getByLabelText('报名渠道'), { target: { value: 'invited' } });
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ channel: 'invited', page: 1 }),
      ),
    );

    fireEvent.change(screen.getByLabelText('搜索姓名或邮箱'), { target: { value: '林小满' } });
    fireEvent.submit(screen.getByLabelText('搜索姓名或邮箱').closest('form')!);
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: '林小满', page: 1 }),
      ),
    );

    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2 }),
      ),
    );

    // 切换来源到更晚的 h3（09-01）：原目标 h2 不再有效，自动清空并重置 target 专属分群
    fireEvent.change(screen.getByLabelText('来源活动'), { target: { value: 'h3' } });
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({
          sourceId: 'h3',
          targetId: undefined,
          segment: 'all',
          followUp: 'all',
          page: 1,
        }),
      ),
    );
    expect(screen.getByLabelText('目标活动')).toBeDisabled();
  });

  it('选目标后按 canFollowUp 控制人工跟进下拉：可跟进行可更新，目标已取消/已回流行禁用，失败时可见提示', async () => {
    renderPanel({ initialSourceId: 'h1' });
    await screen.findByText('林小满');

    fireEvent.change(screen.getByLabelText('目标活动'), { target: { value: 'h2' } });

    const editableSelect = await screen.findByLabelText('跟进状态 · 林小满');
    const cancelledInTargetSelect = screen.getByLabelText('跟进状态 · 周远');
    const convertedSelect = screen.getByLabelText('跟进状态 · 陈星');

    expect(editableSelect).not.toBeDisabled();
    expect(cancelledInTargetSelect).toBeDisabled();
    expect(convertedSelect).toBeDisabled();

    // 下拉中文选项完整
    const labels = Array.from(editableSelect.querySelectorAll('option')).map((o) => o.textContent);
    expect(labels).toEqual(['待跟进', '已联系', '有意向', '不再联系']);

    // 成功更新
    vi.mocked(hackathonAudienceApi.updateFollowUp).mockResolvedValueOnce({ status: 'interested' });
    fireEvent.change(editableSelect, { target: { value: 'interested' } });
    await waitFor(() =>
      expect(hackathonAudienceApi.updateFollowUp).toHaveBeenCalledWith({
        sourceId: 'h1',
        targetId: 'h2',
        userId: 'u1',
        status: 'interested',
      }),
    );
    expect(await screen.findByText(/已更新「林小满」跟进状态为「有意向」/)).toBeInTheDocument();

    // 失败时可见 inline alert 且保持服务端原值
    vi.mocked(hackathonAudienceApi.updateFollowUp).mockRejectedValueOnce({
      response: { status: 400, data: { message: '目标活动已有报名或取消记录，不可更新跟进' } },
    });
    fireEvent.change(editableSelect, { target: { value: 'declined' } });

    const alerts = await screen.findAllByRole('alert');
    expect(alerts.some((el) => el.textContent?.includes('目标活动已有报名或取消记录，不可更新跟进'))).toBe(true);
    expect(editableSelect).toHaveValue('pending');
  });

  it('覆盖 403 无权限、错误重试与筛选空态重置', async () => {
    vi.mocked(hackathonAudienceApi.getAudience).mockRejectedValueOnce({
      response: { status: 403, data: { message: 'Forbidden' } },
    });

    renderPanel();
    expect(await screen.findByText('没有权限')).toBeInTheDocument();

    vi.mocked(hackathonAudienceApi.getAudience).mockResolvedValueOnce(
      makeResponse({ items: [], total: 0 }),
    );
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('当前范围内暂无报名记录')).toBeInTheDocument();

    // 触发筛选后空态出现重置按钮
    vi.mocked(hackathonAudienceApi.getAudience).mockResolvedValue(
      makeResponse({ items: [], total: 0 }),
    );
    fireEvent.change(screen.getByLabelText('搜索姓名或邮箱'), { target: { value: '不存在' } });
    fireEvent.submit(screen.getByLabelText('搜索姓名或邮箱').closest('form')!);
    expect(await screen.findByText('当前筛选条件下暂无符合条件的参赛者')).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: '重置筛选' })[0]);
    await waitFor(() =>
      expect(hackathonAudienceApi.getAudience).toHaveBeenLastCalledWith(
        expect.objectContaining({ search: undefined, segment: 'all', channel: 'all' }),
      ),
    );
  });
});

describe('后台入口集成 — /admin/hackathons?view=audience 与 /admin/hackathons/:id/people?tab=audience', () => {
  it('/admin/hackathons 提供「报名库」入口并支持 ?view=audience 子视图', async () => {
    const client = createTestClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/admin/hackathons']}>
          <ToastProvider>
            <Routes>
              <Route path="/admin/hackathons/:id?" element={<AdminHackathonsPage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const entryLink = await screen.findByRole('link', { name: '报名库' });
    expect(entryLink).toHaveAttribute('href', '/admin/hackathons?view=audience');

    fireEvent.click(entryLink);
    expect(await screen.findByLabelText('来源活动')).toBeInTheDocument();
    expect(screen.getByLabelText('目标活动')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '黑客松列表' })).not.toBeInTheDocument();
  });

  it('/admin/hackathons/:id/people?tab=audience 直接选中「报名库」页签并以当前活动为来源', async () => {
    const client = createTestClient();
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/admin/hackathons/h1/people?tab=audience']}>
          <ToastProvider>
            <Routes>
              <Route path="/admin/hackathons/:id/people" element={<AdminHackathonPeoplePage />} />
            </Routes>
          </ToastProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const tab = await screen.findByRole('tab', { name: /报名库/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByLabelText('来源活动')).toHaveValue('h1');
    expect(hackathonAudienceApi.getAudience).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: 'h1' }),
    );
  });
});
