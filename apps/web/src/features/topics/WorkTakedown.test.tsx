import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { TopicSummary, TopicWork } from '@secondplanet/shared-types';
import { topicsApi } from '../../lib/topicsApi';
import { WorkTakedown } from './WorkTakedown';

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
    takedownWork: vi.fn(),
    myHelpfulWorks: vi.fn(),
    helpWork: vi.fn(),
  },
}));

const WORK_A_ID = '11111111-1111-4111-8111-111111111111';
const WORK_B_ID = '22222222-2222-4222-8222-222222222222';

const topicScion: TopicSummary = {
  key: 'scion',
  name: 'Scion',
  repository: 'user/example/scion',
  allowQuestions: true,
  allowWorks: true,
};

const topicAgents: TopicSummary = {
  key: 'agents',
  name: 'Agents',
  repository: 'user/example/agents',
  allowQuestions: true,
  allowWorks: true,
};

const publishedWorkA: TopicWork = {
  topicKey: 'scion',
  workId: WORK_A_ID,
  version: 2,
  title: '一页看懂并行工作区',
  byline: '陈放',
  scenes: [{ heading: '第一页', text: '说明文字。' }],
  allowRemix: true,
  questionNumbers: [108],
  status: 'published',
};

const publishedWorkB: TopicWork = {
  topicKey: 'scion',
  workId: WORK_B_ID,
  version: 1,
  title: '极简命令备忘',
  byline: '小禾',
  scenes: [{ heading: '速查表', text: '独立分享。' }],
  allowRemix: false,
  questionNumbers: [],
  status: 'published',
};

const otherTopicWork: TopicWork = {
  ...publishedWorkA,
  topicKey: 'agents',
  workId: WORK_B_ID,
  title: '别的话题作品',
};

function mount(topic: TopicSummary = topicScion) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <WorkTakedown topic={topic} userId="adm-1" />
    </QueryClientProvider>,
  );
}

async function expandAndSelect(title: string) {
  fireEvent.click(screen.getByRole('button', { name: '展开' }));
  const row = await screen.findByText(`《${title}》`);
  const item = row.closest('li');
  expect(item).not.toBeNull();
  fireEvent.click(within(item as HTMLElement).getByRole('button', { name: '选择' }));
}

function fillReason(text: string) {
  fireEvent.change(screen.getByLabelText(/下架原因/), { target: { value: text } });
}

describe('WorkTakedown 管理员下架组件 (T29)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(topicsApi.works).mockResolvedValue([publishedWorkA, publishedWorkB]);
  });

  it('默认折叠，不请求已发布作品列表', () => {
    mount();
    expect(screen.getByRole('button', { name: '展开' })).toBeInTheDocument();
    expect(topicsApi.works).not.toHaveBeenCalled();
  });

  it('取消下架：清空选中与原因，不发起请求', async () => {
    mount();
    await expandAndSelect('一页看懂并行工作区');

    fillReason('需要撤下');
    fireEvent.click(screen.getByRole('button', { name: '取消' }));

    expect(topicsApi.takedownWork).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /确认下架/ })).not.toBeInTheDocument();
  });

  it('成功下架：发送 version 与 reason，清空选中并刷新公开作品缓存', async () => {
    vi.mocked(topicsApi.takedownWork).mockResolvedValue(undefined);
    mount();
    await expandAndSelect('一页看懂并行工作区');

    fillReason('包含违规内容');
    fireEvent.click(screen.getByRole('button', { name: '确认下架 v2' }));

    await waitFor(() =>
      expect(topicsApi.takedownWork).toHaveBeenCalledWith('scion', WORK_A_ID, {
        version: 2,
        reason: '包含违规内容',
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent(/已下架《一页看懂并行工作区》v2/);
    expect(screen.queryByRole('button', { name: /确认下架/ })).not.toBeInTheDocument();
    // 展开时拉取一次，成功后缓存失效再拉一次
    await waitFor(() => expect(topicsApi.works).toHaveBeenCalledTimes(2));
    expect(topicsApi.works).toHaveBeenCalledWith('scion');
  });

  it('下架失败：展示错误，不显示成功，保留选中可重试', async () => {
    vi.mocked(topicsApi.takedownWork).mockRejectedValue(
      Object.assign(new Error('fail'), { response: { status: 500, data: { message: '服务器错误' } } }),
    );
    mount();
    await expandAndSelect('一页看懂并行工作区');

    fillReason('包含违规内容');
    fireEvent.click(screen.getByRole('button', { name: '确认下架 v2' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/下架请求失败：服务器错误/);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认下架 v2' })).toBeInTheDocument();
    expect(topicsApi.takedownWork).toHaveBeenCalledTimes(1);
  });

  it('重复提交保护：请求进行中再次点击不产生第二次调用', async () => {
    vi.mocked(topicsApi.takedownWork).mockReturnValue(new Promise(() => {}));
    mount();
    await expandAndSelect('一页看懂并行工作区');

    fillReason('包含违规内容');
    const confirmButton = screen.getByRole('button', { name: '确认下架 v2' });
    fireEvent.click(confirmButton);
    fireEvent.click(confirmButton);

    // useMutation 异步进入 pending，等按钮 disabled 后再断言恰好一次调用；
    // 不取消仍在进行的提交。
    await waitFor(() => expect(confirmButton).toBeDisabled());
    expect(topicsApi.takedownWork).toHaveBeenCalledTimes(1);
  });

  it('版本变更：返回 404 时提示刷新并清空过期选中', async () => {
    vi.mocked(topicsApi.takedownWork).mockRejectedValue(
      Object.assign(new Error('not found'), { response: { status: 404, data: { message: '未找到已发布版本' } } }),
    );
    mount();
    await expandAndSelect('一页看懂并行工作区');

    fillReason('包含违规内容');
    fireEvent.click(screen.getByRole('button', { name: '确认下架 v2' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/该版本已不可下架/);
    expect(screen.queryByRole('button', { name: /确认下架/ })).not.toBeInTheDocument();
    expect(topicsApi.takedownWork).toHaveBeenCalledTimes(1);
  });

  it('切换话题后立即清空原选中与原因，无确认按钮且未发出请求', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { rerender } = render(
      <QueryClientProvider client={client}>
        <WorkTakedown topic={topicScion} userId="adm-1" />
      </QueryClientProvider>,
    );
    vi.mocked(topicsApi.works).mockResolvedValue([publishedWorkA]);
    await expandAndSelect('一页看懂并行工作区');
    fillReason('误操作');

    vi.mocked(topicsApi.works).mockResolvedValue([otherTopicWork]);
    rerender(
      <QueryClientProvider client={client}>
        <WorkTakedown topic={topicAgents} userId="adm-1" />
      </QueryClientProvider>,
    );

    // 组件按 topic.key+userId 加 key 隔离旧状态，原表单已随选中一并清空。
    expect(screen.queryByRole('button', { name: /确认下架/ })).not.toBeInTheDocument();
    expect(topicsApi.takedownWork).not.toHaveBeenCalled();
    // 新话题下重新展开选择是全新状态，原因不再保留旧值。
    const row = await screen.findByText('《别的话题作品》');
    const item = row.closest('li') as HTMLElement;
    fireEvent.click(within(item).getByRole('button', { name: '选择' }));
    expect(screen.getByLabelText(/下架原因/)).toHaveValue('');
  });
});
