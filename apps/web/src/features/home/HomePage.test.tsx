/**
 * HomePage — 公开发现与个人进度
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { HomePage } from './HomePage';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { useAuthStore } from '../../stores/authStore';

const COURSE_RAG = {
  id: 'c1',
  title: 'RAG 实战营',
  description: '检索增强生成系统实战',
  thumbnail: '',
  duration: '6 周',
  instructor: '王老师',
  level: 'Beginner',
  costType: 'free',
  price: 0,
  tags: '["RAG","LLM"]',
  rating: 4.8,
  reviewCount: 12,
};

const COURSE_AGENT = {
  id: 'c2',
  title: 'AI Agent 工程实战',
  description: '自主规划与工具调用工作流实战',
  thumbnail: '',
  duration: '4 周',
  instructor: '陈老师',
  level: 'Intermediate',
  costType: 'paid',
  price: 199,
  tags: '["Agent"]',
  rating: 4.9,
  reviewCount: 8,
};

const HACKATHON_ACTIVE = {
  id: 'h1',
  title: 'AI Agent 极客周',
  description: '限时交付可演示方案',
  status: 'active',
  startDate: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
  endDate: new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString(),
  registerDeadline: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
  location: '线上',
  _count: { registrations: 30 },
};

const HACKATHON_UPCOMING = {
  id: 'h2',
  title: 'RAG 系统构建赛',
  description: '企业级检索与评测冲刺',
  status: 'upcoming',
  startDate: new Date(Date.now() + 5 * 24 * 3600 * 1000).toISOString(),
  endDate: new Date(Date.now() + 12 * 24 * 3600 * 1000).toISOString(),
  location: '深圳',
  _count: { registrations: 10 },
};

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: { getAll: vi.fn(), getMyRegistrations: vi.fn() },
}));
vi.mock('../../lib/api', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

import api from '../../lib/api';

function renderHome() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/']}>
          <HomePage />
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user: null });
  vi.mocked(api.get).mockReset();
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url.includes('/learning-home')) return { data: { items: [], nextCursor: null } };
    if (url.includes('/api/v1/courses')) return { data: [COURSE_RAG, COURSE_AGENT] };
    return { data: [] };
  });
  vi.mocked(hackathonsApi.getAll).mockResolvedValue([HACKATHON_ACTIVE, HACKATHON_UPCOMING] as never);
  vi.mocked(hackathonsApi.getMyRegistrations).mockReset().mockResolvedValue([]);
});

const student = { id: 'u1', name: '小雨', email: 'student@test.dev', role: 'student' as const };
describe('HomePage', () => {
  it('游客不请求私人进度，保留课程和报名深链', async () => {
    renderHome();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('今天想做点什么');
    expect(await screen.findByRole('link', { name: /RAG 实战营/ })).toHaveAttribute('href', '/courses/c1');
    expect(await screen.findByRole('link', { name: /AI Agent 极客周/ })).toHaveAttribute(
      'href',
      '/hackathons/h1?register=1',
    );
    expect(screen.getByRole('link', { name: /RAG 系统构建赛/ })).toHaveAttribute(
      'href',
      '/hackathons/h2?register=1',
    );
    expect(hackathonsApi.getMyRegistrations).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalledWith('/api/v1/learning-home', expect.anything());
  });
  it('无活动不虚构数据，保留往期入口', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([]);
    renderHome();
    expect(await screen.findByText('回顾往期黑客松')).toHaveAttribute('href', '/hackathons');
    expect(screen.queryByText('立即报名')).toBeNull();
    expect(screen.queryByRole('heading', {name: '近期活动'})).toBeNull();
  });
  it.each([
    ['courses,hackathons', '本周精选'],
    ['["hackathons","courses"]', '黑客松'],
  ])('沿用运营配置 %s', async (order, first) => {
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url.includes('site-settings')
        ? { 'home.moduleOrder': order, 'brand.hero.headline': '定制标题' }
        : [],
    }));
    renderHome();
    await screen.findByText('定制标题');
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(first);
  });
  it.each(['registered', 'checked_in'])('已报名或签到不再触发重复报名 %s', async (status) => {
    useAuthStore.setState({ user: student });
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([
      { ...HACKATHON_ACTIVE, myRegistration: { status } },
    ] as never);
    renderHome();
    expect(await screen.findByRole('link', { name: /已报名/ })).toHaveAttribute(
      'href',
      '/hackathons/h1?tab=participation',
    );
    expect(await screen.findByText(/小雨/)).toBeInTheDocument();
    expect(await screen.findByText(/我的学习与报名/)).toHaveAttribute('href', '/dashboard');
  });
  it('截止不可报名，站外活动进入详情，开放的排在前面', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([
      { ...HACKATHON_ACTIVE, registerDeadline: new Date(Date.now() - 1000).toISOString() },
      { ...HACKATHON_UPCOMING, registrationMode: 'external' },
    ] as never);
    renderHome();
    const closed = await screen.findByRole('link', { name: /报名已截止/ });
    const external = screen.getByRole('link', { name: /外部报名/ });
    expect(closed).toHaveAttribute('href', '/hackathons/h1');
    expect(external).toHaveAttribute('href', '/hackathons/h2');
    expect(external.compareDocumentPosition(closed) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('后台精选顺序优先并正确展示混合活动', async () => {
    vi.mocked(hackathonsApi.getAll).mockResolvedValue([
      { ...HACKATHON_ACTIVE, isFeatured: true, featuredOrder: 20, eventFormat: 'hybrid', location: '上海' },
      { ...HACKATHON_UPCOMING, isFeatured: true, featuredOrder: 5 },
    ] as never);
    renderHome();
    const first = await screen.findByText(HACKATHON_UPCOMING.title);
    expect(
      first.compareDocumentPosition(screen.getByText(HACKATHON_ACTIVE.title)) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(screen.getByText(/线上 \+ 线下 · 上海/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '全部黑客松' })).toHaveAttribute('href', '/hackathons');
  });
  it('过期项目跳过，关联项目链接进入主题', async () => {
    const project = {
      kind: 'project',
      title: '公开项目',
      summary: '介绍',
      href: 'https://example.org',
      topic: 'AI',
    };
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url.includes('site-settings')
        ? { 'home.discovery': [{ ...project, title: '旧项目', expiresAt: '2020-01-01T00:00:00Z' }, project] }
        : [],
    }));
    renderHome();
    expect(await screen.findByRole('link', { name: /公开项目/ })).toHaveAttribute(
      'href',
      '/discover/project?topic=AI',
    );
    expect(screen.queryByText('旧项目')).toBeNull();
  });
  it('个人进度失败可重试，公共内容仍可用', async () => {
    useAuthStore.setState({ user: student });
    vi.mocked(hackathonsApi.getMyRegistrations).mockRejectedValueOnce(new Error('offline'));
    renderHome();
    fireEvent.click(await screen.findByText(/点击重试/));
    await waitFor(() => expect(hackathonsApi.getMyRegistrations).toHaveBeenCalledTimes(2));
    expect(screen.getByText(COURSE_RAG.title)).toBeVisible();
  });
});
