import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { ToastProvider } from '../../components/auth/Toast';
import api from '../../lib/api';
import { AdminCoursesPage } from './AdminCoursesPage';

vi.mock('../../lib/api', () => {
  const client = { get: vi.fn(), patch: vi.fn(), delete: vi.fn() };
  return { default: client, api: client };
});
vi.mock('../../lib/instructorsApi', () => ({ instructorsApi: { adminList: async () => ({ items: [] }) } }));
vi.mock('../../lib/cms', () => ({
  useI18n: () => ({ t: (_key: string, fallback: string) => fallback }),
  useEnum: () => ({ getLabel: (key: string) => key }),
}));

const listUrl = '/api/v1/courses';
const courses = Array.from({ length: 20 }, (_, i) => ({
  id: String(i), title: '示例课程' + i, costType: 'paid', price: 59.99, status: 'published',
}));
function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  render(<QueryClientProvider client={client}><MemoryRouter><ToastProvider>
    <AdminCoursesPage />
  </ToastProvider></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('scrollY', 675);
  vi.mocked(api.get).mockImplementation(async url => ({
    data: url === listUrl ? courses : courses.find(c => url === listUrl + '/' + c.id) ?? [],
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('区分加载、请求失败与真实空列表', async () => {
  vi.mocked(api.get).mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce({ data: [] });
  renderPage();
  expect(screen.getByText('加载课程中…')).toBeVisible();
  expect(await screen.findByRole('alert')).toHaveTextContent('加载课程失败');
  expect(screen.queryByText(/暂无课程/)).toBeNull();
  fireEvent.click(screen.getByText('重试'));
  expect(await screen.findByText(/暂无课程/)).toBeVisible();
});

it('取消或 Escape 保留课程并将焦点还给原行', async () => {
  renderPage();
  const trigger = (await screen.findAllByTitle('删除'))[1];
  for (const escape of [false, true]) {
    fireEvent.click(trigger);
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('示例课程1');
    expect(dialog).toHaveTextContent('无法恢复');
    const cancel = within(dialog).getByText('取消');
    expect(cancel.closest('button')).toHaveFocus();
    if (escape) fireEvent.keyDown(document, { key: 'Escape' });
    else fireEvent.click(cancel);
    expect(trigger).toHaveFocus();
    expect(api.delete).not.toHaveBeenCalled();
  }
});

it('删除等待时禁止连点，失败显示原因并允许重试，成功刷新列表', async () => {
  let reject!: (reason: unknown) => void;
  vi.mocked(api.delete).mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }))
    .mockResolvedValueOnce({ data: {} });
  renderPage();
  fireEvent.click((await screen.findAllByTitle('删除'))[0]);
  const confirm = screen.getByRole('button', { name: '确认删除' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(api.delete).toHaveBeenCalledTimes(1));
  expect(api.delete).toHaveBeenCalledWith(listUrl + '/0');
  reject({ response: { data: { message: '服务暂不可用' } } });
  expect(await screen.findByText('服务暂不可用')).toBeVisible();
  expect(screen.getByText('示例课程0')).toBeVisible();
  vi.mocked(api.get).mockResolvedValueOnce({ data: courses.slice(1) });
  fireEvent.click(screen.getByRole('button', { name: '重试删除' }));
  expect(await screen.findByText('课程已删除')).toBeVisible();
  await waitFor(() => expect(screen.queryByText('示例课程0')).toBeNull());
  expect(api.delete).toHaveBeenCalledTimes(2);
});

it.each([0, 19])('首尾行打开编辑并还原原始位置和焦点 %i', async i => {
  renderPage();
  const trigger = i ? (await screen.findAllByTitle('编辑'))[i] : await screen.findByText('示例课程0');
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('region', { name: '编辑课程' })).toHaveFocus();
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  expect(await screen.findByLabelText(/课程标题/)).toHaveValue('示例课程' + i);
  fireEvent.click(screen.getByRole('button', { name: i ? '关闭编辑' : '返回课程列表' }));
  expect(trigger).toHaveFocus();
  expect(window.scrollTo).toHaveBeenLastCalledWith(0, 675);
});

it('跨页签修改与保存失败均保留内容，取消离开可继续，保存成功直接关闭', async () => {
  vi.mocked(api.patch).mockRejectedValueOnce(new Error('Network Error')).mockResolvedValueOnce({ data: {} });
  renderPage();
  fireEvent.click(await screen.findByText('示例课程0'));
  const title = await screen.findByLabelText(/课程标题/);
  fireEvent.change(title, { target: { value: '新标题' } });
  fireEvent.click(screen.getByText('价格 / 试看'));
  expect(title).not.toBeVisible();
  fireEvent.click(screen.getByText('基本信息'));
  expect(title).toHaveValue('新标题');
  expect(api.patch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTitle('关闭编辑'));
  fireEvent.click(screen.getByText('继续编辑'));
  fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
  expect(await screen.findByText('保存失败，请重试')).toBeVisible();
  expect(title).toHaveValue('新标题');
  fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
  expect(await screen.findByText('已保存')).toBeVisible();
  fireEvent.click(screen.getByTitle('关闭编辑'));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(screen.queryByTitle('关闭编辑')).toBeNull();
});

it('放弃草稿后另一门课不带入旧输入', async () => {
  renderPage();
  fireEvent.click(await screen.findByText('示例课程0'));
  fireEvent.change(await screen.findByLabelText(/课程标题/), { target: { value: '未提交' } });
  fireEvent.click(screen.getByText('价格 / 试看'));
  fireEvent.click(screen.getByTitle('关闭编辑'));
  fireEvent.click(screen.getByText('放弃修改'));
  await waitFor(() => expect(screen.queryByTitle('关闭编辑')).toBeNull());
  fireEvent.click(screen.getByText('示例课程1'));
  expect(await screen.findByLabelText(/课程标题/)).toHaveValue('示例课程1');
});

it('课程模块与实践项目的输入跨页签保留，未保存时拦截关闭', async () => {
  renderPage();
  fireEvent.click(await screen.findByText('示例课程0'));
  await screen.findByLabelText(/课程标题/);
  fireEvent.click(screen.getByRole('button', { name: /课程模块/ }));
  fireEvent.change(await screen.findByPlaceholderText('新模块标题'), { target: { value: '新模块草稿' } });
  fireEvent.click(screen.getByText('实践项目'));
  fireEvent.change(await screen.findByLabelText(/项目名称/), { target: { value: '项目草稿' } });
  fireEvent.click(screen.getByRole('button', { name: /课程模块/ }));
  expect(screen.getByPlaceholderText('新模块标题')).toHaveValue('新模块草稿');
  fireEvent.click(screen.getByText('实践项目'));
  expect(screen.getByLabelText(/项目名称/)).toHaveValue('项目草稿');
  fireEvent.click(screen.getByTitle('关闭编辑'));
  expect(screen.getByRole('alertdialog')).toHaveTextContent('未保存');
});
