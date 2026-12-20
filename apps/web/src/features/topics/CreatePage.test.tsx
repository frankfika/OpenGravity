import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import type { TopicSummary } from '@secondplanet/shared-types';
import { topicsApi } from '../../lib/topicsApi';
import { useAuthStore } from '../../stores/authStore';
import CreatePage from './CreatePage';

// MemoryRouter has no data-router navigation blocker. Exercise it in Playwright.
vi.mock('react-router-dom', async importOriginal => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  useBlocker: () => ({ state: 'unblocked' }),
}));

vi.mock('../../lib/topicsApi', () => ({
  topicsApi: {
    list: vi.fn(),
  },
}));

const openTopic: TopicSummary = {
  key: 'scion',
  name: 'Scion 并行编辑',
  repository: 'user/example/knowledge',
  allowQuestions: true,
  allowWorks: true,
};

const readOnlyTopic: TopicSummary = {
  key: 'history',
  name: '只读话题档案',
  repository: 'user/example/history',
  allowQuestions: false,
  allowWorks: false,
};

function mount(state?: unknown) {
  return render(
    <HelmetProvider><QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[{ pathname: '/create', state }]}><Routes>
        <Route path="/create" element={<CreatePage />} />
      </Routes></MemoryRouter>
    </QueryClientProvider></HelmetProvider>,
  );
}

describe('创作页 /create', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: null });
    vi.mocked(topicsApi.list).mockResolvedValue([openTopic]);
  });

  it('lets a visitor edit and preview locally even when topics fail to load', async () => {
    vi.mocked(topicsApi.list).mockRejectedValue(new Error('down'));
    mount();
    expect(await screen.findByText(/话题列表暂时不可用/)).toBeInTheDocument();
    // 话题加载失败不阻塞编辑
    fireEvent.change(screen.getByLabelText('讲解标题'), { target: { value: '一页看懂并行编辑' } });
    fireEvent.change(screen.getByLabelText('场景标题（第 1 页）'), { target: { value: '创建工作区' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 1 页）'), { target: { value: '纯文本说明。' } });
    fireEvent.click(screen.getByText('预览讲解'));
    expect(await screen.findByRole('region', { name: /预览讲解《一页看懂并行编辑》/ })).toBeInTheDocument();
    expect(screen.getByText('第 1 / 1 页')).toBeInTheDocument();
    // 预览不触发送审接口
    expect(topicsApi.list).toHaveBeenCalledTimes(1);
  });

  it('lists only topics that accept works and links to the real topic page', async () => {
    vi.mocked(topicsApi.list).mockResolvedValue([openTopic, readOnlyTopic]);
    mount();
    const link = (await screen.findByText('Scion 并行编辑')).closest('a');
    expect(link).toHaveAttribute('href', '/labs/topics/scion');
    expect(screen.queryByText('只读话题档案')).toBeNull();
  });

  it('shows an empty state without fabricated topics', async () => {
    vi.mocked(topicsApi.list).mockResolvedValue([]);
    mount();
    expect(await screen.findByText(/暂时没有开放投稿的话题/)).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toBeEnabled();
  });

  it('prefills the title from router state and validates before preview', async () => {
    mount({ createSource: { type: 'course', title: 'Scion 入门课' } });
    expect(await screen.findByText(/起点：课程《Scion 入门课》/)).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('《Scion 入门课》讲解');
    // 标题为空时给出就近校验，不进入预览
    fireEvent.change(screen.getByLabelText('讲解标题'), { target: { value: ' ' } });
    fireEvent.click(screen.getByText('预览讲解'));
    expect(await screen.findByRole('alert')).toHaveTextContent('请填写 1–120 字的讲解标题。');
    expect(screen.queryByRole('region', { name: /预览讲解/ })).toBeNull();
  });

  it('rejects an unexpected router state instead of crashing', async () => {
    mount({ createSource: { type: 'unknown', title: 42 } });
    expect(await screen.findByText('Scion 并行编辑')).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('');
  });

  it('returns to the exact course detail when a valid id is provided', async () => {
    mount({ createSource: { type: 'course', id: 'course-123', title: 'Scion 入门课' } });
    expect(await screen.findByText(/起点：课程《Scion 入门课》/)).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('《Scion 入门课》讲解');
    expect(screen.getByRole('link', { name: '返回这门课程' })).toHaveAttribute('href', '/courses/course-123');
  });

  it('returns to the exact hackathon detail when a valid id is provided', async () => {
    mount({ createSource: { type: 'hackathon', id: 'hack_9', title: 'AI 应用马拉松' } });
    expect(await screen.findByText(/起点：黑客松《AI 应用马拉松》/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回这场黑客松' })).toHaveAttribute('href', '/hackathons/hack_9');
  });

  it('accepts a lesson source with ids only and never prefills content', async () => {
    mount({ createSource: { type: 'lesson', courseId: 'course-123', lessonId: 'lesson-456' } });
    expect(await screen.findByText(/起点：课时/)).toBeInTheDocument();
    expect(screen.getByText(/本页不复制课件与学习进度/)).toBeInTheDocument();
    // 只传 ID：不预填标题，也不带入任何正文
    expect(screen.getByLabelText('讲解标题')).toHaveValue('');
    expect(screen.getByLabelText('场景正文（第 1 页）')).toHaveValue('');
    expect(screen.getByRole('link', { name: '返回该课时' })).toHaveAttribute(
      'href',
      '/dashboard/learning/course-123/lessons/lesson-456',
    );
  });

  it('shows the discovery source with its in-site article link and manual-attribution hint', async () => {
    const articleId = '0f8fad5b-d9cb-469f-a165-70867728950e';
    mount({ createSource: { type: 'discovery', kind: 'project', id: articleId, title: '并行编辑内核' } });
    expect(await screen.findByText(/起点：开源项目《并行编辑内核》/)).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('《并行编辑内核》讲解');
    expect(screen.getByText(/复现版本与来源请手写进正文/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '返回原文' })).toHaveAttribute(
      'href',
      `/discover/project/${articleId}`,
    );
  });

  it('degrades forged ids to the list page instead of following arbitrary paths', async () => {
    mount({ createSource: { type: 'course', id: 'https://evil.example/x', title: 'Scion 入门课' } });
    expect(await screen.findByText(/起点：课程《Scion 入门课》/)).toBeInTheDocument();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('《Scion 入门课》讲解');
    expect(screen.getByRole('link', { name: '返回课程列表' })).toHaveAttribute('href', '/courses');
    expect(screen.queryByRole('link', { name: '返回这门课程' })).toBeNull();
  });

  it('drops a lesson source whose ids fail validation', async () => {
    mount({ createSource: { type: 'lesson', courseId: '../../admin', lessonId: 'lesson-456' } });
    expect(await screen.findByText('Scion 并行编辑')).toBeInTheDocument();
    expect(screen.queryByText(/起点：/)).toBeNull();
    expect(screen.getByLabelText('讲解标题')).toHaveValue('');
  });

  it('drops a discovery source with an unknown kind', async () => {
    mount({
      createSource: { type: 'discovery', kind: 'admin', id: '0f8fad5b-d9cb-469f-a165-70867728950e', title: 'x' },
    });
    expect(await screen.findByText('Scion 并行编辑')).toBeInTheDocument();
    expect(screen.queryByText(/起点：/)).toBeNull();
  });

  it('adds, reorders and removes scenes with shared limits', async () => {
    mount();
    await screen.findByText('Scion 并行编辑');
    fireEvent.click(screen.getByText('添加场景页'));
    expect(screen.getByLabelText('场景标题（第 2 页）')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('场景标题（第 1 页）'), { target: { value: '先写第一页' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 1 页）'), { target: { value: '正文一' } });
    fireEvent.change(screen.getByLabelText('场景标题（第 2 页）'), { target: { value: '后写第二页' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 2 页）'), { target: { value: '正文二' } });
    // 下移第 1 页后顺序互换
    fireEvent.click(screen.getByLabelText('下移第 1 页'));
    expect(screen.getByLabelText('场景标题（第 1 页）')).toHaveValue('后写第二页');
    expect(screen.getByLabelText('场景标题（第 2 页）')).toHaveValue('先写第一页');
    fireEvent.click(screen.getByLabelText('删除第 1 页'));
    expect(screen.queryByLabelText('场景标题（第 2 页）')).toBeNull();
    // 仅剩 1 页时删除被禁用
    expect(screen.getByLabelText('删除第 1 页')).toBeDisabled();
  });

  it('offers local import and download without any submission button', async () => {
    mount();
    await screen.findByText('Scion 并行编辑');
    expect(screen.getByText('导入讲解')).toBeInTheDocument();
    expect(screen.getByText('下载讲解')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /送审|确认公开投稿/ })).toBeNull();
    // 明确指引：我的投稿在原话题查看
    expect(screen.getByText(/送审后可在对应话题的「我的投稿」查看审核进度/)).toBeInTheDocument();
  });
});
