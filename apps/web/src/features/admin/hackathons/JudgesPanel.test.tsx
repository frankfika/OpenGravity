import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { JudgesPanel } from './JudgesSponsorsPanel';
import { hackathonsApi, type HackathonJudge } from '../../../lib/hackathonsApi';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    listJudges: vi.fn(),
    createJudge: vi.fn(),
    updateJudge: vi.fn(),
    removeJudge: vi.fn(),
  },
}));

const judge: HackathonJudge = {
  id: 'j1',
  hackathonId: 'h1',
  userId: 'judge-1',
  name: '评委 A',
  title: '资深工程师',
  orderIndex: 0,
  role: 'judge',
};

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <JudgesPanel hackathonId="h1" />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('JudgesPanel — 评委名单', () => {
  beforeEach(() => {
    vi.mocked(hackathonsApi.listJudges).mockReset();
    vi.mocked(hackathonsApi.createJudge).mockReset();
  });

  it('列出评委并显示绑定的评审账号', async () => {
    vi.mocked(hackathonsApi.listJudges).mockResolvedValue([judge]);
    renderPanel();

    expect(await screen.findByText('评委 A')).toBeInTheDocument();
    expect(screen.getByText(/账号 judge-1/)).toBeInTheDocument();
  });

  it('已保存的评委简介以图文形式折叠展示', async () => {
    vi.mocked(hackathonsApi.listJudges).mockResolvedValue([
      { ...judge, bio: '**导师** ![海报](/images/open-gravity.webp)' },
    ]);
    renderPanel();
    fireEvent.click(await screen.findByText('查看简介'));
    expect(screen.getByText('导师').tagName).toBe('STRONG');
    expect(screen.getByRole('img', { name: '海报' })).toHaveAttribute('src', '/images/open-gravity.webp');
  });

  it('新增评委时带上 userId(评审权限靠它关联)', async () => {
    vi.mocked(hackathonsApi.listJudges).mockResolvedValue([]);
    vi.mocked(hackathonsApi.createJudge).mockResolvedValue({ ...judge, id: 'j2', name: '评委 B' });

    renderPanel();

    fireEvent.change(screen.getByLabelText(/评委姓名/), { target: { value: '评委 B' } });
    fireEvent.change(screen.getByLabelText('评委账号 userId'), { target: { value: 'judge-2' } });
    fireEvent.click(screen.getByRole('button', { name: '+ 添加' }));

    await waitFor(() =>
      expect(hackathonsApi.createJudge).toHaveBeenCalledWith('h1', {
        name: '评委 B',
        userId: 'judge-2',
        title: undefined,
        bio: undefined,
        role: 'judge',
        orderIndex: 0,
      }),
    );
  });

  it('删除评委前二次确认', async () => {
    vi.mocked(hackathonsApi.listJudges).mockResolvedValue([judge]);
    vi.mocked(hackathonsApi.removeJudge).mockResolvedValue({ message: 'Judge deleted' });
    renderPanel();

    fireEvent.click(await screen.findByRole('button', { name: '删除评委 评委 A' }));
    expect(screen.getByText('确认删除该评委？')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }));
    await waitFor(() => expect(hackathonsApi.removeJudge).toHaveBeenCalledWith('h1', 'j1'));
  });
});
