import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { auditLogsApi, type AuditLogEntry } from '../../lib/auditLogsApi';
import { AdminAuditLogsPage } from './AdminAuditLogsPage';

vi.mock('../../lib/auditLogsApi', () => ({ auditLogsApi: { list: vi.fn() } }));

const action = 'HACKATHON_REGISTRATION_CREATE';
const log: AuditLogEntry = {
  id: 'entry', action, entity: 'hackathon_registration', entityId: 'registration-id',
  userId: 'user-id', createdAt: '2026-01-01T00:00:00Z', ipAddress: null, userAgent: null,
  details: {
    hackathonId: 'activity', usedInviteToken: true, inviteNotice: '长'.repeat(500) + '结束',
    nested: [{ access_token: 'private-value', email: 'test@example.test' }],
  },
};

function setup() {
  vi.mocked(auditLogsApi.list).mockImplementation(async ({ page = 1 } = {}) => ({
    page, total: 21, limit: 20,
    data: page === 1 ? [{ ...log, userId: null, details: null }] : [log],
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AdminAuditLogsPage /></QueryClientProvider>);
}

afterEach(() => { vi.resetAllMocks(); });

it('查看完整动作和长详情，预览与全文都遮蔽敏感字段，关闭后保留筛选、页码与焦点', async () => {
  setup();
  const filter = screen.getByLabelText('按 action 过滤');
  fireEvent.change(filter, { target: { value: action } });
  fireEvent.click(await screen.findByText('下一页'));
  await screen.findByText(/结束/);
  expect(document.body).not.toHaveTextContent(/private-value|test@example.test/);
  const trigger = screen.getByRole('button', { name: /查看详情/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole('dialog', { name: '审计详情' });
  expect(within(dialog).getByText(action)).toBeVisible();
  expect(dialog).toHaveTextContent('黑客松报名');
  expect(dialog).toHaveTextContent('registration-id');
  expect(dialog).toHaveTextContent(/"usedInviteToken": true/);
  expect(dialog).toHaveTextContent('结束');
  expect(dialog).not.toHaveTextContent(/private-value|test@example.test/);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(trigger).toHaveFocus();
  expect(filter).toHaveValue(action);
  expect(screen.getByText('下一页')).toBeDisabled();
  expect(auditLogsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, action }));
});

it('系统操作没有附加数据时仍可查看完整动作和实体', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: /查看详情/ }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('system');
  expect(dialog).toHaveTextContent('暂无详情');
  fireEvent.click(within(dialog).getByRole('button', { name: '关闭' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
