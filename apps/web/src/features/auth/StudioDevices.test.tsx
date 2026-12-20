/**
 * StudioDevices — Studio 设备会话管理测试 (M3 T16)
 *
 * 关注:
 *   - 能力发现: 不支持 / 旧版 / 未知协议 → 保留 M1 指引, 不发设备请求, 无创建连接操作
 *   - deviceLoginEnabled=false 时已有设备仍可列出与撤销
 *   - 设备列表渲染 (转义设备名 / scope 文案 / 从未使用), 不展示 token 类字段
 *   - 空、加载失败 + 重试
 *   - 撤销: 取消不发请求 / 确认 DELETE 204 / 失败保留条目 / 重复点击只发一次
 *   - 切换账号清空旧数据并重新拉取
 *   - 未登录只提示, 不发任何请求
 */
import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../lib/auth/AuthContext';
import { ToastProvider } from '../../components/auth/Toast';
import { api } from '../../lib/api';
import { StudioDevices } from './StudioDevices';

vi.mock('../../lib/cms', () => ({
  useSiteSettings: () => ({ data: undefined }),
  usePageSettings: () => ({ data: undefined }),
  useList: () => ({ data: undefined }),
  useEnum: () => ({}),
  useI18n: () => ({ t: (_k: string, fb: string) => fb, locale: 'zh-CN' }),
  pickPage: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickSite: (_d: unknown, _k: string, _l: string, fb: string) => fb,
  pickLocalized: (v: string) => v,
  safeNavPath: (p: string) => p,
}));

vi.mock('../../lib/api', () => ({
  api: { get: vi.fn(), delete: vi.fn() },
  default: { get: vi.fn(), delete: vi.fn() },
}));

const mockGet = api.get as unknown as Mock<(url: string) => Promise<{ data: unknown }>>;
const mockDelete = api.delete as unknown as Mock<
  (url: string) => Promise<{ status: number; data: unknown }>
>;

const CAPS_DISABLED = {
  protocolVersion: 1,
  deviceLoginEnabled: false,
  exactReceiptsEnabled: false,
  newSubmissionsEnabled: false,
};

const DEVICE_A = {
  id: '86c32eef-2c25-4c87-8eea-f0ac19614fdd',
  deviceName: '工作室 Mac <img src=x onerror=alert(1)>',
  scopes: ['studio:self:read', 'studio:works:read'],
  createdAt: '2026-12-01T08:00:00.000Z',
  lastUsedAt: null,
  expiresAt: '2027-01-01T08:00:00.000Z',
};

const DEVICE_B = {
  id: 'b03f99e3-ac0a-49ca-95c3-e4c3c31997b5',
  deviceName: 'Linux 台式机',
  scopes: ['studio:works:submit'],
  createdAt: '2026-12-10T08:00:00.000Z',
  lastUsedAt: '2026-12-19T09:30:00.000Z',
  expiresAt: '2027-01-10T08:00:00.000Z',
};

function user(id: string) {
  return { id, email: `${id}@example.com`, name: id, role: 'student' as const, passwordResetRequired: false };
}

function authValue(u: ReturnType<typeof user> | null): AuthContextValue {
  return {
    user: u,
    identities: [],
    providers: [],
    signIn: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    updateUser: vi.fn(),
    bindProvider: vi.fn().mockResolvedValue(undefined),
    unbindProvider: vi.fn().mockResolvedValue(undefined),
    isAuthenticating: false,
  };
}

function Harness({ auth }: { auth: AuthContextValue }) {
  return (
    <MemoryRouter>
      <ToastProvider>
        <AuthContext.Provider value={auth}>
          <StudioDevices />
        </AuthContext.Provider>
      </ToastProvider>
    </MemoryRouter>
  );
}

function renderDevices(auth: AuthContextValue) {
  return render(<Harness auth={auth} />);
}

/** 按 URL 分发响应: capabilities 与设备列表。 */
function stubApi(caps: unknown, devices: unknown) {
  mockGet.mockImplementation((url: string) => {
    if (url === '/api/v1/studio/capabilities') {
      return typeof caps === 'object' && caps instanceof Error
        ? Promise.reject(caps)
        : Promise.resolve({ data: caps });
    }
    if (url === '/api/v1/auth/studio-devices') {
      return typeof devices === 'object' && devices instanceof Error
        ? Promise.reject(devices)
        : Promise.resolve({ data: devices });
    }
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}

beforeEach(() => {
  mockGet.mockReset();
  mockDelete.mockReset();
});

describe('StudioDevices · 能力发现', () => {
  it('有效 v1 能力 → 拉取设备列表', async () => {
    stubApi(CAPS_DISABLED, []);
    renderDevices(authValue(user('u1')));
    expect(await screen.findByText('没有已连接的 Studio 设备')).toBeInTheDocument();
    expect(mockGet).toHaveBeenCalledWith('/api/v1/studio/capabilities');
    expect(mockGet).toHaveBeenCalledWith('/api/v1/auth/studio-devices');
  });

  it.each([
    ['服务端 404 (旧版)', new Error('Request failed with status code 404')],
    ['未知协议版本', { ...CAPS_DISABLED, protocolVersion: 2 }],
    ['字段缺失', { protocolVersion: 1 }],
    ['类型错误', { ...CAPS_DISABLED, deviceLoginEnabled: 'yes' }],
    ['非对象返回', 'ok'],
  ])('不支持/旧版/未知返回 (%s) → 保留 M1 指引且不请求设备接口', async (_label, caps) => {
    stubApi(caps, [DEVICE_A]);
    renderDevices(authValue(user('u1')));

    expect(await screen.findByText('当前服务未开放 Studio 设备连接')).toBeInTheDocument();
    expect(screen.getByText(/从网页话题导入讲解/)).toBeInTheDocument();
    expect(screen.getByText(/不会自动同步本机资料/)).toBeInTheDocument();
    // 只发了 capabilities 一个请求, 没有设备请求, 也没有任何写操作
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    expect(mockGet).not.toHaveBeenCalledWith('/api/v1/auth/studio-devices');
    expect(mockDelete).not.toHaveBeenCalled();
    // 无创建连接类操作按钮
    expect(screen.queryByRole('button', { name: /连接|授权新设备|绑定设备/ })).toBeNull();
  });
});

describe('StudioDevices · 设备列表', () => {
  it('渲染设备名(按文本转义)、授权能力、时间,不展示 token 类字段', async () => {
    stubApi(CAPS_DISABLED, [{ ...DEVICE_A, accessToken: 'opaque-secret-value' }, DEVICE_B]);
    const { container } = renderDevices(authValue(user('u1')));

    // 设备名原样按文本出现, 未被解析成 HTML
    expect(await screen.findByText(DEVICE_A.deviceName)).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/读取账号信息、读取你的作品/)).toBeInTheDocument();
    expect(screen.getByText(/提交作品/)).toBeInTheDocument();
    expect(screen.getByText(/从未使用/)).toBeInTheDocument();
    expect(screen.getByText(/上次使用/)).toBeInTheDocument();
    // 绝不展示 token / 密钥
    expect(screen.queryByText(/opaque-secret-value/)).toBeNull();
    // 暂停新授权提示可见, 但已有设备仍可管理
    expect(screen.getByText(/站点当前暂停新的 Studio 设备授权/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /撤销授权/ })).toHaveLength(2);
  });

  it('空列表 → 准确描述当前账号没有设备', async () => {
    stubApi(CAPS_DISABLED, []);
    renderDevices(authValue(user('u1')));
    expect(await screen.findByText('没有已连接的 Studio 设备')).toBeInTheDocument();
    expect(screen.getByText(/当前账号还没有授权任何 Studio 设备/)).toBeInTheDocument();
  });

  it('列表加载失败 → 错误提示 + 重试恢复', async () => {
    stubApi(CAPS_DISABLED, new Error('Network Error'));
    renderDevices(authValue(user('u1')));
    expect(await screen.findByRole('alert')).toHaveTextContent('设备列表加载失败,请重试');

    stubApi(CAPS_DISABLED, [DEVICE_B]);
    fireEvent.click(screen.getByRole('button', { name: /重试/ }));
    expect(await screen.findByText('Linux 台式机')).toBeInTheDocument();
  });

  it('列表响应结构非法 → 显示错误而不是崩溃', async () => {
    stubApi(CAPS_DISABLED, [{ id: 1 }]);
    renderDevices(authValue(user('u1')));
    expect(await screen.findByRole('alert')).toHaveTextContent('设备列表响应不完整');
  });
});

describe('StudioDevices · 撤销', () => {
  it('确认对话框展示设备、授权能力和影响; 取消不发请求', async () => {
    stubApi(CAPS_DISABLED, [DEVICE_A, DEVICE_B]);
    renderDevices(authValue(user('u1')));
    const revokeButtons = await screen.findAllByRole('button', { name: /撤销授权/ });
    fireEvent.click(revokeButtons[0]);

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent(`设备「${DEVICE_A.deviceName}」`);
    expect(dialog).toHaveTextContent('读取账号信息、读取你的作品');
    expect(dialog).toHaveTextContent(/立即无法再访问你的账号/);

    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(mockDelete).not.toHaveBeenCalled();
    // 取消后两台设备仍在
    await waitFor(() =>
      expect(screen.queryByRole('alertdialog')).toBeNull(),
    );
    expect(screen.getByText(DEVICE_B.deviceName)).toBeInTheDocument();
  });

  it('确认后 DELETE 204 → 设备从列表移除并提示成功', async () => {
    mockDelete.mockResolvedValue({ status: 204, data: undefined });
    stubApi(CAPS_DISABLED, [DEVICE_A, DEVICE_B]);
    renderDevices(authValue(user('u1')));
    const revokeButtons = await screen.findAllByRole('button', { name: /撤销授权/ });
    fireEvent.click(revokeButtons[0]);
    fireEvent.click(await screen.findByRole('button', { name: '确认撤销' }));

    await waitFor(() =>
      expect(mockDelete).toHaveBeenCalledWith(`/api/v1/auth/studio-devices/${DEVICE_A.id}`),
    );
    expect(await screen.findByText('已撤销该设备的授权')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByText(DEVICE_A.deviceName)).toBeNull(),
    );
    expect(screen.getByText(DEVICE_B.deviceName)).toBeInTheDocument();
  });

  it('撤销失败 → 错误提示, 设备保留, 可重试', async () => {
    mockDelete.mockRejectedValue({ response: { data: { message: '撤销服务暂时不可用' } } });
    stubApi(CAPS_DISABLED, [DEVICE_A]);
    renderDevices(authValue(user('u1')));
    fireEvent.click(await screen.findByRole('button', { name: /撤销授权/ }));
    fireEvent.click(await screen.findByRole('button', { name: '确认撤销' }));

    expect(await screen.findByText('撤销服务暂时不可用')).toBeInTheDocument();
    expect(screen.getByText(DEVICE_A.deviceName)).toBeInTheDocument();

    // 再次确认可重试成功
    mockDelete.mockResolvedValue({ status: 204, data: undefined });
    fireEvent.click(screen.getByRole('button', { name: '确认撤销' }));
    await waitFor(() => expect(screen.queryByText(DEVICE_A.deviceName)).toBeNull());
  });

  it('重复点击确认只发出一次 DELETE', async () => {
    let resolveDelete!: (v: { status: number; data: unknown }) => void;
    mockDelete.mockImplementation(
      () =>
        new Promise<{ status: number; data: unknown }>((resolve) => {
          resolveDelete = resolve;
        }),
    );
    stubApi(CAPS_DISABLED, [DEVICE_A]);
    renderDevices(authValue(user('u1')));
    fireEvent.click(await screen.findByRole('button', { name: /撤销授权/ }));
    const confirm = await screen.findByRole('button', { name: '确认撤销' });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    fireEvent.click(confirm);

    await waitFor(() => expect(mockDelete).toHaveBeenCalledTimes(1));
    act(() => resolveDelete({ status: 204, data: undefined }));
    await waitFor(() => expect(screen.queryByText(DEVICE_A.deviceName)).toBeNull());
  });
});

describe('StudioDevices · 账号边界', () => {
  it('相同账号重渲染不重复拉取', async () => {
    stubApi(CAPS_DISABLED, [DEVICE_A]);
    const { rerender } = renderDevices(authValue(user('u1')));
    expect(await screen.findByText(DEVICE_A.deviceName)).toBeInTheDocument();
    // capabilities + 设备列表各一次
    expect(mockGet).toHaveBeenCalledTimes(2);

    // 相同账号仅触发重渲染 (父级状态变化等), 不允许重新发请求
    rerender(<Harness auth={authValue(user('u1'))} />);
    rerender(<Harness auth={authValue(user('u1'))} />);
    await act(async () => {});
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(screen.getByText(DEVICE_A.deviceName)).toBeInTheDocument();
  });

  it('切换账号清空旧数据并重新拉取', async () => {
    stubApi(CAPS_DISABLED, [DEVICE_A]);
    const { rerender } = renderDevices(authValue(user('u1')));
    expect(await screen.findByText(DEVICE_A.deviceName)).toBeInTheDocument();

    stubApi(CAPS_DISABLED, [DEVICE_B]);
    rerender(<Harness auth={authValue(user('u2'))} />);

    // 新账号数据到位前不残留旧设备
    await waitFor(() => expect(screen.queryByText(DEVICE_A.deviceName)).toBeNull());
    expect(await screen.findByText(DEVICE_B.deviceName)).toBeInTheDocument();
  });

  it('未登录 → 只提示, 不发任何请求', () => {
    renderDevices(authValue(null));
    expect(screen.getByText(/网页登录后可以管理已授权的 Studio 设备/)).toBeInTheDocument();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockDelete).not.toHaveBeenCalled();
  });
});
