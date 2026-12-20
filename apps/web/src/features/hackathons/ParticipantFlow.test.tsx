/**
 * ParticipantFlow — 参赛者流程测试
 * 关注:
 *   - RegistrationForm: 各字段类型渲染 / 必填与长度校验 / 报名 payload / 文件上传
 *   - SubmissionSection: 活动开始后可新建作品 / 未开始与截止后不可编辑
 *
 * 参赛区入口的可见性门禁(仅报名审核通过可见)见 HackathonDetailPage.test.tsx。
 */
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HackathonFormField } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { uploadsApi } from '../../lib/uploadsApi';
import { useAuthStore } from '../../stores/authStore';
import { RegistrationForm } from './RegistrationFlow';
import { SubmissionSection } from './SubmissionSection';

vi.mock('../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    register: vi.fn(),
    cancelRegistration: vi.fn(),
    getMyRegistration: vi.fn(),
    getMySubmissions: vi.fn(),
    createSubmission: vi.fn(),
    updateSubmission: vi.fn(),
    getSubmissionAttachmentUrl: vi.fn(),
    getRegistrationAttachmentUrl: vi.fn(),
  },
}));

vi.mock('../../lib/uploadsApi', () => ({
  uploadsApi: { upload: vi.fn() },
}));

const USER = { id: 'u1', email: 'u1@test.dev', name: 'User One', role: 'student' as const };
const FUTURE = '2099-01-01T00:00:00Z';
const PAST = '2020-01-01T00:00:00Z';

const FIELDS: HackathonFormField[] = [
  { id: 'name', label: '姓名', type: 'text', required: true, placeholder: '你的名字' },
  { id: 'bio', label: '简介', type: 'textarea', required: false, maxLength: 100 },
  { id: 'track', label: '赛道', type: 'select', required: true, options: ['AI', 'Web'] },
  { id: 'skills', label: '技能', type: 'multiselect', required: true, options: ['JS', 'Go'] },
  { id: 'age', label: '年龄', type: 'number', required: false },
  { id: 'repo', label: '仓库', type: 'url', required: false },
];

function renderWithProviders(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <ToastProvider>
      <QueryClientProvider client={client}>{ui}</QueryClientProvider>
    </ToastProvider>,
  );
}

function submitRegistration() {
  fireEvent.submit(screen.getByRole('button', { name: '提交报名' }).closest('form')!);
}

beforeEach(() => {
  vi.resetAllMocks();
  useAuthStore.setState({ user: USER });
  vi.mocked(hackathonsApi.register).mockResolvedValue({} as never);
  vi.mocked(hackathonsApi.getMyRegistration).mockResolvedValue(null);
  vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([] as never);
});

describe('RegistrationForm', () => {
  it('按字段类型渲染 text/textarea/select/multiselect/number/url', () => {
    renderWithProviders(<RegistrationForm hackathonId="h1" fields={FIELDS} onSuccess={vi.fn()} />);

    expect(screen.getByLabelText(/姓名/)).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText(/姓名/)).toHaveAttribute('placeholder', '你的名字');
    expect(screen.getByLabelText(/简介/).tagName).toBe('TEXTAREA');
    expect(screen.getByLabelText(/赛道/).tagName).toBe('SELECT');
    expect(screen.getByRole('checkbox', { name: 'JS' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Go' })).toBeInTheDocument();
    expect(screen.getByLabelText(/年龄/)).toHaveAttribute('type', 'number');
    expect(screen.getByLabelText(/仓库/)).toHaveAttribute('type', 'url');
  });

  it('空表单提交时展示必填错误且不调用报名接口', () => {
    renderWithProviders(<RegistrationForm hackathonId="h1" fields={FIELDS} onSuccess={vi.fn()} />);

    submitRegistration();

    const alerts = screen.getAllByRole('alert').map((node) => node.textContent);
    expect(alerts).toEqual(expect.arrayContaining(['请填写姓名', '请填写赛道', '请填写技能']));
    expect(hackathonsApi.register).not.toHaveBeenCalled();
  });

  it('invalid contact stays in the form and does not submit', () => {
    renderWithProviders(<RegistrationForm hackathonId="h1" fields={[{ id: 'contact', label: '联系方式', type: 'text', required: true }]} onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/联系方式/), { target: { value: '123' } });
    submitRegistration();
    expect(screen.getByRole('alert')).toHaveTextContent('请填写有效手机号或微信号');
    expect(hackathonsApi.register).not.toHaveBeenCalled();
  });

  it('超过 maxLength 时展示长度错误', () => {
    const fields: HackathonFormField[] = [
      { id: 'bio', label: '简介', type: 'textarea', required: false, maxLength: 5 },
    ];
    renderWithProviders(<RegistrationForm hackathonId="h1" fields={fields} onSuccess={vi.fn()} />);

    fireEvent.change(screen.getByLabelText(/简介/), { target: { value: '1234567' } });
    submitRegistration();

    expect(screen.getByRole('alert')).toHaveTextContent('最多输入 5 个字符');
    expect(hackathonsApi.register).not.toHaveBeenCalled();
  });

  it('提交时把填写的答案原样传给 register(id, { answers })', async () => {
    const onSuccess = vi.fn();
    renderWithProviders(<RegistrationForm hackathonId="h1" fields={FIELDS} onSuccess={onSuccess} />);

    fireEvent.change(screen.getByLabelText(/姓名/), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText(/简介/), { target: { value: 'build things' } });
    fireEvent.change(screen.getByLabelText(/赛道/), { target: { value: 'AI' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'JS' }));
    fireEvent.change(screen.getByLabelText(/年龄/), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText(/仓库/), { target: { value: 'https://example.com' } });

    submitRegistration();

    await waitFor(() =>
      expect(hackathonsApi.register).toHaveBeenCalledWith('h1', {
        answers: {
          name: 'Alice',
          bio: 'build things',
          track: 'AI',
          skills: ['JS'],
          age: 3,
          repo: 'https://example.com',
        },
      }),
    );
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it('旧必填文件题不显示上传入口，草稿附件不会重新提交', async () => {
    const fields: HackathonFormField[] = [{ id: 'resume', label: '简历', type: 'file', required: true }];
    const { container } = renderWithProviders(<RegistrationForm hackathonId="h1" fields={fields} initialPrefill={{ resume: { key: 'old', name: 'cv.pdf', size: 5, mimeType: 'application/pdf' } }} onSuccess={vi.fn()} />);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(/上传文件/)).not.toBeInTheDocument();
    submitRegistration();
    await waitFor(() => expect(hackathonsApi.register).toHaveBeenCalledWith('h1', { answers: {} }));
    expect(uploadsApi.upload).not.toHaveBeenCalled();
  });

  it('canvas 模式支持单选胶囊、实时必填进度、自动预填与本地草稿恢复', async () => {
    const onSuccess = vi.fn();
    renderWithProviders(
      <RegistrationForm
        hackathonId="h-canvas"
        fields={FIELDS}
        variant="canvas"
        enableDraft
        initialPrefill={{ name: '林深', track: 'AI' }}
        onSuccess={onSuccess}
      />,
    );

    expect(screen.getByText(/已按资料预填/)).toBeInTheDocument();
    expect(screen.getByText(/填写进度：2 \/ 3 项必填/)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'AI' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('radio', { name: 'Web' }));
    expect(screen.getByRole('radio', { name: 'Web' })).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('checkbox', { name: 'JS' }));
    expect(screen.getByText(/已就绪（3 \/ 3 项必填已完成）/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/简介/), { target: { value: 'MCP demo' } });
    expect(screen.getByText('8 / 100')).toBeInTheDocument();

    submitRegistration();
    await waitFor(() =>
      expect(hackathonsApi.register).toHaveBeenCalledWith('h-canvas', {
        answers: expect.objectContaining({
          name: '林深',
          track: 'Web',
          skills: ['JS'],
          bio: 'MCP demo',
        }),
      }),
    );
    expect(localStorage.getItem('sp_hackathon_reg_draft_h-canvas')).toBeNull();
  });
});

describe('SubmissionSection', () => {
  it('活动开始后新建参赛作品并保存标题与介绍', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({} as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    expect(await screen.findByText('还没有参赛作品。')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));

    fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: 'Demo' } });
    fireEvent.change(screen.getByLabelText(/作品介绍/), { target: { value: 'A small demo' } });
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));

    await waitFor(() =>
      expect(hackathonsApi.createSubmission).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ title: 'Demo', description: 'A small demo' }),
      ),
    );
    expect(await screen.findByText('草稿已保存')).toBeInTheDocument();
  });

  it('截止后作品为只读，不显示新建/编辑/提交按钮', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([
      {
        id: 's1',
        hackathonId: 'h1',
        title: 'Existing Draft',
        description: 'desc',
        status: 'draft',
        createdAt: PAST,
        updatedAt: PAST,
      },
    ] as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={PAST} />);

    expect(await screen.findByText('Existing Draft')).toBeInTheDocument();
    expect(screen.getByText('提交已截止，作品现为只读状态。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /新建作品/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /编辑/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /提交作品/ })).toBeNull();
  });

  it('新建作品按个人制提交，不携带 teamId', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({} as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    expect(await screen.findByText('还没有参赛作品。')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));
    fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: 'Solo Demo' } });
    fireEvent.change(screen.getByLabelText(/作品介绍/), { target: { value: 'Solo desc' } });
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));

    await waitFor(() =>
      expect(hackathonsApi.createSubmission).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ title: 'Solo Demo', description: 'Solo desc' }),
      ),
    );
    const payload = vi.mocked(hackathonsApi.createSubmission).mock.calls[0][1] as unknown as Record<string, unknown>;
    expect(payload).not.toHaveProperty('teamId');
  });

  it('评审中与获奖状态展示对应中文徽章并隐藏编辑按钮', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([
      {
        id: 's1',
        hackathonId: 'h1',
        title: 'Under Review Work',
        description: 'desc 1',
        status: 'under_review',
        createdAt: PAST,
        updatedAt: PAST,
      },
      {
        id: 's2',
        hackathonId: 'h1',
        title: 'Winning Work',
        description: 'desc 2',
        status: 'winner',
        createdAt: PAST,
        updatedAt: PAST,
      },
    ] as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);

    expect(await screen.findByText('Under Review Work')).toBeInTheDocument();
    expect(screen.getByText('Winning Work')).toBeInTheDocument();
    expect(screen.getByText('评审中')).toBeInTheDocument();
    expect(screen.getByText('获奖')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /编辑/ })).toBeNull();
  });
});

describe('submission configuration and explicit submission', () => {
  const config = { enabled: true, fields: {
    demoUrl: { enabled: true, required: true },
    repoUrl: { enabled: false, required: false },
    videoUrl: { enabled: false, required: false },
    attachments: { enabled: false, required: false },
  } };
  async function openEditor() {
    await screen.findByText('还没有参赛作品。');
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));
    fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: 'Demo' } });
    fireEvent.change(screen.getByLabelText(/作品介绍/), { target: { value: 'Description' } });
  }
  it('hides disabled fields and saves a draft without submission-only requirements', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({ id: 's1', status: 'draft' } as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={config} />);
    await openEditor();
    expect(screen.queryByLabelText(/代码仓库/)).toBeNull();
    expect(screen.queryByLabelText(/视频地址/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    await waitFor(() => expect(hackathonsApi.createSubmission).toHaveBeenCalledWith('h1', expect.objectContaining({ status: 'draft' })));
    expect(hackathonsApi.updateSubmission).not.toHaveBeenCalled();
  });
  it('validates required URLs then creates a submitted work in one request', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({ id: 's1', status: 'submitted' } as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={config} />);
    await openEditor();
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    expect(screen.getByRole('alert')).toHaveTextContent('请填写演示地址');
    fireEvent.change(screen.getByLabelText(/演示地址/), { target: { value: 'example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    expect(screen.getByRole('alert')).toHaveTextContent('须为完整的');
    fireEvent.change(screen.getByLabelText(/演示地址/), { target: { value: 'https://example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    await waitFor(() => expect(hackathonsApi.createSubmission).toHaveBeenCalledWith('h1', expect.objectContaining({ status: 'submitted', demoUrl: 'https://example.com' })));
    expect(hackathonsApi.updateSubmission).not.toHaveBeenCalled();
  });
  it('keeps form content after a rejected submission and retries the same draft id', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([{
      id: 'draft-1', title: 'Existing', description: 'Existing description', status: 'draft',
    }] as never);
    vi.mocked(hackathonsApi.updateSubmission).mockRejectedValueOnce(new Error('连接失败')).mockResolvedValueOnce({ id: 'draft-1' } as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);
    fireEvent.click(await screen.findByRole('button', { name: '继续编辑并提交' }));
    fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: 'Updated' } });
    fireEvent.click(screen.getAllByRole('button', { name: '提交作品' }).at(-1)!);
    await waitFor(() => expect(hackathonsApi.updateSubmission).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText(/作品标题/)).toHaveValue('Updated');
    await waitFor(() => expect(screen.getAllByRole('button', { name: '提交作品' }).at(-1)).toBeEnabled());
    fireEvent.click(screen.getAllByRole('button', { name: '提交作品' }).at(-1)!);
    await waitFor(() => expect(hackathonsApi.updateSubmission).toHaveBeenCalledTimes(2));
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();
  });
  it('keeps existing work readable when submissions are disabled', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([{ id: 's1', title: 'Existing', description: 'Description', status: 'draft' }] as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={{ ...config, enabled: false }} />);
    expect(await screen.findByText('Existing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /新建作品|编辑|提交作品/ })).toBeNull();
    expect(screen.getByText('作品提交已关闭，已有作品可继续查看。')).toBeInTheDocument();
  });
});

it('clears an existing optional URL explicitly instead of leaving the saved URL unchanged', async () => {
  vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([{
    id: 'draft-url', title: 'Demo', description: 'Description', status: 'draft', demoUrl: 'https://old.example.com',
  }] as never);
  vi.mocked(hackathonsApi.updateSubmission).mockResolvedValue({ id: 'draft-url', status: 'draft' } as never);
  renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);
  fireEvent.click(await screen.findByRole('button', { name: '继续编辑并提交' }));
  fireEvent.change(screen.getByLabelText(/演示地址/), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
  await waitFor(() => expect(hackathonsApi.updateSubmission).toHaveBeenCalledWith('h1', 'draft-url', expect.objectContaining({
    demoUrl: null, status: 'draft',
  })));
});

describe('explainer import in the new work form', () => {
  function explainerFile(value: unknown) {
    const source = JSON.stringify(value);
    const file = new File([source], 'deck.json', { type: 'application/json' });
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => new TextEncoder().encode(source).buffer,
    });
    return file;
  }

  it('导入只写入本地表单，用户手动另存草稿后才提交，且不携带组队与附件字段', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({} as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);
    await screen.findByText('还没有参赛作品。');
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));

    fireEvent.change(screen.getByLabelText('选择讲解文件'), {
      target: {
        files: [explainerFile({
          format: 'og-explainer/1',
          title: '导入的讲解',
          scenes: [{ heading: '场景一', text: '讲解正文 https://example.com' }],
        })],
      },
    });
    await screen.findByText('本机预览 · 尚未写入表单');
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: /拥有将其用作参赛材料的权利/ }));
    fireEvent.click(screen.getByRole('button', { name: '导入到表单' }));
    expect(screen.getByLabelText(/作品标题/)).toHaveValue('导入的讲解');
    expect((screen.getByLabelText(/作品介绍/) as HTMLTextAreaElement).value).toContain('```text');
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    await waitFor(() =>
      expect(hackathonsApi.createSubmission).toHaveBeenCalledWith(
        'h1',
        expect.objectContaining({ title: '导入的讲解', status: 'draft' }),
      ),
    );
    const payload = vi.mocked(hackathonsApi.createSubmission).mock.calls[0][1];
    expect(payload.description).toContain('讲解正文');
    expect(payload).not.toHaveProperty('teamId');
    expect(payload).not.toHaveProperty('attachments');
  });

  it('编辑已有作品时不显示讲解导入入口', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([
      { id: 's1', title: '草稿', description: 'desc', status: 'draft' },
    ] as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);
    fireEvent.click(await screen.findByRole('button', { name: '继续编辑并提交' }));
    expect(screen.queryByRole('button', { name: '导入讲解' })).toBeNull();
    expect(screen.queryByLabelText('选择讲解文件')).toBeNull();
  });
});

describe('submission materials use shared links', () => {
  const config = { enabled: true, fields: {
    demoUrl: { enabled: false, required: false }, repoUrl: { enabled: false, required: false },
    videoUrl: { enabled: true, required: false }, attachments: { enabled: true, required: true },
  } };
  async function openEditor() {
    await screen.findByText('还没有参赛作品。');
    fireEvent.click(screen.getByRole('button', { name: /新建作品/ }));
    fireEvent.change(screen.getByLabelText(/作品标题/), { target: { value: '网盘作品' } });
    fireEvent.change(screen.getByLabelText(/作品介绍/), { target: { value: '网盘资料说明' } });
  }
  it('requires a valid shared link on submission and sends an access code without files', async () => {
    vi.mocked(hackathonsApi.createSubmission).mockResolvedValue({ id: 's1', status: 'submitted' } as never);
    const { container } = renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={config} />);
    await openEditor();
    // File pickers only read local documents into the form, never attachments.
    const docPicker = container.querySelector('input[accept=".docx,.md,.txt"]');
    const explainerPicker = container.querySelector('input[accept=".json,application/json"]');
    expect(docPicker).not.toBeNull();
    expect(explainerPicker).not.toBeNull();
    expect(docPicker).not.toHaveAttribute('name');
    expect(explainerPicker).not.toHaveAttribute('name');
    expect(screen.queryByRole('button', {name:'上传图片'})).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    expect(screen.getByRole('alert')).toHaveTextContent('请填写网盘共享链接');
    fireEvent.change(screen.getByLabelText(/网盘共享链接/), { target: { value: 'ftp://example.com' } });
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    expect(screen.getByRole('alert')).toHaveTextContent('须为完整的 http:// 或 https:// 链接');
    fireEvent.change(screen.getByLabelText(/网盘共享链接/), { target: { value: 'https://drive.example.com/share' } });
    fireEvent.change(screen.getByLabelText(/提取码/), { target: { value: 'a1b2' } });
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    await waitFor(() => expect(hackathonsApi.createSubmission).toHaveBeenCalledWith('h1', expect.objectContaining({
      materialsUrl: 'https://drive.example.com/share', materialsAccessCode: 'a1b2', status: 'submitted',
    })));
    expect(vi.mocked(hackathonsApi.createSubmission).mock.calls[0][1]).not.toHaveProperty('attachments');
    expect(uploadsApi.upload).not.toHaveBeenCalled();
  });
  it('rejects an access code longer than 100 characters', async () => {
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={config} />);
    await openEditor();
    fireEvent.change(screen.getByLabelText(/提取码/), { target: { value: 'a'.repeat(101) } });
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }));
    expect(screen.getByRole('alert')).toHaveTextContent('提取码最多填写 100 个字符');
    expect(hackathonsApi.createSubmission).not.toHaveBeenCalled();
  });
  it('accepts existing attachments without replacing them when editing a historical draft', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([{
      id: 'old', title: '历史作品', description: '旧资料', status: 'draft',
      attachments: [{ key: 'old-key', name: '旧材料.pdf', size: 12, mimeType: 'application/pdf' }],
    }] as never);
    vi.mocked(hackathonsApi.updateSubmission).mockResolvedValue({ id: 'old', status: 'submitted' } as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} submissionConfig={config} />);
    fireEvent.click(await screen.findByRole('button', { name: '继续编辑并提交' }));
    expect(screen.getByRole('button', { name: '下载 旧材料.pdf' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '提交作品' }));
    await waitFor(() => expect(hackathonsApi.updateSubmission).toHaveBeenCalledWith('h1', 'old', expect.objectContaining({ status: 'submitted' })));
    expect(vi.mocked(hackathonsApi.updateSubmission).mock.calls[0][2]).not.toHaveProperty('attachments');
  });
  it('shows a submitted materials link and its access code on the work card', async () => {
    vi.mocked(hackathonsApi.getMySubmissions).mockResolvedValue([{
      id: 'shared', title: '共享作品', description: '资料', status: 'submitted',
      materialsUrl: 'https://drive.example.com/share', materialsAccessCode: '1234',
    }] as never);
    renderWithProviders(<SubmissionSection hackathonId="h1" deadline={FUTURE} />);
    expect(await screen.findByRole('link', { name: '网盘资料' })).toHaveAttribute('href', 'https://drive.example.com/share');
    expect(screen.getByText('1234')).toBeInTheDocument();
  });
});

describe('system recommendation code', () => {
  beforeEach(() => localStorage.clear());

  it('submits a manually entered code separately from custom answers and preserves it on failure', async () => {
    vi.mocked(hackathonsApi.register).mockRejectedValue(new Error('推荐码无效'));
    renderWithProviders(<RegistrationForm hackathonId="manual-code" fields={[]} onSuccess={vi.fn()} allowInvitations enableDraft />);
    fireEvent.change(screen.getByLabelText(/推荐码（选填）/), { target: { value: ' friend-token ' } });
    submitRegistration();
    await waitFor(() => expect(hackathonsApi.register).toHaveBeenCalledWith('manual-code', {
      answers: {}, inviteToken: 'friend-token',
    }));
    expect(screen.getByLabelText(/推荐码（选填）/)).toHaveValue(' friend-token ');
    expect(localStorage.getItem('sp_hackathon_reg_draft_manual-code:u1:recommendation')).toBe(' friend-token ');
  });

  it('prefills the link token ahead of a saved code and clears the recommendation draft on success', async () => {
    localStorage.setItem('sp_hackathon_reg_draft_link-code:u1:recommendation', 'saved-token');
    const onSuccess = vi.fn();
    renderWithProviders(<RegistrationForm hackathonId="link-code" fields={[]} onSuccess={onSuccess}
      allowInvitations inviteToken="link-token" enableDraft />);
    expect(screen.getByLabelText(/推荐码（选填）/)).toHaveValue('link-token');
    submitRegistration();
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(hackathonsApi.register).toHaveBeenCalledWith('link-code', { answers: {}, inviteToken: 'link-token' });
    expect(localStorage.getItem('sp_hackathon_reg_draft_link-code:u1:recommendation')).toBeNull();
  });

  it('restores a recommendation only for the same user and activity', () => {
    localStorage.setItem('sp_hackathon_reg_draft_h1:u1:recommendation', 'saved-token');
    const first = renderWithProviders(<RegistrationForm hackathonId="h1" fields={[]} onSuccess={vi.fn()} allowInvitations enableDraft />);
    expect(screen.getByLabelText(/推荐码（选填）/)).toHaveValue('saved-token');
    first.unmount();
    useAuthStore.setState({ user: { ...USER, id: 'another-user' } });
    const second = renderWithProviders(<RegistrationForm hackathonId="h1" fields={[]} onSuccess={vi.fn()} allowInvitations enableDraft />);
    expect(screen.getByLabelText(/推荐码（选填）/)).toHaveValue('');
    second.unmount();
    useAuthStore.setState({ user: USER });
    renderWithProviders(<RegistrationForm hackathonId="h2" fields={[]} onSuccess={vi.fn()} allowInvitations enableDraft />);
    expect(screen.getByLabelText(/推荐码（选填）/)).toHaveValue('');
  });

  it('hides the system field and omits the invitation when invitations are disabled', async () => {
    renderWithProviders(<RegistrationForm hackathonId="disabled" fields={[]} onSuccess={vi.fn()} inviteToken="token" />);
    expect(screen.queryByLabelText(/推荐码（选填）/)).toBeNull();
    submitRegistration();
    await waitFor(() => expect(hackathonsApi.register).toHaveBeenCalledWith('disabled', { answers: {} }));
  });
});
