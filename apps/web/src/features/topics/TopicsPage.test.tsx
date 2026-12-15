import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { topicsApi } from '../../lib/topicsApi';
import { useAuthStore } from '../../stores/authStore';
import TopicsPage from './TopicsPage';

vi.mock('../../lib/topicsApi', () => ({
  topicsApi: {
    list: vi.fn(),
    questions: vi.fn(),
    create: vi.fn(),
    works: vi.fn(),
    myWorks: vi.fn(),
    reviewWorks: vi.fn(),
    submitWork: vi.fn(),
    reviewWork: vi.fn(),
    myHelpfulWorks: vi.fn(),
    helpWork: vi.fn(),
  },
}));
const topic = { key: 'scion', name: 'Scion', repository: 'user/example/knowledge', allowQuestions: true };
const question = { topicKey: 'scion', title: '如何并行编辑？', number: 108, state: 'closed' as const };
const user = { id: 'one', email: 'student@example.com', name: '林', role: 'student' as const };
function mount(path = '/labs/topics/scion') {
  return render(
    <HelmetProvider><QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}><Routes>
        <Route path="/labs/topics/:key?" element={<TopicsPage />} />
      </Routes></MemoryRouter>
    </QueryClientProvider></HelmetProvider>
  );
}
describe('AI 话题', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user });
    vi.mocked(topicsApi.list).mockResolvedValue([topic]);
    vi.mocked(topicsApi.questions).mockResolvedValue({ questions: [question], hasMore: false });
  });
  it('does not fabricate an example when no public topics are configured', async () => {
    vi.mocked(topicsApi.list).mockResolvedValue([]);
    mount('/labs/topics');
    expect(await screen.findByText('还没有开放的话题。')).toBeInTheDocument();
    expect(topicsApi.questions).not.toHaveBeenCalled();
  });
  it('opens the actual issue and preserves the return path for visitors', async () => {
    useAuthStore.setState({ user: null });
    mount();
    expect(await screen.findByText(question.title)).toBeInTheDocument();
    expect(screen.getByText(question.title).closest('a')).toHaveAttribute('href', 'https://scion.opencsg.com/example/knowledge/issues/108');
    expect(screen.getByText(/登录后向社区/)).toHaveAttribute('href', '/auth/login?from=%2Flabs%2Ftopics%2Fscion');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  it('does not display posting controls if repository verification fails', async () => {
    vi.mocked(topicsApi.questions).mockRejectedValue(new Error('down'));
    mount();
    expect(await screen.findByText(/话题暂不可用/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
  it('finds closed questions, allows cancellation, and resets draft on identity change', async () => {
    mount();
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: '如何并行编辑?' } });
    expect(screen.getByText(/已有类似讨论/)).toBeInTheDocument();
    fireEvent.click(screen.getByText('预览公开内容'));
    fireEvent.click(screen.getByText('返回修改'));
    expect(topicsApi.create).not.toHaveBeenCalled();
    act(() => useAuthStore.setState({ user: { ...user, id: 'two' } }));
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveValue(''));
  });
  it('shows a receipt only after explicit confirmation and successful replay', async () => {
    const title = '能演示合并时会发生什么吗？';
    vi.mocked(topicsApi.create).mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({
      ...question, title, number: 117, state: 'open',
    });
    mount();
    fireEvent.change(await screen.findByRole('textbox'), { target: { value: title } });
    fireEvent.click(screen.getByText('预览公开内容'));
    expect(topicsApi.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('确认公开提问'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('问题已公开')).toBeNull();
    fireEvent.click(screen.getByText('重试原请求'));
    expect(await screen.findByText(/#117/)).toBeInTheDocument();
    const calls = vi.mocked(topicsApi.create).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(['scion', { confirmPublic: true, title, requestId: expect.any(String) }]);
    expect(calls[1]).toEqual(calls[0]);
  });
});
