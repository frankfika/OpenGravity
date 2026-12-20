import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aiCoursesApi } from './aiCoursesApi';
import { CreateAiCoursePage } from './CreateAiCoursePage';
import { stageTopicQuestion, takeTopicQuestion } from './topicQuestion';
import { useAuthStore } from '../../stores/authStore';

function renderPage({ strict = false }: { strict?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const tree = <QueryClientProvider client={client}><MemoryRouter><CreateAiCoursePage /></MemoryRouter></QueryClientProvider>;
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('CreateAiCoursePage recovery', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reuses a key for the same input, rotates it after input changes, and focuses errors', async () => {
    const create = vi.spyOn(aiCoursesApi, 'createProject').mockRejectedValue(new Error('network'));
    renderPage();
    const question = screen.getByLabelText('你真正想学会什么？');
    fireEvent.change(question, { target: { value: '解释向量数据库如何召回相关知识' } });
    const submit = screen.getByRole('button', { name: '开始设计课程' });

    fireEvent.click(submit);
    const firstError = await screen.findByRole('alert');
    expect(firstError).toHaveFocus();
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));

    fireEvent.change(question, { target: { value: '解释向量数据库的索引与召回权衡' } });
    await waitFor(() => expect(submit).not.toBeDisabled());
    fireEvent.click(submit);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(3));

    expect(create.mock.calls[0][1]).toBe(create.mock.calls[1][1]);
    expect(create.mock.calls[2][1]).not.toBe(create.mock.calls[1][1]);
  });
});

describe('CreateAiCoursePage staged topic question', () => {
  const student = { id: 'stu-1', email: 'student@example.com', name: '林同学', role: 'student' as const };

  afterEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null });
    sessionStorage.clear();
  });

  it('prefills a staged private question without touching the shared draft and submits via the normal flow', async () => {
    useAuthStore.setState({ user: student });
    sessionStorage.setItem('aicourse.draftQuestion', '共享旧草稿');
    stageTopicQuestion({
      userId: student.id,
      question: '为什么合并工作区会冲突？',
      topicKey: 'scion',
      topicName: 'Scion',
    });
    const create = vi.spyOn(aiCoursesApi, 'createProject').mockResolvedValue({
      projectId: 'p-new',
      courseId: 'c-new',
      jobId: 'job-new',
      status: 'planning',
    });

    // StrictMode 覆盖：初始化器双调用只读不清 pending，effect 提交后才消耗一次。
    renderPage({ strict: true });
    const question = screen.getByLabelText('你真正想学会什么？');
    expect(question).toHaveValue('为什么合并工作区会冲突？');
    // 一次性交接：页面挂载后已取走，外部再取为空
    expect(takeTopicQuestion(student.id)).toBeNull();
    // 明确文案与回到话题入口，不携带课文
    expect(screen.getByText(/只根据这个问题规划课程，不携带作品正文或原文/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '回到「Scion」话题继续创作 →' })).toHaveAttribute('href', '/labs/topics/scion');
    // 原有共享草稿不被读取也不被覆盖
    expect(sessionStorage.getItem('aicourse.draftQuestion')).toBe('共享旧草稿');

    fireEvent.change(question, { target: { value: '核对后修订的私人问题' } });
    expect(sessionStorage.getItem('aicourse.draftQuestion')).toBe('共享旧草稿');

    fireEvent.click(screen.getByRole('button', { name: '开始设计课程' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].question).toBe('核对后修订的私人问题');
    expect(sessionStorage.getItem('aicourse.draftQuestion')).toBe('共享旧草稿');
  });

  it('ignores a handoff staged for another account and leaves it unread', () => {
    useAuthStore.setState({ user: student });
    stageTopicQuestion({
      userId: 'other-user',
      question: '别的账号的问题',
      topicKey: 'scion',
      topicName: 'Scion',
    });

    // StrictMode 下也不读取、不消耗其他账号的交接。
    renderPage({ strict: true });
    expect(screen.getByLabelText('你真正想学会什么？')).toHaveValue('');
    expect(screen.queryByText(/只根据这个问题规划课程/)).toBeNull();
    expect(takeTopicQuestion('other-user')).toEqual({
      userId: 'other-user',
      question: '别的账号的问题',
      topicKey: 'scion',
      topicName: 'Scion',
    });
  });
});
