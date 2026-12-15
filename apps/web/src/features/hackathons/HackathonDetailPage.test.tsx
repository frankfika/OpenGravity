/** 参赛区只向有效报名用户展示，兼容旧审核标记。 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { HackathonDetailPage } from './HackathonDetailPage';

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useParams: () => ({ id: 'h1' }),
  };
});

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getById: vi.fn(),
    listInvitations: vi.fn(),
    createInvitation: vi.fn(),
    getAnnouncements: vi.fn(),
    getMyRegistration: vi.fn(),
    getMySubmissions: vi.fn(),
    createSubmission: vi.fn(),
    updateSubmission: vi.fn(),
    getSubmissionAttachmentUrl: vi.fn(),
    getRegistrationAttachmentUrl: vi.fn(),
  },
}));

vi.mock('../../lib/cms', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    useI18n: () => ({
      locale: 'zh-CN',
      isError: false,
      error: null,
      t: (_key: string, fallback?: string) => fallback ?? _key,
    }),
  };
});

vi.mock('../../components/Seo', () => ({ Seo: () => null }));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'User One', role: 'student' as const };

const HACKATHON = {
  id: 'h1',
  title: '测试黑客松',
  description: '一场用于测试的黑客松',
  status: 'active',
  startDate: '2020-01-01T00:00:00Z',
  endDate: '2099-01-01T00:00:00Z',
  submissionDeadline: '2099-01-01T00:00:00Z',
  registrationMode: 'internal',
  registrationFields: [],
  allowInvitations: false,
} as unknown as HackathonWithDetails;

function registration(reviewStatus: 'pending' | 'approved' | 'rejected') {
  return {
    id: 'r1',
    hackathonId: 'h1',
    userId: 'u1',
    status: 'registered',
    registeredAt: '2020-01-01T00:00:00Z',
    reviewStatus,
    formSnapshot: [],
    answers: {},
  };
}

function renderWithProviders(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: USER });
  vi.mocked(hackathonsApi.getById).mockResolvedValue(HACKATHON);
  vi.mocked(hackathonsApi.getAnnouncements).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([] as never);
});

describe('HackathonDetailPage 参赛区入口', () => {
  it('未报名时看不到作品入口', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);

    renderWithProviders(<HackathonDetailPage />);

    expect(await screen.findByRole('heading', { name: '测试黑客松' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '参赛作品' })).toBeNull();
  });

  it('旧记录为待审核时仍可提交作品', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('pending') as never);

    renderWithProviders(<HackathonDetailPage />);

    await screen.findByRole('heading', { name: '测试黑客松' });
    expect(await screen.findByRole('heading', { name: '参赛作品' })).toBeInTheDocument();
  });

  it('旧记录有拒绝标记但报名有效时可提交作品', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('rejected') as never);

    renderWithProviders(<HackathonDetailPage />);

    await screen.findByRole('heading', { name: '测试黑客松' });
    expect(await screen.findByRole('heading', { name: '参赛作品' })).toBeInTheDocument();
  });

  it('报名成功后出现作品入口', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(registration('approved') as never);

    renderWithProviders(<HackathonDetailPage />);

    expect(await screen.findByRole('heading', { name: '参赛作品' })).toBeInTheDocument();
    expect(await screen.findByText('还没有参赛作品。')).toBeInTheDocument();
    expect(screen.queryByText(/报名截止/)).toBeNull();
    expect(screen.queryByRole('heading', { name: '赛事介绍' })).toBeNull();
    expect(screen.queryByRole('link', { name: /公告/ })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '赛事介绍' }));
    expect(await screen.findByRole('heading', { name: '赛事介绍' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '参赛作品' })).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: '我的参赛' }));
    expect(await screen.findByRole('heading', { name: '参赛作品' })).toBeInTheDocument();
  });
});

it('does not copy an unattributed URL while the personal invitation is loading', async () => {
  vi.mocked(hackathonsApi.getById).mockResolvedValue({ ...HACKATHON, allowInvitations: true });
  vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);
  vi.mocked(hackathonsApi.listInvitations).mockReturnValue(new Promise(() => {}));
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  renderWithProviders(<HackathonDetailPage />);
  fireEvent.click(await screen.findByRole('button', { name: '分享 / 邀请' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '复制链接' })).toBeDisabled());
  expect(writeText).not.toHaveBeenCalled();
});

it('loads the new account registration when switching users in the same browser session', async () => {
  vi.mocked(hackathonsApi.getMyRegistration).mockImplementation(async () =>
    useAuthStore.getState().user?.id === 'visitor'
      ? { ...registration('approved'), userId: 'visitor' } as never
      : null,
  );
  renderWithProviders(<HackathonDetailPage />);
  await screen.findByRole('heading', { name: '测试黑客松' });
  await waitFor(() => expect(hackathonsApi.getMyRegistration).toHaveBeenCalled());
  expect(screen.queryByRole('heading', { name: '参赛作品' })).toBeNull();
  act(() => useAuthStore.setState({ user: { ...USER, id: 'visitor' } }));
  expect(await screen.findByRole('heading', { name: '参赛作品' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '报名参赛' })).toBeNull();
  act(() => useAuthStore.setState({ user: { ...USER, id: 'another-visitor' } }));
  await waitFor(() => expect(screen.queryByRole('heading', { name: '参赛作品' })).toBeNull());
  expect(await screen.findByRole('button', { name: '报名参赛' })).toBeInTheDocument();
});

it('shows a closed notice instead of an external registration action after the deadline', async () => {
  vi.mocked(hackathonsApi.getById).mockResolvedValue({
    ...HACKATHON, registrationMode: 'external', registrationUrl: 'https://external.example.com/signup',
    registerDeadline: new Date('2020-01-01'),
  });
  vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);
  renderWithProviders(<HackathonDetailPage />);
  expect(await screen.findByText('报名已截止')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '前往外部页面报名' })).toBeNull();
});


describe('报名截止规则', () => {
  it.each(['internal', 'external'])('未配置截止时间的 %s 活动结束后关闭入口', async (registrationMode) => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);
    vi.mocked(hackathonsApi.getById).mockResolvedValue({
      ...HACKATHON,
      registrationMode,
      endDate: '2020-01-02T00:00:00Z',
      registerDeadline: null,
      registrationUrl: 'https://example.com/register',
      registrationLabel: '外部报名',
    } as HackathonWithDetails);
    renderWithProviders(<HackathonDetailPage />);
    expect(await screen.findByText(/报名已截止/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '外部报名' })).toBeNull();
    expect(screen.queryByRole('button', { name: '报名参赛' })).toBeNull();
  });
});

it('没有公告和规则时收起导航，游客不能看到私人作品', async () => {
  useAuthStore.setState({user: null});
  renderWithProviders(<HackathonDetailPage />);
  expect(await screen.findByText('一场用于测试的黑客松')).toBeVisible();
  expect(screen.queryByRole('navigation', { name: '赛事导航' })).toBeNull();
  expect(screen.getByRole('link', {name: '报名参赛'})).toHaveAttribute('href', expect.stringContaining('register%3D1'));
  expect(hackathonsApi.getMyRegistration).not.toHaveBeenCalled();
  expect(hackathonsApi.getMySubmissions).not.toHaveBeenCalled();
});
