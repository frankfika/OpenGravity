/**
 * HackathonListPage — 2 栏简明黑客松活动墙测试
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { HackathonListPage } from './HackathonListPage';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';

const HACKATHONS = [
  {
    id: 'h1',
    title: 'AI Agent 黑客松',
    description: '48 小时构建 Agent 应用',
    status: 'upcoming',
    channel: 'open',
    startDate: '2026-10-01T00:00:00Z',
    endDate: '2026-10-03T00:00:00Z',
    registerDeadline: '2026-09-20T00:00:00Z',
    location: '线上',
  },
  {
    id: 'h2',
    title: 'RAG 挑战赛',
    description: '检索增强生成实战',
    status: 'active',
    channel: 'partner',
    startDate: '2026-08-01T00:00:00Z',
    endDate: '2026-08-31T00:00:00Z',
    myRegistration: { status: 'registered' },
  },
  {
    id: 'h3',
    title: '开源模型微调挑战',
    description: '往期微调比赛',
    status: 'finished',
    startDate: '2026-05-01T00:00:00Z',
    endDate: '2026-05-03T00:00:00Z',
  },
] as never[];

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: { getAll: vi.fn() },
}));

vi.mock('../../lib/cms', () => ({
  useI18n: () => ({ t: (_k: string, fb: string) => fb }),
}));

function Detail() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>返回列表</button>;
}

function renderList() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/hackathons']}>
          <Routes>
            <Route path="/hackathons" element={<HackathonListPage />} />
            <Route path="/hackathons/:id" element={<Detail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-08-15T00:00:00Z'));
  vi.mocked(hackathonsApi.getAll).mockReset();
  vi.mocked(hackathonsApi.getAll).mockResolvedValue(HACKATHONS);
  useAuthStore.setState({ user: null });
});

afterEach(() => vi.useRealTimers());

describe('HackathonListPage', () => {
  it('默认渲染全部 tab（含正在报名与往期赛事），且进行中赛事优先', async () => {
    renderList();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('黑客松');
    expect(screen.getByRole('tablist', { name: '黑客松筛选' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '全部' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: '正在报名' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '往期赛事' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: '已取消' })).toBeNull();

    const headings = await screen.findAllByRole('heading', { level: 3 });
    expect(headings).toHaveLength(3);
    expect(headings[0]).toHaveTextContent('RAG 挑战赛');
    expect(headings[1]).toHaveTextContent('AI Agent 黑客松');
    expect(headings[2]).toHaveTextContent('开源模型微调挑战');
  });

  it('全部为已结束赛事时默认 tab 也能看到黑客松', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([
      {
        id: 'h4',
        title: '往期 AI 编程大赛',
        description: '已经结束的比赛',
        status: 'finished',
        startDate: '2026-04-01T00:00:00Z',
        endDate: '2026-04-03T00:00:00Z',
      },
      {
        id: 'h5',
        title: '已取消的测试赛',
        description: '不该被展示',
        status: 'cancelled',
        startDate: '2026-03-01T00:00:00Z',
        endDate: '2026-03-03T00:00:00Z',
      },
    ] as never[]);
    renderList();
    expect(
      await screen.findByRole('heading', { level: 3, name: '往期 AI 编程大赛' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: '已取消的测试赛' })).toBeNull();
  });

  it('卡片展示报名状态、直达链接，且隐藏组队人数和数字奖金统计', async () => {
    renderList();
    expect(await screen.findByText('AI Agent 黑客松')).toBeInTheDocument();
    expect(screen.getByText('已报名')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '已报名 · 查看详情' })).toHaveAttribute('href', '/hackathons/h2?tab=participation');
    expect(screen.getByRole('link', { name: '立即报名' })).toHaveAttribute('href', '/hackathons/h1?register=1');
    expect(screen.queryByText(/1-4/)).toBeNull();
    expect(screen.queryByText(/2-5/)).toBeNull();
    expect(screen.queryByText(/奖金 ¥/)).toBeNull();
    expect(screen.queryByText('评审中')).toBeNull();
  });

  it('卡片按渠道展示渠道标签：合作为强调样式，自由报名为次要样式', async () => {
    renderList();
    expect(await screen.findByText('AI Agent 黑客松')).toBeInTheDocument();

    const partner = screen.getByText('合作');
    expect(partner).toHaveClass('bg-brand-700');
    const open = screen.getByText('自由报名');
    expect(open).toHaveClass('bg-neutral-100');

    // 往期赛事卡片无 channel 字段时不渲染标签
    fireEvent.click(screen.getByRole('tab', { name: '往期赛事' }));
    await waitFor(() => expect(screen.getByText('开源模型微调挑战')).toBeInTheDocument());
    expect(screen.queryAllByText('合作')).toHaveLength(0);
    expect(screen.queryAllByText('自由报名')).toHaveLength(0);
  });

  it('切换到往期赛事 tab 后只显示已结束赛事且不显示评审中', async () => {
    renderList();
    await screen.findByText('AI Agent 黑客松');
    fireEvent.click(screen.getByRole('tab', { name: '往期赛事' }));

    expect(await screen.findByRole('heading', { level: 3, name: '开源模型微调挑战' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 3, name: 'RAG 挑战赛' })).toBeNull();
    expect(screen.queryByText('评审中')).toBeNull();
  });

  it('搜索输入触发带 search 参数的查询', async () => {
    renderList();
    await screen.findByText('AI Agent 黑客松');
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索黑客松...' }), { target: { value: 'RAG' } });
    await waitFor(() => expect(hackathonsApi.getAll).toHaveBeenCalledWith({ search: 'RAG' }));
  });

  it('无结果时展示空态并支持清除筛选', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([] as never);
    renderList();
    expect(await screen.findByText('没有找到符合条件的黑客松')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /清除筛选/ })).toBeInTheDocument();
  });

  it('查询失败时展示 QueryErrorState 并支持重试', async () => {
    vi.mocked(hackathonsApi.getAll).mockRejectedValueOnce(new Error('Network Error'));
    renderList();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('没有找到符合条件的黑客松')).toBeNull();
    expect(screen.getByRole('button', { name: /重试/ })).toBeInTheDocument();
  });
});


it('does not offer registration for a past deadline and routes checked-in users to their registration', async () => {
  vi.mocked(hackathonsApi.getAll).mockResolvedValue([
    { id: 'closed', title: '截止活动', status: 'upcoming', startDate: '2026-09-01', endDate: '2026-09-03', registerDeadline: '2026-08-01' },
    { id: 'checked', title: '已签到活动', status: 'active', startDate: '2026-08-01', endDate: '2026-08-31', myRegistration: { status: 'checked_in' } },
  ] as never[]);
  renderList();
  expect(await screen.findByText('报名已截止')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '立即报名' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: '已报名 · 查看详情' })).toHaveAttribute('href', '/hackathons/checked?tab=participation');
  fireEvent.click(screen.getByRole('tab', { name: '正在报名' }));
  expect(screen.queryByRole('heading', { name: '截止活动' })).not.toBeInTheDocument();
});

it('从详情返回恢复关键词和赛事页签', async () => {
  renderList();
  await screen.findByText('AI Agent 黑客松');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'AI' } });
  fireEvent.click(screen.getByRole('tab', { name: '正在报名' }));
  fireEvent.click((await screen.findAllByRole('link')).find(link => link.getAttribute('href')?.startsWith('/hackathons/h1'))!);
  fireEvent.click(await screen.findByText('返回列表'));
  expect(await screen.findByRole('searchbox')).toHaveValue('AI');
  expect(screen.getByRole('tab', { name: '正在报名' })).toHaveAttribute('aria-selected', 'true');
});
