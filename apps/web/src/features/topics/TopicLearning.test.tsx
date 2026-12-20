import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TopicSummary } from '@secondplanet/shared-types';
import { getAiCourseCapability } from '../ai-courses/aiCourseCapability';
import { stageTopicQuestion, takeTopicQuestion } from '../ai-courses/topicQuestion';
import { TopicLearning } from './TopicLearning';

vi.mock('../ai-courses/aiCourseCapability', () => ({
  aiCourseCapabilityKeys: { all: ['ai-personal-courses', 'capabilities'] },
  getAiCourseCapability: vi.fn(),
}));

const topic: TopicSummary = {
  key: 'scion',
  name: 'Scion',
  repository: 'user/example/knowledge',
  allowQuestions: true,
  allowWorks: true,
};

const student = { id: 'stu-1', email: 'student@example.com', name: '林同学', role: 'student' as const };
const loginUrl = '/auth/login?from=%2Flabs%2Ftopics%2Fscion';

let writeText: ReturnType<typeof vi.fn>;

function renderEntry(user: typeof student | null = student) {
  // 组件能力查询 retry: 1；retryDelay: 0 让重试立即发生，失败用例不超过默认 1s 超时。
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/labs/topics/scion']}>
        <Routes>
          <Route
            path="/labs/topics/:key"
            element={<TopicLearning topic={topic} user={user} loginUrl={loginUrl} />}
          />
          <Route path="/ai-courses/new" element={<p>课程工坊创建页</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TopicLearning 整理私人学习问题', () => {
  beforeEach(() => {
    writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.mocked(getAiCourseCapability).mockReset();
  });

  it('访客不请求能力接口，仍可手写、复制问题并保留练习', async () => {
    renderEntry(null);
    fireEvent.click(screen.getByRole('button', { name: '整理私人学习问题' }));
    expect(getAiCourseCapability).not.toHaveBeenCalled();

    const textarea = screen.getByLabelText('我的学习问题');
    fireEvent.change(textarea, { target: { value: '为什么合并工作区会冲突？' } });
    expect(screen.getByText('预览 · 只根据这个问题规划课程')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '复制问题' }));
    expect(writeText).toHaveBeenCalledWith('为什么合并工作区会冲突？');
    expect(await screen.findByText('已复制，可粘贴保留')).toBeInTheDocument();

    expect(screen.getByRole('link', { name: '登录后去课程工坊 →' })).toHaveAttribute('href', loginUrl);
    expect(screen.queryByRole('button', { name: '去课程工坊' })).toBeNull();
  });

  it('能力可用时交接一次性内存问题并跳转创建页，不携带正文也不写 URL', async () => {
    vi.mocked(getAiCourseCapability).mockResolvedValue({ enabled: true });
    renderEntry();

    // 打开前不触碰 AI 课程能力接口，避免影响原话题浏览
    expect(getAiCourseCapability).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '整理私人学习问题' }));
    expect(getAiCourseCapability).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('我的学习问题'), {
      target: { value: '  并行编辑的冲突提示怎么理解？  ' },
    });
    fireEvent.click(await screen.findByRole('button', { name: '去课程工坊' }));

    expect(await screen.findByText('课程工坊创建页')).toBeInTheDocument();
    const staged = takeTopicQuestion(student.id);
    expect(staged).toEqual({
      userId: student.id,
      question: '并行编辑的冲突提示怎么理解？',
      topicKey: 'scion',
      topicName: 'Scion',
    });
    // 一次性：再次读取为空
    expect(takeTopicQuestion(student.id)).toBeNull();
  });

  it('能力不可用（关闭或查询失败）时保留复制练习，不出现工坊按钮', async () => {
    vi.mocked(getAiCourseCapability).mockResolvedValue({ enabled: false });
    renderEntry();
    fireEvent.click(screen.getByRole('button', { name: '整理私人学习问题' }));
    expect(await screen.findByText(/AI 课程暂未开放/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '去课程工坊' })).toBeNull();

    fireEvent.change(screen.getByLabelText('我的学习问题'), { target: { value: '保留的问题' } });
    fireEvent.click(screen.getByRole('button', { name: '复制问题' }));
    expect(writeText).toHaveBeenCalledWith('保留的问题');
  });

  it('能力查询失败时提示并提供重新检查', async () => {
    // 组件 retry: 1，连续两次拒绝才会进入失败态。
    vi.mocked(getAiCourseCapability)
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'));
    renderEntry();
    fireEvent.click(screen.getByRole('button', { name: '整理私人学习问题' }));
    expect(await screen.findByText(/暂时无法确认 AI 课程是否可用/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重新检查' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '去课程工坊' })).toBeNull();
  });

  it('交接绑定账号 id，切号不可读取', () => {
    stageTopicQuestion({ userId: 'user-a', question: '账号 A 的问题', topicKey: 'scion', topicName: 'Scion' });
    expect(takeTopicQuestion('user-b')).toBeNull();
    expect(takeTopicQuestion(null)).toBeNull();
    expect(takeTopicQuestion('user-a')).toEqual({
      userId: 'user-a',
      question: '账号 A 的问题',
      topicKey: 'scion',
      topicName: 'Scion',
    });
    expect(takeTopicQuestion('user-a')).toBeNull();
  });
});
