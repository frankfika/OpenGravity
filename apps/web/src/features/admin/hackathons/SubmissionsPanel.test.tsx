import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../components/auth/Toast';
import { SubmissionsPanel } from './SubmissionsPanel';
import { hackathonsApi } from '../../../lib/hackathonsApi';
import type { Submission } from '@secondplanet/shared-types';

vi.mock('../../../lib/hackathonsApi', () => ({
  hackathonsApi: {
    listSubmissions: vi.fn(),
    judgeSubmission: vi.fn(),
    getSubmissionAttachmentUrl: vi.fn(),
  },
}));

const submission: Submission = {
  id: 's1',
  hackathonId: 'h1',
  title: '作品 A',
  description: '一个 AI Agent Demo',
  status: 'submitted',
  score: null,
  feedback: null,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

function mockItems(items: Submission[]) {
  vi.mocked(hackathonsApi.listSubmissions).mockResolvedValue({ items, total: items.length });
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SubmissionsPanel hackathonId="h1" />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('SubmissionsPanel — 作品评审', () => {
  beforeEach(() => {
    vi.mocked(hackathonsApi.listSubmissions).mockReset();
    vi.mocked(hackathonsApi.judgeSubmission).mockReset();
  });

  it('列出作品并把评分提交到评审接口', async () => {
    mockItems([submission]);
    vi.mocked(hackathonsApi.judgeSubmission).mockResolvedValue({ ...submission, score: 88, status: 'under_review' });

    renderPanel();

    expect(await screen.findByText('作品 A')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '评审' }));
    fireEvent.change(screen.getByLabelText(/评分/), { target: { value: '88' } });
    fireEvent.change(screen.getByLabelText('评语'), { target: { value: '完成度高' } });
    fireEvent.click(screen.getByRole('button', { name: '提交评审' }));

    // 二次确认后才真正提交
    expect(hackathonsApi.judgeSubmission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '确认提交' }));

    await waitFor(() =>
      expect(hackathonsApi.judgeSubmission).toHaveBeenCalledWith('h1', 's1', {
        score: 88,
        feedback: '完成度高',
        status: 'under_review',
      }),
    );
  });

  it('作品列表加载失败时给出重试入口', async () => {
    vi.mocked(hackathonsApi.listSubmissions).mockRejectedValue(new Error('boom'));

    renderPanel();

    expect(await screen.findByText('作品加载失败')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument();
  });
  it('展开完整作品信息、外链、评语并使用签名地址下载附件', async () => {
    mockItems([{
      ...submission,
      description: '第一段完整介绍\n第二段完整介绍',
      demoUrl: 'https://example.com/demo',
      repoUrl: 'https://example.com/repo',
      videoUrl: 'https://example.com/video',
      feedback: '详细评语第一行\n详细评语第二行',
      submittedAt: '2026-10-01T00:00:00Z',
      attachments: [{ key: 'private/file.pdf', name: '方案.pdf', size: 10, mimeType: 'application/pdf' }],
      user: { id: 'u1', name: '张同学' },
    } as Submission]);
    vi.mocked(hackathonsApi.getSubmissionAttachmentUrl).mockResolvedValue({ downloadUrl: 'https://example.com/signed-file' });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '查看作品' }));
    expect(screen.getByText('第一段完整介绍 第二段完整介绍')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://example.com/repo' })).toHaveAttribute('href', 'https://example.com/repo');
    expect(screen.getByRole('region', { name: '作品详情 · 作品 A' })).toHaveTextContent('详细评语第二行');
    fireEvent.click(screen.getByRole('button', { name: '方案.pdf' }));
    await waitFor(() => expect(hackathonsApi.getSubmissionAttachmentUrl).toHaveBeenCalledWith('h1', 's1', 0));
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('草稿明确标记未提交，可查看但不允许评审', async () => {
    mockItems([{ ...submission, status: 'draft' }]);
    renderPanel();
    expect(await screen.findByText('草稿 · 未提交')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看作品' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '评审' })).toBeNull();
  });

  it('shows a safe external material link and readable access code alongside historical attachments', async () => {
    mockItems([{
      ...submission,
      materialsUrl: 'https://pan.example.com/share/project',
      materialsAccessCode: 'aB19',
      attachments: [{ key: 'old.pdf', name: '旧材料.pdf', size: 10, mimeType: 'application/pdf' }],
    }]);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '查看作品' }));
    const link = screen.getByRole('link', { name: '打开网盘下载' });
    expect(link).toHaveAttribute('href', 'https://pan.example.com/share/project');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('aB19')).toBeInTheDocument();
    expect(screen.getByText('历史附件')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '旧材料.pdf' })).toBeInTheDocument();
  });

  it('does not turn an unsafe material URL into a clickable link', async () => {
    mockItems([{ ...submission, materialsUrl: 'javascript:alert(1)' }]);
    renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: '查看作品' }));
    expect(screen.queryByRole('link', { name: '打开网盘下载' })).not.toBeInTheDocument();
    expect(screen.getByText('链接格式无效：javascript:alert(1)')).toBeInTheDocument();
  });

});
