import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import type { TopicQuestion, TopicSummary, TopicWork } from '@secondplanet/shared-types';
import { topicsApi } from '../../lib/topicsApi';
import api from '../../lib/api';
import { useAuthStore } from '../../stores/authStore';
import TopicsPage from './TopicsPage';

// MemoryRouter has no data-router navigation blocker. Exercise it in Playwright.
vi.mock('react-router-dom', async importOriginal => ({
  ...await importOriginal<typeof import('react-router-dom')>(),
  useBlocker: () => ({ state: 'unblocked' }),
}));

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

const WORK_A_ID = '11111111-1111-4111-8111-111111111111';
const WORK_B_ID = '22222222-2222-4222-8222-222222222222';
const WORK_MINE_ID = '33333333-3333-4333-8333-333333333333';
const WORK_FAILED_ID = '44444444-4444-4444-8444-444444444444';
const WORK_PENDING_ID = '55555555-5555-4555-8555-555555555555';

const topicWithWorks: TopicSummary = {
  key: 'scion',
  name: 'Scion',
  repository: 'user/example/knowledge',
  allowQuestions: true,
  allowWorks: true,
};

const closedQuestion: TopicQuestion = {
  topicKey: 'scion',
  number: 108,
  title: '如何并行编辑？',
  state: 'closed',
};

const openQuestion: TopicQuestion = {
  topicKey: 'scion',
  number: 112,
  title: '冲突提示怎么理解？',
  state: 'open',
};

const publishedWorkA: TopicWork = {
  topicKey: 'scion',
  workId: WORK_A_ID,
  version: 2,
  title: '一页看懂并行工作区',
  byline: '陈放',
  scenes: [
    { heading: '第一页：创建工作区', text: '纯文本说明 <img src=x onerror=alert(1)> 不会被当成 HTML。' },
    { heading: '第二页：合并改动', text: '确认变更后回到主干继续。' },
  ],
  allowRemix: true,
  questionNumbers: [108],
  status: 'published',
};

const publishedWorkB: TopicWork = {
  topicKey: 'scion',
  workId: WORK_B_ID,
  version: 1,
  title: '独立分享：极简命令备忘',
  byline: '小禾',
  scenes: [{ heading: '速查表', text: '不关联任何问题也可以自由分享。' }],
  allowRemix: false,
  questionNumbers: [],
  derivedFrom: { topicKey: 'scion', workId: WORK_A_ID, version: 2 },
  sourceByline: '陈放',
  status: 'published',
};

const studentUser = { id: 'stu-1', email: 'student@example.com', name: '林同学', role: 'student' as const };
const secondUser = { id: 'stu-2', email: 'other@example.com', name: '周同学', role: 'student' as const };
const adminUser = { id: 'adm-1', email: 'admin@example.com', name: '审核员', role: 'admin' as const };

function mount(path = '/labs/topics/scion') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/labs/topics/:key?" element={<TopicsPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

describe('话题共创作品工作流 (#24/#27)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    useAuthStore.setState({ user: studentUser });
    vi.mocked(topicsApi.list).mockResolvedValue([topicWithWorks]);
    vi.mocked(topicsApi.questions).mockResolvedValue({
      questions: [closedQuestion, openQuestion],
      hasMore: false,
    });
    vi.mocked(topicsApi.works).mockResolvedValue([publishedWorkA, publishedWorkB]);
    vi.mocked(topicsApi.myWorks).mockResolvedValue([]);
    vi.mocked(topicsApi.reviewWorks).mockResolvedValue([]);
    vi.mocked(topicsApi.myHelpfulWorks).mockResolvedValue([]);
  });

  it('keeps the original on rejection or cancellation, then imports as an unconfirmed new work', async () => {
    vi.mocked(topicsApi.myWorks).mockResolvedValue([publishedWorkA]);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '投稿新作品' }));
    const title = screen.getByLabelText('作品标题');
    fireEvent.change(title, { target: { value: '我的旧稿' } });
    const linked = await screen.findByRole('checkbox', { name: /#108.*讨论已结束/ });
    fireEvent.click(linked);
    const file = { format: 'og-explainer/1', title: publishedWorkA.title, scenes: publishedWorkA.scenes };
    const upload = (bytes: Uint8Array, size = bytes.length) => {
      const arrayBuffer = vi.fn().mockResolvedValue(bytes.buffer);
      fireEvent.change(screen.getByLabelText('选择讲解文件'), { target: { files: [{ size, arrayBuffer }] } });
      return arrayBuffer;
    };
    const encoded = new TextEncoder().encode(JSON.stringify(file));
    expect(upload(encoded, 262145)).not.toHaveBeenCalled();
    expect(screen.getByText(/文件超过 256/)).toBeVisible();
    upload(new Uint8Array([0xff]));
    expect(await screen.findByText(/UTF-8 编码/)).toBeVisible();
    upload(new TextEncoder().encode(JSON.stringify({ ...file, byline: '伪造' })));
    expect(await screen.findByText(/额外字段/)).toBeVisible();
    upload(encoded);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/已有同名/)).toBeVisible();
    expect(dialog.querySelector('img')).toBeNull();
    fireEvent.click(within(dialog).getByText('取消导入'));
    expect(title).toHaveValue('我的旧稿');
    expect(linked).toBeChecked();
    upload(encoded);
    fireEvent.click(await screen.findByText('替换草稿并编辑'));
    expect(title).toHaveValue(file.title);
    expect(linked).not.toBeChecked();
    expect(screen.getByLabelText('公开署名')).toHaveValue('');
    expect(screen.getByLabelText(/允许他人基于/)).not.toBeChecked();
    expect(screen.getByLabelText('场景正文（第 2 页）')).toHaveValue(file.scenes[1].text);
    expect(topicsApi.submitWork).not.toHaveBeenCalled();
    expect(topicsApi.create).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('收起编辑区'));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByText('取消'));
    expect(title).toHaveValue(file.title);
  });

  it('only enables works when TopicSummary.allowWorks === true', async () => {
    vi.mocked(topicsApi.list).mockResolvedValue([
      { ...topicWithWorks, allowWorks: false },
    ]);
    mount();
    expect(await screen.findByText('大家在问')).toBeInTheDocument();
    expect(screen.queryByText('社区共创作品')).toBeNull();
    expect(topicsApi.works).not.toHaveBeenCalled();
    expect(topicsApi.myWorks).not.toHaveBeenCalled();
    expect(topicsApi.myHelpfulWorks).not.toHaveBeenCalled();
    expect(topicsApi.reviewWorks).not.toHaveBeenCalled();
  });

  it('links each question to its matching published explanations and reads them in place', async () => {
    mount();
    const questionsRegion = await screen.findByRole('region', { name: '大家在问' });
    const readBtn = await within(questionsRegion).findByRole('button', {
      name: '阅读讲解《一页看懂并行工作区》 · 陈放',
    });

    // The button sits beside question #108; the open question without a matching work has none,
    // and the standalone work is never attached to a question row.
    const issue108 = within(questionsRegion).getByText('如何并行编辑？').closest('a')!;
    expect(issue108.parentElement).toContainElement(readBtn);
    const issue112 = within(questionsRegion).getByText('冲突提示怎么理解？').closest('a')!;
    expect(within(issue112.parentElement as HTMLElement).queryByRole('button', { name: /阅读讲解/ })).toBeNull();
    expect(within(questionsRegion).queryByRole('button', { name: /独立分享/ })).toBeNull();

    // Clicking switches the existing reading experience to work A and moves focus to its list button
    fireEvent.click(readBtn);
    const worksList = screen.getByRole('list', { name: '已发布作品列表' });
    const listBtnA = within(worksList).getByRole('button', { name: /一页看懂并行工作区/ });
    expect(listBtnA).toHaveAttribute('aria-pressed', 'true');
    expect(listBtnA).toHaveAttribute('id', `topic-work-btn-${WORK_A_ID}@2`);
    expect(listBtnA).toHaveFocus();
    expect(screen.getByText('第一页：创建工作区')).toBeInTheDocument();

    // After switching to another work, the question link brings the reader back to work A
    fireEvent.click(within(worksList).getByRole('button', { name: /独立分享：极简命令备忘/ }));
    expect(screen.getByText('速查表')).toBeInTheDocument();
    fireEvent.click(readBtn);
    expect(screen.getByText('第一页：创建工作区')).toBeInTheDocument();
    expect(within(worksList).getByRole('button', { name: /一页看懂并行工作区/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers only the current published version of valid same-topic works beside a question', async () => {
    const staleVersion: TopicWork = { ...publishedWorkA, version: 1, title: '旧版并行讲解' };
    const otherTopicWork: TopicWork = {
      ...publishedWorkA,
      workId: WORK_B_ID,
      topicKey: 'agents',
      title: '别的话题同号讲解',
    };
    const unpublished: TopicWork = {
      ...publishedWorkA,
      workId: WORK_MINE_ID,
      status: 'pending',
      title: '未发布讲解',
    };
    const broken: TopicWork = {
      ...publishedWorkA,
      workId: WORK_PENDING_ID,
      scenes: [],
      title: '场景损坏讲解',
    };
    vi.mocked(topicsApi.works).mockResolvedValue([
      publishedWorkA,
      staleVersion,
      otherTopicWork,
      unpublished,
      broken,
    ]);
    mount();
    const questionsRegion = await screen.findByRole('region', { name: '大家在问' });
    expect(
      await within(questionsRegion).findByRole('button', { name: /阅读讲解《一页看懂并行工作区》/ }),
    ).toBeInTheDocument();
    expect(within(questionsRegion).queryByRole('button', { name: /旧版并行讲解/ })).toBeNull();
    expect(within(questionsRegion).queryByRole('button', { name: /别的话题同号讲解/ })).toBeNull();
    expect(within(questionsRegion).queryByRole('button', { name: /未发布讲解/ })).toBeNull();
    expect(within(questionsRegion).queryByRole('button', { name: /场景损坏讲解/ })).toBeNull();
  });

  it('drops the old selection and question links when the work is unpublished on refetch', async () => {
    mount();
    const questionsRegion = await screen.findByRole('region', { name: '大家在问' });
    fireEvent.click(
      await within(questionsRegion).findByRole('button', { name: /阅读讲解《一页看懂并行工作区》/ }),
    );
    expect(screen.getByText('第一页：创建工作区')).toBeInTheDocument();

    // The work is taken down; the shared works query refetches on window focus (gcTime/staleTime 0)
    vi.mocked(topicsApi.works).mockResolvedValue([publishedWorkB]);
    act(() => focusManager.setFocused(true));
    try {
      await waitFor(() => expect(screen.getByText('速查表')).toBeInTheDocument());
      expect(screen.queryByText('第一页：创建工作区')).toBeNull();
      expect(
        within(screen.getByRole('region', { name: '大家在问' })).queryByRole('button', { name: /阅读讲解/ }),
      ).toBeNull();
    } finally {
      act(() => focusManager.setFocused(undefined));
    }
  });

  it('supports public plain-text reading, switching multiple works, prev/next & keyboard paging, and visitor login links', async () => {
    useAuthStore.setState({ user: null });
    mount();

    expect(await screen.findByText('社区共创作品')).toBeInTheDocument();
    expect(await screen.findByText('第一页：创建工作区')).toBeInTheDocument();
    // Plain text safety: raw tag string rendered as text, never parsed into an <img>
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('第 1 / 2 页')).toBeInTheDocument();

    // Next / Prev button paging
    const nextBtn = screen.getByRole('button', { name: '下一页' });
    const prevBtn = screen.getByRole('button', { name: '上一页' });
    expect(prevBtn).toBeDisabled();
    fireEvent.click(nextBtn);
    expect(screen.getByText('第二页：合并改动')).toBeInTheDocument();
    expect(screen.getByText('第 2 / 2 页')).toBeInTheDocument();
    expect(nextBtn).toBeDisabled();

    // Keyboard ArrowLeft / ArrowRight paging
    const readerRegion = screen.getByRole('region', { name: /阅读《一页看懂并行工作区》/ });
    fireEvent.keyDown(readerRegion, { key: 'ArrowLeft' });
    expect(screen.getByText('第一页：创建工作区')).toBeInTheDocument();
    fireEvent.keyDown(readerRegion, { key: 'ArrowRight' });
    expect(screen.getByText('第二页：合并改动')).toBeInTheDocument();

    // Switch to second work under the same topic; attribution shown and no remix button since allowRemix=false
    fireEvent.click(screen.getByRole('button', { name: /独立分享：极简命令备忘/ }));
    expect(screen.getByText('速查表')).toBeInTheDocument();
    expect(screen.getByText(/改编自 陈放 的版本（v2）/)).toBeInTheDocument();
    expect(screen.getByText('独立分享作品（未关联 Scion 问题）')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /基于此版本改编/ })).toBeNull();

    // Visitors do not call private endpoints and preserve return URL
    expect(topicsApi.myWorks).not.toHaveBeenCalled();
    expect(topicsApi.myHelpfulWorks).not.toHaveBeenCalled();
    expect(topicsApi.reviewWorks).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /登录后投稿或改编作品/ })).toHaveAttribute(
      'href',
      '/auth/login?from=%2Flabs%2Ftopics%2Fscion',
    );
  });

  it('restores personal helpful state from backend, retries on load/toggle errors, and isolates cache by user and topic', async () => {
    const secondTopic: TopicSummary = {
      key: 'agents',
      name: 'Agents',
      repository: 'user/example/agents',
      allowQuestions: true,
      allowWorks: true,
    };
    const otherTopicSameWork: TopicWork = {
      ...publishedWorkA,
      topicKey: 'agents',
    };
    vi.mocked(topicsApi.list).mockResolvedValue([topicWithWorks, secondTopic]);
    vi.mocked(topicsApi.works).mockImplementation(async key =>
      key === 'agents' ? [otherTopicSameWork] : [publishedWorkA, publishedWorkB],
    );

    // 1. Initial GET /works/help fails -> retry restores marked version for WORK_B v1
    vi.mocked(topicsApi.myHelpfulWorks)
      .mockRejectedValueOnce(new Error('load help network failure'))
      .mockResolvedValueOnce([{ workId: WORK_B_ID, version: 1 }])
      .mockResolvedValueOnce([]) // secondUser on 'scion'
      .mockResolvedValueOnce([
        { workId: WORK_B_ID, version: 1 },
        { workId: WORK_A_ID, version: 2 },
      ]) // studentUser refetches on 'scion' after switching back
      .mockResolvedValueOnce([]); // studentUser on 'agents'

    vi.mocked(topicsApi.helpWork)
      .mockRejectedValueOnce(new Error('toggle network failure'))
      .mockResolvedValueOnce({ helpful: true })
      .mockResolvedValueOnce({ helpful: false });

    mount('/labs/topics/scion');

    const reloadHelpBtn = await screen.findByRole('button', { name: '重新加载反馈状态' });
    expect(screen.getByText(/load help network failure/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '有帮助' })).toBeDisabled();

    fireEvent.click(reloadHelpBtn);
    await waitFor(() => expect(screen.queryByRole('button', { name: '重新加载反馈状态' })).toBeNull());

    // WORK_A v2 was not marked initially, WORK_B v1 was restored from GET /works/help
    const helpBtnA = screen.getByRole('button', { name: '有帮助' });
    expect(helpBtnA).toBeEnabled();
    expect(helpBtnA).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /独立分享：极简命令备忘/ }));
    expect(await screen.findByRole('button', { name: '已标记有帮助' })).toHaveAttribute('aria-pressed', 'true');

    // Switch back to WORK_A: first click fails -> retry succeeds and updates cache
    fireEvent.click(within(screen.getByRole('list', { name: '已发布作品列表' })).getByRole('button', { name: /一页看懂并行工作区/ }));
    fireEvent.click(screen.getByRole('button', { name: '有帮助' }));
    expect(await screen.findByText(/toggle network failure/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '有帮助' })).toHaveAttribute('aria-pressed', 'false');

    // Retry clicking helpful -> succeeds
    fireEvent.click(screen.getByRole('button', { name: '有帮助' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '已标记有帮助' })).toHaveAttribute('aria-pressed', 'true'),
    );
    expect(topicsApi.helpWork).toHaveBeenLastCalledWith('scion', WORK_A_ID, { version: 2, helpful: true });
    expect(topicsApi.create).not.toHaveBeenCalled();

    // Switch user -> personal helpful state does not leak to secondUser; switching back restores studentUser's cached state
    act(() => useAuthStore.setState({ user: secondUser }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '有帮助' })).toHaveAttribute('aria-pressed', 'false'),
    );
    act(() => useAuthStore.setState({ user: studentUser }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '已标记有帮助' })).toHaveAttribute('aria-pressed', 'true'),
    );

    // Unmark WORK_B v1 -> updates cache to false
    fireEvent.click(screen.getByRole('button', { name: /独立分享：极简命令备忘/ }));
    fireEvent.click(await screen.findByRole('button', { name: '已标记有帮助' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '有帮助' })).toHaveAttribute('aria-pressed', 'false'),
    );
    expect(topicsApi.helpWork).toHaveBeenLastCalledWith('scion', WORK_B_ID, { version: 1, helpful: false });

    // Topic isolation: navigating to another topic with same workId@version does not reuse 'scion' cache
    fireEvent.click(screen.getByRole('link', { name: '← 全部 AI 话题' }));
    fireEvent.click(await screen.findByRole('link', { name: /Agents/ }));
    await waitFor(() => expect(topicsApi.myHelpfulWorks).toHaveBeenCalledWith('agents'));
    await waitFor(() => {
      const btn = screen.getByRole('button', { name: '有帮助' });
      expect(btn).toBeEnabled();
      expect(btn).toHaveAttribute('aria-pressed', 'false');
    });
  });

  it('creates a new work with random UUID workId, baseVersion 0, optional closed question, explicit public confirmation, receipt, and revision', async () => {
    vi.mocked(topicsApi.submitWork)
      .mockImplementationOnce(async (_key, body) => ({
        topicKey: 'scion',
        workId: body.workId,
        version: 1,
        title: body.title,
        byline: body.byline,
        scenes: body.scenes,
        allowRemix: body.allowRemix,
        questionNumbers: body.questionNumbers,
        status: 'pending',
      }))
      .mockImplementationOnce(async (_key, body) => ({
        topicKey: 'scion',
        workId: body.workId,
        version: 2,
        title: body.title,
        byline: body.byline,
        scenes: body.scenes,
        allowRemix: body.allowRemix,
        questionNumbers: body.questionNumbers,
        status: 'pending',
      }));

    mount();
    fireEvent.click(await screen.findByRole('button', { name: '投稿新作品' }));

    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '我的首篇指南' } });
    fireEvent.change(screen.getByLabelText('公开署名'), { target: { value: '林署名' } });
    fireEvent.change(screen.getByLabelText('场景标题（第 1 页）'), { target: { value: '开篇' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 1 页）'), { target: { value: '不创建 Issue 也能关联已结束讨论。' } });

    // Link a closed question (#108)
    const closedCheckbox = await screen.findByRole('checkbox', { name: /#108.*讨论已结束/ });
    fireEvent.click(closedCheckbox);

    // Enter preview -> submit button stays disabled until explicit confirmation checkbox is checked
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    expect(topicsApi.submitWork).not.toHaveBeenCalled();
    const confirmBtn = screen.getByRole('button', { name: '确认公开投稿' });
    expect(confirmBtn).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    expect(confirmBtn).toBeEnabled();
    fireEvent.click(confirmBtn);

    // Receipt appears
    expect(await screen.findByText('投稿回执')).toBeInTheDocument();
    expect(screen.getByText('版本 v1')).toBeInTheDocument();
    expect(topicsApi.create).not.toHaveBeenCalled();

    const firstBody = vi.mocked(topicsApi.submitWork).mock.calls[0][1];
    expect(firstBody.baseVersion).toBe(0);
    expect(firstBody.workId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(firstBody.requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(firstBody.questionNumbers).toEqual([108]);
    expect(firstBody.confirmPublic).toBe(true);

    // Continue revising from receipt: same workId, baseVersion=1, new requestId
    fireEvent.click(screen.getByRole('button', { name: '继续修改此作品' }));
    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '我的首篇指南（修订）' } });
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    expect(await screen.findByText('版本 v2')).toBeInTheDocument();
    const secondBody = vi.mocked(topicsApi.submitWork).mock.calls[1][1];
    expect(secondBody.workId).toBe(firstBody.workId);
    expect(secondBody.baseVersion).toBe(1);
    expect(secondBody.requestId).not.toBe(firstBody.requestId);
  });

  it('reuses requestId on retry, rotates requestId after edit, preserves draft on 409 conflict, and clears draft on account switch', async () => {
    const conflictError = Object.assign(new Error('Conflict'), { response: { status: 409, data: { message: '已有更新版本 v2' } } });
    vi.mocked(topicsApi.myWorks)
      .mockResolvedValueOnce([
        {
          topicKey: 'scion',
          workId: WORK_MINE_ID,
          version: 1,
          title: '旧草稿标题',
          byline: '林同学',
          scenes: [{ heading: '旧页', text: '旧正文' }],
          allowRemix: true,
          questionNumbers: [],
          status: 'returned',
          reviewNote: '请补充示例步骤',
        },
      ])
      .mockResolvedValue([
        {
          topicKey: 'scion',
          workId: WORK_MINE_ID,
          version: 2,
          title: '旧草稿标题',
          byline: '林同学',
          scenes: [{ heading: '旧页', text: '旧正文' }],
          allowRemix: true,
          questionNumbers: [],
          status: 'pending',
        },
      ]);

    vi.mocked(topicsApi.submitWork)
      .mockRejectedValueOnce(new Error('network timeout'))
      .mockRejectedValueOnce(conflictError);

    mount();

    // Return feedback visible in My Works
    expect(await screen.findByText('请补充示例步骤')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '继续修改' }));
    expect(screen.getByText('管理员退回意见')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '补充示例后的标题' } });
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    // Network failure preserves preview and retries with exact same requestId
    expect(await screen.findByText(/未能确认提交结果，你的草稿已保留/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试原请求' }));

    // Second call returns 409 conflict: draft preserved + sync baseVersion offered
    expect(await screen.findByText(/版本冲突（409），你的未提交草稿已保留/)).toBeInTheDocument();
    const calls = vi.mocked(topicsApi.submitWork).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][1].requestId).toBe(calls[0][1].requestId);

    const syncBtn = await screen.findByRole('button', { name: /同步基准版本至 v2（保留草稿）/ });
    fireEvent.click(syncBtn);
    // Draft text is still preserved after 409 sync!
    expect(screen.getByLabelText('作品标题')).toHaveValue('补充示例后的标题');

    // Editing rotates requestId
    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '再次编辑后的标题' } });
    vi.mocked(topicsApi.submitWork).mockResolvedValueOnce({
      topicKey: 'scion',
      workId: WORK_MINE_ID,
      version: 3,
      title: '再次编辑后的标题',
      byline: '林同学',
      scenes: [{ heading: '旧页', text: '旧正文' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'pending',
    });
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    expect(await screen.findByText('版本 v3')).toBeInTheDocument();
    const thirdCall = vi.mocked(topicsApi.submitWork).mock.calls[2][1];
    expect(thirdCall.baseVersion).toBe(2);
    expect(thirdCall.requestId).not.toBe(calls[0][1].requestId);

    // Open a new unsaved draft (same topic, second work) then switch account -> composer/draft must reset cleanly
    const receiptRegion = screen.getByRole('status');
    fireEvent.click(within(receiptRegion).getByRole('button', { name: '投稿新作品' }));
    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '账号A私密草稿' } });
    act(() => useAuthStore.setState({ user: secondUser }));
    await waitFor(() => expect(screen.queryByDisplayValue('账号A私密草稿')).toBeNull());
  });

  it('remixes a published work preserving derivedFrom attribution and retains attribution on subsequent revisions', async () => {
    vi.mocked(topicsApi.submitWork).mockImplementation(async (_key, body) => ({
      topicKey: 'scion',
      workId: body.workId,
      version: body.baseVersion + 1,
      title: body.title,
      byline: body.byline,
      scenes: body.scenes,
      allowRemix: body.allowRemix,
      questionNumbers: body.questionNumbers,
      derivedFrom: body.derivedFrom,
      sourceByline: '陈放',
      status: 'pending',
    }));

    mount();
    const remixBtn = await screen.findByRole('button', { name: '基于此版本改编' });
    fireEvent.click(remixBtn);

    expect(screen.getByText(/改编来源：陈放/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    expect(await screen.findByText('投稿回执')).toBeInTheDocument();
    const remixSubmit = vi.mocked(topicsApi.submitWork).mock.calls[0][1];
    expect(remixSubmit.workId).not.toBe(WORK_A_ID);
    expect(remixSubmit.baseVersion).toBe(0);
    expect(remixSubmit.derivedFrom).toEqual({ topicKey: 'scion', workId: WORK_A_ID, version: 2 });

    // Continue revising the remixed work -> retains both workId and derivedFrom
    fireEvent.click(screen.getByRole('button', { name: '继续修改此作品' }));
    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '改编后再修订' } });
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    expect(await screen.findByText('版本 v2')).toBeInTheDocument();
    const reviseSubmit = vi.mocked(topicsApi.submitWork).mock.calls[1][1];
    expect(reviseSubmit.workId).toBe(remixSubmit.workId);
    expect(reviseSubmit.baseVersion).toBe(1);
    expect(reviseSubmit.derivedFrom).toEqual({ topicKey: 'scion', workId: WORK_A_ID, version: 2 });
  });

  it('distinguishes playback failure from publish failure', async () => {
    const brokenPlayableWork = {
      ...publishedWorkA,
      workId: '99999999-9999-4999-8999-999999999999',
      title: '损坏的场景作品',
      scenes: [],
    };
    const publishFailedMine: TopicWork = {
      topicKey: 'scion',
      workId: WORK_FAILED_ID,
      version: 1,
      title: '发布通道异常作品',
      byline: '林同学',
      scenes: [{ heading: '正常场景', text: '内容完整但发布失败' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'failed',
      reviewNote: '远端写入超时',
    };
    vi.mocked(topicsApi.works).mockResolvedValue([brokenPlayableWork]);
    vi.mocked(topicsApi.myWorks).mockResolvedValue([publishFailedMine]);

    mount();
    expect(await screen.findByText('播放失败')).toBeInTheDocument();
    expect(screen.getByText(/作品缺少可播放的场景内容/)).toBeInTheDocument();

    const mySection = screen.getByRole('region', { name: /我的投稿/ });
    expect(within(mySection).getAllByText('发布失败').length).toBeGreaterThanOrEqual(1);
    expect(within(mySection).getByText('远端写入超时')).toBeInTheDocument();
  });

  it('gates admin review entry, prevents self-review, enforces return reason, and handles publish retry / failure', async () => {
    // Non-admin visiting ?view=review directly gets insufficient permission alert and no review API call
    mount('/labs/topics/scion?view=review');
    expect(await screen.findByText('权限不足')).toBeInTheDocument();
    expect(topicsApi.reviewWorks).not.toHaveBeenCalled();

    // Switch to admin
    const ownPendingWork: TopicWork = {
      topicKey: 'scion',
      workId: WORK_MINE_ID,
      version: 1,
      title: '管理员自己的稿件',
      byline: '审核员',
      scenes: [{ heading: '自审测试', text: '不应该被自己审核' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'pending',
    };
    const otherPendingWork: TopicWork = {
      topicKey: 'scion',
      workId: WORK_PENDING_ID,
      version: 1,
      title: '待审社区稿件',
      byline: '作者甲',
      scenes: [{ heading: '要点', text: '正文内容' }],
      allowRemix: true,
      questionNumbers: [112],
      status: 'pending',
    };
    const retryableFailedWork: TopicWork = {
      topicKey: 'scion',
      workId: WORK_FAILED_ID,
      version: 2,
      title: '待重试发布稿件',
      byline: '作者乙',
      scenes: [{ heading: '说明', text: '上次发布失败，等待重试' }],
      allowRemix: false,
      questionNumbers: [],
      status: 'failed',
      reviewNote: '上次写入超时',
    };
    vi.mocked(topicsApi.myWorks).mockResolvedValue([ownPendingWork]);
    vi.mocked(topicsApi.reviewWorks).mockResolvedValue([
      ownPendingWork,
      otherPendingWork,
      retryableFailedWork,
    ]);
    vi.mocked(topicsApi.reviewWork)
      .mockResolvedValueOnce({ ...otherPendingWork, status: 'returned', reviewNote: '请补充前置条件' })
      .mockResolvedValueOnce({ ...retryableFailedWork, status: 'failed', reviewNote: '存储服务暂不可用' });

    act(() => useAuthStore.setState({ user: adminUser }));

    expect(await screen.findByText('Scion · 作品审核台')).toBeInTheDocument();
    expect(await screen.findByText('不能审核自己提交的作品，请由其他管理员进行审核。')).toBeInTheDocument();

    // Return without reason is blocked client-side
    const otherCard = screen.getByText('待审社区稿件').closest('article')!;
    fireEvent.click(within(otherCard).getByRole('button', { name: '退回修改' }));
    expect(within(otherCard).getByRole('alert')).toHaveTextContent('退回作品必须填写原因');
    expect(topicsApi.reviewWork).not.toHaveBeenCalled();

    // Return with reason succeeds
    fireEvent.change(within(otherCard).getByLabelText(/审核意见/), { target: { value: '请补充前置条件' } });
    fireEvent.click(within(otherCard).getByRole('button', { name: '退回修改' }));
    await waitFor(() =>
      expect(topicsApi.reviewWork).toHaveBeenCalledWith('scion', WORK_PENDING_ID, {
        version: 1,
        decision: 'return',
        note: '请补充前置条件',
      }),
    );

    // Retry publish on failed work; if server returns status='failed', clearly distinguishes publish failure
    const failedCard = screen.getByText('待重试发布稿件').closest('article')!;
    fireEvent.click(within(failedCard).getByRole('button', { name: '重试发布' }));
    await waitFor(() =>
      expect(topicsApi.reviewWork).toHaveBeenCalledWith('scion', WORK_FAILED_ID, {
        version: 2,
        decision: 'publish',
        note: '',
      }),
    );
    expect(await within(failedCard).findByText(/发布失败：《待重试发布稿件》v2/)).toBeInTheDocument();

    // Switching back to student revokes review view immediately
    act(() => useAuthStore.setState({ user: studentUser }));
    expect(await screen.findByText('权限不足')).toBeInTheDocument();
  });

  it('supports free-standing sharing with multiple scenes and multiple distinct works under the same topic', async () => {
    vi.mocked(topicsApi.submitWork).mockImplementation(async (_key, body) => ({
      topicKey: 'scion',
      workId: body.workId,
      version: 1,
      title: body.title,
      byline: body.byline,
      scenes: body.scenes,
      allowRemix: body.allowRemix,
      questionNumbers: body.questionNumbers,
      status: 'pending',
    }));

    mount();
    fireEvent.click(await screen.findByRole('button', { name: '投稿新作品' }));

    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '独立作品一' } });
    fireEvent.change(screen.getByLabelText('场景标题（第 1 页）'), { target: { value: '页一' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 1 页）'), { target: { value: '不关联问题，自由分享。' } });
    fireEvent.click(screen.getByRole('button', { name: '添加场景页' }));
    fireEvent.change(screen.getByLabelText('场景标题（第 2 页）'), { target: { value: '页二' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 2 页）'), { target: { value: '第二页纯文本内容。' } });

    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    const previewReader = screen.getByRole('region', { name: '投稿内容场景预览' });
    expect(within(previewReader).getByText('第 1 / 2 页')).toBeInTheDocument();
    fireEvent.click(within(previewReader).getByRole('button', { name: '下一页' }));
    expect(within(previewReader).getByText('页二')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));
    expect(await screen.findByText('未关联问题（独立分享）')).toBeInTheDocument();

    // Start a second distinct work under the same topic
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: '投稿新作品' }));
    fireEvent.change(screen.getByLabelText('作品标题'), { target: { value: '独立作品二' } });
    fireEvent.change(screen.getByLabelText('场景标题（第 1 页）'), { target: { value: '另一视角' } });
    fireEvent.change(screen.getByLabelText('场景正文（第 1 页）'), { target: { value: '同题下的第二部独立作品。' } });
    fireEvent.click(screen.getByRole('button', { name: '预览投稿内容' }));
    fireEvent.click(screen.getByRole('checkbox', { name: /确认公开投稿/ }));
    fireEvent.click(screen.getByRole('button', { name: '确认公开投稿' }));

    await waitFor(() => expect(topicsApi.submitWork).toHaveBeenCalledTimes(2));
    const [firstCall, secondCall] = vi.mocked(topicsApi.submitWork).mock.calls;
    expect(firstCall[1].questionNumbers).toEqual([]);
    expect(firstCall[1].scenes).toHaveLength(2);
    expect(secondCall[1].workId).not.toBe(firstCall[1].workId);
    expect(secondCall[1].baseVersion).toBe(0);
    expect(topicsApi.create).not.toHaveBeenCalled();
  });

  it('handles empty/error states on works list and lets admin open review entry from topic header to publish', async () => {
    useAuthStore.setState({ user: adminUser });
    vi.mocked(topicsApi.works)
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce([]);
    const pendingWork: TopicWork = {
      topicKey: 'scion',
      workId: WORK_PENDING_ID,
      version: 1,
      title: '可批准发布的作品',
      byline: '作者丙',
      scenes: [{ heading: '概览', text: '准备公开发布' }],
      allowRemix: true,
      questionNumbers: [],
      status: 'pending',
    };
    vi.mocked(topicsApi.reviewWorks).mockResolvedValue([pendingWork]);
    vi.mocked(topicsApi.reviewWork).mockResolvedValue({ ...pendingWork, status: 'published' });

    mount();
    const retryBtn = await screen.findByRole('button', { name: '作品加载失败，重试' });
    fireEvent.click(retryBtn);
    expect(await screen.findByText(/还没有已发布的作品/)).toBeInTheDocument();

    // Admin enters independent review workspace via dedicated button
    fireEvent.click(screen.getByRole('button', { name: '管理员审核入口' }));
    expect(await screen.findByText('Scion · 作品审核台')).toBeInTheDocument();

    const card = (await screen.findByText('可批准发布的作品')).closest('article')!;
    fireEvent.click(within(card).getByRole('button', { name: '批准发布' }));
    await waitFor(() =>
      expect(topicsApi.reviewWork).toHaveBeenCalledWith('scion', WORK_PENDING_ID, {
        version: 1,
        decision: 'publish',
        note: '',
      }),
    );
    expect(await screen.findByText(/已发布《可批准发布的作品》v1/)).toBeInTheDocument();
  });

  it('calls GET /api/v1/site/topics/:key/works/help via topicsApi.myHelpfulWorks', async () => {
    const actual = await vi.importActual<typeof import('../../lib/topicsApi')>('../../lib/topicsApi');
    const getSpy = vi.spyOn(api, 'get').mockResolvedValueOnce({
      data: [{ workId: WORK_A_ID, version: 2 }],
    });
    const res = await actual.topicsApi.myHelpfulWorks('scion/dev');
    expect(getSpy).toHaveBeenCalledWith('/api/v1/site/topics/scion%2Fdev/works/help', { timeout: 15_000 });
    expect(res).toEqual([{ workId: WORK_A_ID, version: 2 }]);
    getSpy.mockRestore();
  });
});
