import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { DISCOVERY_KEY, type DiscoveryEntry } from '@secondplanet/shared-types';
import { ToastProvider } from '../../components/auth/Toast';
import api from '../../lib/api';
import { EventAdminPage } from './DiscoverySettings';

vi.mock('../../lib/api', () => {
  const client = { get: vi.fn(), patch: vi.fn() };
  return { default: client, api: client };
});

const project: DiscoveryEntry = { kind: 'project', title: '项目', summary: '介绍', href: '/courses' };
const eventA: DiscoveryEntry = {
  kind: 'event', title: '活动甲', summary: '分享会', href: '/courses', startsAt: '2099-01-01T12:00:00Z',
};
const eventB = { ...eventA, title: '活动乙' };

function setup() {
  let entries = [project, eventA, eventB];
  vi.mocked(api.get).mockImplementation(async () => ({ data: [{ key: DISCOVERY_KEY, value: entries }] }));
  vi.mocked(api.patch).mockImplementation(async (_, body) => {
    entries = (body as { valueJson: DiscoveryEntry[] }).valueJson;
    return { data: {} };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider><EventAdminPage /></ToastProvider>
    </QueryClientProvider>,
  );
  return { entries: () => entries, client };
}

afterEach(() => { vi.resetAllMocks(); });

async function removeA() {
  fireEvent.click(await screen.findByRole('button', { name: /活动甲/ }));
  fireEvent.click(screen.getByText('移除'));
}

it('转去发布乙时取消甲的待移除状态，重新读取仍有甲和其他类型内容', async () => {
  const server = setup();
  await removeA();
  fireEvent.click(screen.getByRole('button', { name: /活动乙/ }));
  expect(screen.queryByText('确认移除')).toBeNull();
  fireEvent.change(screen.getByLabelText('标题'), { target: { value: '活动乙更新' } });
  fireEvent.click(screen.getByText('确认发布'));
  expect(await screen.findByRole('button', { name: /活动乙更新/ })).toBeVisible();
  expect(server.entries()).toEqual([project, eventA, { ...eventB, title: '活动乙更新' }]);
  expect(screen.getByRole('button', { name: /活动甲/ })).toBeVisible();
  expect(api.patch).toHaveBeenCalledTimes(1);
});

it('明确提示影响，撤销不写入，确认只移除指定的已发布活动', async () => {
  const server = setup();
  await removeA();
  expect(screen.getByRole('status')).toHaveTextContent(/活动甲.*首页.*发现/);
  fireEvent.click(screen.getByText('撤销修改'));
  expect(api.patch).not.toHaveBeenCalled();
  await removeA();
  fireEvent.click(screen.getByText('确认移除'));
  await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /活动甲/ })).toBeNull());
  expect(server.entries()).toEqual([project, eventB]);
  expect(screen.getByRole('button', { name: /活动乙/ })).toBeVisible();
});

it('待移除期间列表顺序改变时不能按旧位置删除其他内容', async () => {
  const server = setup();
  await removeA();
  vi.mocked(api.get).mockResolvedValueOnce({ data: [{ key: DISCOVERY_KEY, value: [eventB, project, eventA] }] });
  await server.client.invalidateQueries({ queryKey: ['cms-admin'] });
  expect(await screen.findByRole('alert')).toHaveTextContent('列表已更新');
  expect(screen.getByRole('button', { name: '确认移除' })).toBeDisabled();
  expect(api.patch).not.toHaveBeenCalled();
});
