import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import type { HackathonWithDetails } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi, type HackathonInvitationItem } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';
import { RegistrationFlow } from './RegistrationFlow';
import { HackathonInviteDrawer } from './HackathonInviteDrawer';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getMyRegistration: vi.fn(),
    cancelRegistration: vi.fn(),
    listInvitations: vi.fn(),
    createInvitation: vi.fn(),
  },
}));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'Alice', role: 'student' as const };

function makeHackathon(overrides: Partial<HackathonWithDetails> = {}): HackathonWithDetails {
  return {
    id: 'h1',
    title: 'AI 黑客松 2026',
    tagline: 'Build something new',
    location: '线上',
    status: 'active',
    startDate: '2026-12-01T00:00:00Z',
    endDate: '2026-12-15T00:00:00Z',
    registrationFields: [],
    allowInvitations: true,
    inviteRewardEnabled: true,
    inviteRewardPoints: 50,
    ...overrides,
  } as unknown as HackathonWithDetails;
}

function makeInvitation(overrides: Partial<HackathonInvitationItem> = {}): HackathonInvitationItem {
  return {
    id: 'inv-1',
    hackathonId: 'h1',
    inviterId: 'u1',
    token: 'tok-share-1',
    inviteeEmail: null,
    inviteeName: null,
    message: null,
    status: 'pending',
    rewardPointsAwarded: 0,
    createdAt: '2026-11-28T00:00:00Z',
    ...overrides,
  };
}

const REGISTRATION = {
  id: 'reg-1',
  hackathonId: 'h1',
  userId: 'u1',
  status: 'approved',
  registeredAt: '2026-11-28T00:00:00Z',
  reviewStatus: 'approved',
  answers: {},
  formSnapshot: [],
};

function renderFlow(hackathon: HackathonWithDetails, open = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const ui: ReactNode = (
    <RegistrationFlow
      hackathon={hackathon}
      open={open}
      onOpenChange={vi.fn()}
    />
  );
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function renderBlockAndDrawer(hackathon: HackathonWithDetails) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const ui: ReactNode = (
    <>
      <RegistrationFlow
        hackathon={hackathon}
        open={false}
        onOpenChange={vi.fn()}
      />
      <HackathonInviteDrawer
        hackathon={hackathon}
        open
        onClose={vi.fn()}
      />
    </>
  );
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/hackathons/h1']}>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('RegistrationFlow — 报名后状态与分享入口', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: USER });
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(REGISTRATION as never);
    vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([makeInvitation()]);
  });

  it('报名状态使用明确文案，取消报名可达，卡片不再重复生成分享链接', async () => {
    renderFlow(makeHackathon());
    expect(await screen.findByText('已报名')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '取消报名' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '查看报名信息' }));
    expect(screen.getByRole('button', { name: '取消报名' })).toBeInTheDocument();
    expect(screen.queryByLabelText('专属邀请链接')).toBeNull();
    expect(hackathonsApi.createInvitation).not.toHaveBeenCalled();
  });

  it('打开统一邀请抽屉后仍可取得带邀请码的链接', async () => {
    renderBlockAndDrawer(makeHackathon());
    const input = await screen.findByLabelText('邀请链接') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain('?invite=tok-share-1'));
  });

  it('可以展开报名信息并确认取消报名', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue({
      ...REGISTRATION,
      formSnapshot: [{ id: 'name', label: '姓名', type: 'text', required: true }],
      answers: { name: 'Alice' },
    } as never);
    renderFlow(makeHackathon());
    fireEvent.click(await screen.findByRole('button', { name: '查看报名信息' }));
    expect(screen.getByText('Alice')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '取消报名' }));
    expect(await screen.findByText('确认取消报名？')).toBeInTheDocument();
  });
});

describe('RegistrationFlow — 下一步指引', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: USER });
  });
  it('approved registration does not promise submission when the organizer disabled it', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(REGISTRATION as never);
    renderFlow(makeHackathon({ submissionConfig: { enabled: false, fields: {
      demoUrl: { enabled: true, required: false }, repoUrl: { enabled: true, required: false },
      videoUrl: { enabled: true, required: false }, attachments: { enabled: true, required: false },
    } } }));
    expect(await screen.findByText('已报名')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /参赛作品/ })).toBeNull();
    expect(screen.queryByText(/截止前可随时修改/)).toBeNull();
  });
  it('historical pending status does not affect registered participants', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue({ ...REGISTRATION, reviewStatus: 'pending' } as never);
    renderFlow(makeHackathon({ endDate: new Date('2099-01-01') }));
    expect(await screen.findByText('已报名')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看报名信息' })).toHaveAttribute('aria-expanded', 'false');
  });
  it('failed status queries show retry instead of an unregistered action', async () => {
    vi.mocked(hackathonsApi.getMyRegistration).mockRejectedValue(new Error('读取失败'));
    renderFlow(makeHackathon());
    expect(await screen.findByText('报名状态加载失败')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '报名参赛' })).toBeNull();
  });
});

it('keeps the recommendation form closed for an already registered participant', async () => {
  vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(REGISTRATION as never);
  useAuthStore.setState({ user: USER });
  renderFlow(makeHackathon(), true);
  expect(await screen.findByText('已报名')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.queryByLabelText(/推荐码（选填）/)).toBeNull();
});
