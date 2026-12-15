/**
 * AdminHackathonsPage — 黑客松删除入口 (P1-2)
 *
 * 之前后台只有「编辑」「取消活动」, 全文件 0 处 DELETE 调用 ——
 * 管理员没法清理「建错了还没人报名」的活动。
 *
 * 后端守卫语义保持不变(不要改后端): 只要存在报名记录(含已取消)/ 队伍 / 作品,
 * DELETE 一律 400, 前端把后端返回的中文原因原样透出。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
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

const HACKATHON = {
  id: 'hack-1',
  title: 'AI Agent 黑客松',
  tagline: '48 小时做一个 Agent',
  description: '活动介绍',
  status: 'upcoming',
  startDate: '2026-12-01T00:00:00.000Z',
  endDate: '2026-12-03T00:00:00.000Z',
  registerDeadline: '2026-11-30T00:00:00.000Z',
  submissionDeadline: '2026-12-02T00:00:00.000Z',
  minTeamSize: 1,
  maxTeamSize: 5,
  location: '线上',
  rules: '',
  submissionRequirements: '',
  prizes: '',
  bannerUrl: '',
  portraitBannerUrl: '',
  allowInvitations: false,
  inviteRewardEnabled: false,
  inviteRewardPoints: 0,
  inviteRewardText: '',
  inviteRewardMaxCount: null,
  registrationMode: 'internal',
  registrationFields: [],
  registrationUrl: '',
  registrationLabel: '',
};

function BackButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>浏览器后退</button>;
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/hackathons']}>
        <ToastProvider>
          <BackButton />
          <Routes>
            <Route path="/admin/hackathons/:id?" element={<AdminHackathonsPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetAll.mockResolvedValue([HACKATHON]);
});

describe('AdminHackathonsPage 删除入口', () => {
  it('列表行上有「删除活动」按钮', async () => {
    renderPage();
    const button = await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' });
    expect(button).toBeInTheDocument();
  });

  it('点删除 → 弹 ConfirmDialog → 确认后调用 hackathonsApi.delete', async () => {
    mockDelete.mockResolvedValue({ message: 'Hackathon deleted' });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('确认删除该黑客松?');
    expect(dialog).toHaveTextContent('AI Agent 黑客松');

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith('hack-1'));
  });

  it('取消 → 不调用 delete', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '取消' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('后端 400(存在报名记录) → 原样透出中文原因, 弹层关闭', async () => {
    mockDelete.mockRejectedValue({
      response: {
        status: 400,
        data: { message: '已有1 条报名记录(含已取消)的黑客松不能删除; 如需下架请改为取消活动(cancelled)' },
      },
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));

    expect(await screen.findByText(/已有1 条报名记录/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('后端 400 但没带 message → 走中文兜底文案, 不出现英文 axios 串', async () => {
    mockDelete.mockRejectedValue({
      response: { status: 400, data: {} },
      message: 'Request failed with status code 400',
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: '删除活动 AI Agent 黑客松' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));

    expect(await screen.findByText('删除黑客松失败，请稍后重试')).toBeInTheDocument();
    expect(screen.queryByText(/Request failed with status code/)).toBeNull();
  });
});


it('returns to the activity list when navigating back from the editor', async () => {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: HACKATHON.title }));
  expect(await screen.findByText('编辑 · AI Agent 黑客松')).toBeInTheDocument();
  expect(screen.queryByRole('table', { name: '黑客松列表' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '浏览器后退' }));
  expect(await screen.findByRole('table', { name: '黑客松列表' })).toBeInTheDocument();
  expect(screen.queryByText('编辑 · AI Agent 黑客松')).not.toBeInTheDocument();
});

it('keeps the registration form tab selected after saving its settings', async () => {
  mockUpdate.mockResolvedValue(HACKATHON);
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: HACKATHON.title }));
  fireEvent.click(await screen.findByRole('tab', { name: '报名表' }));
  fireEvent.click(screen.getByRole('button', { name: '保存报名设置' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
  await screen.findByText('报名设置已保存');
  expect(screen.getByRole('tab', { name: '报名表' })).toHaveAttribute('aria-selected', 'true');
});

it('saves configurable submission materials without overwriting separate invitation settings', async () => {
  mockUpdate.mockResolvedValue(HACKATHON);
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: HACKATHON.title }));
  fireEvent.click(await screen.findByRole('tab', { name: '作品设置' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'Demo 链接必填' }));
  fireEvent.click(screen.getByRole('button', { name: '保存作品设置' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
  const payload = mockUpdate.mock.calls[0][1];
  expect(payload.submissionConfig.fields.demoUrl).toEqual({ enabled: true, required: true });
  expect(payload).not.toHaveProperty('eventFormat');
  expect(payload).not.toHaveProperty('location');
  expect(payload).not.toHaveProperty('title');
  expect(payload).not.toHaveProperty('registrationMode');
  expect(payload.allowInvitations).toBeUndefined();
  expect(payload.inviteRewardEnabled).toBeUndefined();
  expect(screen.getByRole('tab', { name: '作品设置' })).toHaveAttribute('aria-selected', 'true');
});

it('exposes one basic save action and direct registration/work navigation above the form', async () => {
  mockUpdate.mockResolvedValue(HACKATHON);
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: HACKATHON.title }));
  expect(screen.getByRole('tablist', { name: '活动配置' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '查看报名与邀请统计' })).toHaveAttribute('href', '/admin/hackathons/hack-1/people');
  expect(screen.getByRole('link', { name: '查看参赛作品' })).toHaveAttribute('href', '/admin/hackathons/hack-1/people?tab=submissions');
  expect(screen.getAllByRole('button', { name: '保存基础信息' })).toHaveLength(1);
  expect(screen.getByLabelText('报名截止（选填）')).not.toBeRequired();
  fireEvent.click(screen.getByRole('button', { name: '保存基础信息' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
  const basicPayload = mockUpdate.mock.calls[0][1];
  expect(basicPayload.eventFormat).toBeNull();
  expect(basicPayload.location).toBe(HACKATHON.location);
});

it('preserves newly saved invitation settings when switching tabs and saving again', async () => {
  const updated = { ...HACKATHON, allowInvitations: true, inviteRewardEnabled: true, inviteRewardPoints: 42, inviteRewardMaxCount: 7, inviteRewardText: '邀请奖励说明' };
  mockUpdate.mockResolvedValue(updated);
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: HACKATHON.title }));
  fireEvent.click(screen.getByRole('tab', { name: '邀请设置' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /开启人员邀请功能/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /开启邀请激励奖励/ }));
  fireEvent.change(screen.getByLabelText('每位好友报名成功即时奖励积分'), { target: { value: '42' } });
  fireEvent.change(screen.getByLabelText(/单人奖励人数上限/), { target: { value: '7' } });
  fireEvent.click(screen.getByRole('button', { name: '保存邀请设置' }));
  await screen.findByText('邀请与奖励设置已保存');
  fireEvent.click(screen.getByRole('tab', { name: '基础信息' }));
  fireEvent.click(screen.getByRole('tab', { name: '邀请设置' }));
  expect(screen.getByRole('checkbox', { name: /开启人员邀请功能/ })).toBeChecked();
  expect(screen.getByRole('checkbox', { name: /开启邀请激励奖励/ })).toBeChecked();
  expect(screen.getByLabelText('每位好友报名成功即时奖励积分')).toHaveValue(42);
  expect(screen.getByLabelText(/单人奖励人数上限/)).toHaveValue(7);
  fireEvent.click(screen.getByRole('button', { name: '保存邀请设置' }));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(2));
  expect(mockUpdate.mock.calls[1][1]).toMatchObject({ allowInvitations: true, inviteRewardEnabled: true, inviteRewardPoints: 42, inviteRewardMaxCount: 7 });
});
