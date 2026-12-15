/**
 * AdminHackathonPeoplePage — 人员管理页 (/admin/hackathons/:id/people)
 *
 * 覆盖:
 *  1. 默认进入「报名人员」页签, ?tab=invitations 深链接进「邀请统计」页签
 *  2. 「导出 CSV」按钮 → 调 exportRegistrationsCsv → 原生 Blob 下载, 文件名合法
 *  3. 导出失败 → toast「导出失败，请重试」
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { AdminHackathonPeoplePage } from './AdminHackathonPeoplePage';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    getById: vi.fn(),
    exportRegistrationsCsv: vi.fn(),
    getRegistrations: vi.fn(),
    getRegistrationSummary: vi.fn(),
    listInvitations: vi.fn(),
    getInvitationSummary: vi.fn(),
    revokeInvitation: vi.fn(),
    updateRegistration: vi.fn(),
    getInvitationStatistics: vi.fn(),
    listSubmissions: vi.fn(),
  },
}));

const HACKATHON = {
  id: 'h1',
  title: 'AI/黑客松:2026*',
  description: '活动介绍',
  startDate: '2026-12-01T00:00:00.000Z',
  endDate: '2026-12-03T00:00:00.000Z',
  registrationFields: [],
};

const createObjectURL = vi.fn(() => 'blob:mock-csv');
const revokeObjectURL = vi.fn();

function renderPage(entry = '/admin/hackathons/h1/people') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <ToastProvider>
          <Routes>
            <Route path="/admin/hackathons/:id/people" element={<AdminHackathonPeoplePage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** 捕获页面创建的 <a download> 元素 */
function captureDownloadAnchor() {
  const anchors: HTMLAnchorElement[] = [];
  const original = document.createElement.bind(document);
  const spy = vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
    const el = original(tagName, options);
    if (tagName === 'a') anchors.push(el as HTMLAnchorElement);
    return el;
  }) as typeof document.createElement);
  // jsdom 点 <a href="blob:..."> 会报 navigation 未实现, 直接拦掉 click
  const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  return { anchors, spy, clickSpy };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hackathonsApi.getById).mockResolvedValue(HACKATHON as never);
  vi.mocked(hackathonsApi.getRegistrations).mockResolvedValue({ items: [], total: 2 } as never);
  vi.mocked(hackathonsApi.getRegistrationSummary).mockResolvedValue({
    total: 0, active: 0, cancelled: 0,
  } as never);
  vi.mocked(hackathonsApi.listInvitations).mockResolvedValue([] as never);
  vi.mocked(hackathonsApi.getInvitationStatistics).mockResolvedValue([]);
  vi.mocked(hackathonsApi.listSubmissions).mockResolvedValue({ items: [], total: 0 });
  // jsdom 没有实现 URL.createObjectURL / revokeObjectURL, 这里补上
  const OriginalURL = globalThis.URL;
  class StubURL extends OriginalURL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  }
  vi.stubGlobal('URL', StubURL);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('AdminHackathonPeoplePage — 人员管理页', () => {
  it('默认显示「报名人员」页签, 邀请统计在 ?tab=invitations 下', async () => {
    renderPage();
    const tablist = await screen.findByRole('tablist', { name: '活动数据' });
    expect(tablist).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /报名人员/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /邀请统计/ })).toHaveAttribute('aria-selected', 'false');
    expect(await screen.findByRole('button', { name: /导出 CSV/ })).toBeInTheDocument();
  });

  it('?tab=invitations 深链接直接进「邀请统计」页签', async () => {
    renderPage('/admin/hackathons/h1/people?tab=invitations');
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: /邀请统计/ })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.queryByRole('button', { name: /导出 CSV/ })).toBeNull();
  });

  it('点击「导出 CSV」→ 调导出接口并触发原生 Blob 下载', async () => {
    vi.mocked(hackathonsApi.exportRegistrationsCsv).mockResolvedValue(new Blob(['a,b\n1,2'], { type: 'text/csv' }));
    const { anchors, clickSpy } = captureDownloadAnchor();

    renderPage();
    const download = await screen.findByRole('button', { name: /导出 CSV/ });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);

    await waitFor(() => expect(hackathonsApi.exportRegistrationsCsv).toHaveBeenCalledWith('h1', {}));
    expect(clickSpy).toHaveBeenCalled();
    // 页面里还有「返回编辑」这个 <a>, 只取带 download 属性的那个下载链接
    const downloads = anchors.filter((a) => a.hasAttribute('download'));
    expect(downloads).toHaveLength(1);
    // 标题里的 / : * 等非法文件名字符要被替换掉
    expect(downloads[0].download).toMatch(/^黑客松报名名单-AI_黑客松_2026-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(downloads[0].href).toContain('blob:mock-csv');
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-csv'), { timeout: 1500 });
  });

  it('导出失败 → 按原因给中文提示（不再一律「导出失败，请重试」）', async () => {
    vi.mocked(hackathonsApi.exportRegistrationsCsv).mockRejectedValue(new Error('network error'));
    renderPage();
    const download = await screen.findByRole('button', { name: /导出 CSV/ });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    // 网络类错误给「网络异常」而不是笼统的「导出失败」
    expect(await screen.findByText('网络异常，请检查连接后重试')).toBeInTheDocument();
  });

  it('导出被拒（403）→ 提示没有导出权限，而不是笼统失败', async () => {
    const blob = new Blob([JSON.stringify({ statusCode: 403, message: 'Forbidden resource' })], {
      type: 'application/json',
    });
    vi.mocked(hackathonsApi.exportRegistrationsCsv).mockRejectedValue({
      response: { status: 403, data: blob },
    });
    renderPage();
    const download = await screen.findByRole('button', { name: /导出 CSV/ });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    expect(await screen.findByText(/没有导出权限/)).toBeInTheDocument();
  });

  it('导出超时 → 提示导出超时', async () => {
    vi.mocked(hackathonsApi.exportRegistrationsCsv).mockRejectedValue(
      new Error('timeout of 120000ms exceeded'),
    );
    renderPage();
    const download = await screen.findByRole('button', { name: /导出 CSV/ });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    expect(await screen.findByText(/导出超时/)).toBeInTheDocument();
  });
  it('?tab=submissions直接进入参赛作品', async () => {
    renderPage('/admin/hackathons/h1/people?tab=submissions');
    await waitFor(() => expect(screen.getByRole('tab', { name: /参赛作品/ })).toHaveAttribute('aria-selected', 'true'));
    expect(await screen.findByText('暂无作品')).toBeInTheDocument();
    expect(hackathonsApi.listSubmissions).toHaveBeenCalledWith('h1', { page: 1, limit: 20 });
  });

});

it('names the combined workspace as activity management and links back to configuration', async () => {
  renderPage();
  expect(await screen.findByRole('heading', { name: '活动管理 · AI/黑客松:2026*' })).toBeInTheDocument();
  expect(screen.getByRole('tablist', { name: '活动数据' })).toBeInTheDocument();
  expect(screen.getByRole('tab', { name: '参赛作品' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '编辑活动配置' })).toHaveAttribute('href', '/admin/hackathons/h1');
});
