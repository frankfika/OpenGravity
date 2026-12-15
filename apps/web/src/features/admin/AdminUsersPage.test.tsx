/**
 * AdminUsersPage — 用户管理页组件测试
 *
 * 覆盖:
 *  - #56 重置密码：抽屉内确认（目标账号 + 影响）、取消不发请求、确认防重复点击、
 *        成功在抽屉内键盘可操作区一次性交接且关闭/切人即清除（不落 Toast/存储/日志）、失败就地反馈
 *  - #58 积分流水：deletedAt 非空项标明「已回收」且金额划线，与流水页一致
 *  - #59 课程授权：有效 UUID v4 示例与前置校验、提交失败保留输入且抽屉内报错、成功后清空
 *  - #60 详情加载失败提供就地重试，切换用户不混用数据或瞬时状态
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '../../components/auth/Toast';
import { AdminUsersPage } from './AdminUsersPage';

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();
const mockApiPatch = vi.fn();
const mockApiDelete = vi.fn();

vi.mock('../../lib/api', () => {
  const client = {
    get: (...args: unknown[]) => mockApiGet(...args),
    post: (...args: unknown[]) => mockApiPost(...args),
    patch: (...args: unknown[]) => mockApiPatch(...args),
    delete: (...args: unknown[]) => mockApiDelete(...args),
  };
  return {
    default: client,
    api: client,
  };
});

vi.mock('../../lib/cms', () => ({
  useI18n: () => ({
    locale: 'zh-CN',
    isError: false,
    error: null,
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
  useEnum: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    getLabel: (v: string) => v,
    getColor: () => undefined,
    getIcon: () => undefined,
  }),
}));

const USER_A_ID = '11111111-1111-4111-8111-111111111111';
const USER_B_ID = '22222222-2222-4222-8222-222222222222';
const VALID_COURSE_UUID_1 = '550e8400-e29b-41d4-a716-446655440000';
const VALID_COURSE_UUID_2 = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
const SYNTHETIC_TEMP_PASSWORD = 'Synth-Temp-Pass-0001';

const USER_A_SUMMARY = {
  id: USER_A_ID,
  email: 'learner-a@example.test',
  name: '学员甲',
  role: 'student' as const,
  createdAt: '2026-01-10T08:00:00.000Z',
  updatedAt: '2026-05-01T08:00:00.000Z',
  lastLoginAt: '2026-06-01T08:00:00.000Z',
  deletedAt: null,
};

const USER_B_SUMMARY = {
  id: USER_B_ID,
  email: 'learner-b@example.test',
  name: '学员乙',
  role: 'instructor' as const,
  createdAt: '2026-02-12T08:00:00.000Z',
  updatedAt: '2026-05-02T08:00:00.000Z',
  lastLoginAt: '2026-06-02T08:00:00.000Z',
  deletedAt: null,
};

const USER_A_DETAIL = {
  ...USER_A_SUMMARY,
  points: 120,
  level: 2,
  passwordResetRequired: false,
  enrollments: [],
  orders: [],
  certificates: [],
  pointTransactions: [
    {
      id: 'pt-active',
      amount: 50,
      reason: '完成首课学习',
      deletedAt: null,
      createdAt: '2026-06-01T10:00:00.000Z',
    },
    {
      id: 'pt-revoked',
      amount: 30,
      reason: '取消报名回收邀请积分',
      deletedAt: '2026-06-02T12:00:00.000Z',
      createdAt: '2026-06-01T09:00:00.000Z',
    },
  ],
  _count: {
    enrollments: 0,
    orders: 0,
    certificates: 0,
    progressRecords: 0,
    submissions: 0,
  },
};

const USER_B_DETAIL = {
  ...USER_B_SUMMARY,
  points: 350,
  level: 5,
  passwordResetRequired: false,
  enrollments: [],
  orders: [],
  certificates: [],
  pointTransactions: [
    {
      id: 'pt-b-1',
      amount: 100,
      reason: '讲师徽章奖励',
      deletedAt: null,
      createdAt: '2026-06-03T10:00:00.000Z',
    },
  ],
  _count: {
    enrollments: 2,
    orders: 1,
    certificates: 1,
    progressRecords: 4,
    submissions: 1,
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AdminUsersPage />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function setupDefaultMocks() {
  mockApiGet.mockImplementation(async (url: string) => {
    if (url === '/api/v1/users') {
      return { data: { data: [USER_A_SUMMARY, USER_B_SUMMARY] } };
    }
    if (url === `/api/v1/users/${USER_A_ID}`) {
      return { data: USER_A_DETAIL };
    }
    if (url === `/api/v1/users/${USER_B_ID}`) {
      return { data: USER_B_DETAIL };
    }
    if (url === '/api/v1/audit-logs') {
      return { data: { data: [], total: 0, page: 1, limit: 10 } };
    }
    return { data: [] };
  });
}

async function openUserDrawer(index: 0 | 1) {
  const detailButtons = await screen.findAllByRole('button', { name: /详情/ });
  fireEvent.click(detailButtons[index]);
  return screen.findByRole('dialog');
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  setupDefaultMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AdminUsersPage — #56 重置密码确认与抽屉内一次性交接', () => {
  it('先展示目标账号与重置影响，取消不发请求', async () => {
    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));

    const confirmRegion = within(drawer).getByRole('region', { name: '确认重置密码' });
    expect(confirmRegion).toHaveTextContent('学员甲');
    expect(confirmRegion).toHaveTextContent('learner-a@example.test');
    expect(confirmRegion).toHaveTextContent(/原密码立即失效/);
    expect(confirmRegion).toHaveTextContent(/现有登录会话将被立即吊销/);
    expect(mockApiPost).not.toHaveBeenCalled();

    fireEvent.click(within(confirmRegion).getByRole('button', { name: '取消' }));
    expect(within(drawer).queryByRole('region', { name: '确认重置密码' })).toBeNull();
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('确认后防重复点击，成功在抽屉内提供键盘可操作的一次性交接且关闭后清除，不写入 Toast/存储/日志', async () => {
    const resetDeferred = deferred<{ data: { temporaryPassword: string } }>();
    mockApiPost.mockImplementation((url: string) => {
      if (url === `/api/v1/users/${USER_A_ID}/reset-password`) {
        return resetDeferred.promise;
      }
      return Promise.resolve({ data: {} });
    });

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});

    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));
    const confirmRegion = within(drawer).getByRole('region', { name: '确认重置密码' });
    const confirmBtn = within(confirmRegion).getByRole('button', { name: '确认重置' });

    // 连续重复点击只发送一次请求
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);

    expect(mockApiPost).toHaveBeenCalledTimes(1);
    expect(mockApiPost).toHaveBeenCalledWith(`/api/v1/users/${USER_A_ID}/reset-password`);
    expect(within(confirmRegion).getByRole('button', { name: '重置中…' })).toBeDisabled();

    resetDeferred.resolve({ data: { temporaryPassword: SYNTHETIC_TEMP_PASSWORD } });

    const handover = await within(drawer).findByRole('region', { name: '一次性临时密码交接' });
    expect(handover).toHaveFocus();

    const secretInput = within(handover).getByLabelText('一次性临时密码') as HTMLInputElement;
    expect(secretInput).toHaveAttribute('readonly');
    expect(secretInput.value).toBe(SYNTHETIC_TEMP_PASSWORD);

    // 未泄露到 Toast、本地存储或控制台日志
    expect(screen.queryByText(new RegExp(`临时密码:${SYNTHETIC_TEMP_PASSWORD}`))).toBeNull();
    expect(JSON.stringify(localStorage)).not.toContain(SYNTHETIC_TEMP_PASSWORD);
    expect(JSON.stringify(sessionStorage)).not.toContain(SYNTHETIC_TEMP_PASSWORD);
    expect(logSpy).not.toHaveBeenCalledWith(expect.stringContaining(SYNTHETIC_TEMP_PASSWORD));
    expect(infoSpy).not.toHaveBeenCalledWith(expect.stringContaining(SYNTHETIC_TEMP_PASSWORD));

    // 可复制且有状态反馈
    fireEvent.click(within(handover).getByRole('button', { name: '复制临时密码' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SYNTHETIC_TEMP_PASSWORD));
    expect(within(handover).getByRole('status')).toHaveTextContent('已复制到剪贴板');

    // 点击关闭后立即清除
    fireEvent.click(within(handover).getByRole('button', { name: '我已交接，清除提示' }));
    expect(within(drawer).queryByRole('region', { name: '一次性临时密码交接' })).toBeNull();
    expect(screen.queryByDisplayValue(SYNTHETIC_TEMP_PASSWORD)).toBeNull();
  });

  it('关闭抽屉后立即清除临时密码，重新打开不会残留', async () => {
    mockApiPost.mockResolvedValueOnce({ data: { temporaryPassword: SYNTHETIC_TEMP_PASSWORD } });

    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));
    fireEvent.click(within(drawer).getByRole('button', { name: '确认重置' }));
    await within(drawer).findByDisplayValue(SYNTHETIC_TEMP_PASSWORD);

    fireEvent.click(within(drawer).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByDisplayValue(SYNTHETIC_TEMP_PASSWORD)).toBeNull();

    // 重新打开同一用户详情，不再残留一次性密码
    const reopenedDrawer = await openUserDrawer(0);
    await within(reopenedDrawer).findByText(USER_A_ID);
    expect(within(reopenedDrawer).queryByRole('region', { name: '一次性临时密码交接' })).toBeNull();
    expect(screen.queryByDisplayValue(SYNTHETIC_TEMP_PASSWORD)).toBeNull();
  });

  it('重置密码失败时在抽屉内就地展示错误并允许重试', async () => {
    mockApiPost
      .mockRejectedValueOnce({ response: { status: 403, data: { message: '权限不足，无法重置该账号密码' } } })
      .mockResolvedValueOnce({ data: { temporaryPassword: SYNTHETIC_TEMP_PASSWORD } });

    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '重置密码' }));
    fireEvent.click(within(drawer).getByRole('button', { name: '确认重置' }));

    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent('权限不足，无法重置该账号密码');
    expect(within(drawer).queryByRole('region', { name: '一次性临时密码交接' })).toBeNull();

    // 可继续点击确认重置进行重试
    fireEvent.click(within(drawer).getByRole('button', { name: '确认重置' }));
    expect(await within(drawer).findByDisplayValue(SYNTHETIC_TEMP_PASSWORD)).toBeInTheDocument();
  });
});

describe('AdminUsersPage — #58 积分流水已回收标记', () => {
  it('对 deletedAt 非空的积分流水标明「已回收」并划线金额，正常流水不标已回收', async () => {
    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText('完成首课学习');

    const activeRow = within(drawer).getByText('完成首课学习').closest('li')!;
    expect(within(activeRow).queryByText('已回收')).toBeNull();
    const activeAmount = within(activeRow).getByText('+50');
    expect(activeAmount.className).not.toContain('line-through');

    const revokedRow = within(drawer).getByText('取消报名回收邀请积分').closest('li')!;
    expect(within(revokedRow).getByText('已回收')).toBeInTheDocument();
    const revokedAmount = within(revokedRow).getByText('+30');
    expect(revokedAmount.className).toContain('line-through');
  });
});

describe('AdminUsersPage — #59 课程授权 UUID 校验与失败保输入', () => {
  it('展示有效 UUID v4 示例，非法输入在抽屉内报错且不发请求', async () => {
    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '授权新课程' }));
    const input = within(drawer).getByLabelText(/课程 ID/) as HTMLInputElement;

    // 占位示例包含有效的 UUID v4
    expect(input.placeholder).toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i,
    );

    fireEvent.change(input, { target: { value: 'abc123, not-a-uuid' } });
    fireEvent.click(within(drawer).getByRole('button', { name: '确认授权' }));

    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent(/UUID v4/);
    expect(alert).toHaveTextContent('abc123');
    expect(input.value).toBe('abc123, not-a-uuid');
    expect(mockApiPost).not.toHaveBeenCalled();
  });

  it('接口提交失败时保留输入内容并在抽屉内显示错误，成功后清空并收起', async () => {
    mockApiPost
      .mockRejectedValueOnce({ response: { status: 400, data: { message: '课程不存在或已下架' } } })
      .mockResolvedValueOnce({ data: { granted: 2 } });

    renderPage();
    const drawer = await openUserDrawer(0);
    await within(drawer).findByText(USER_A_ID);

    fireEvent.click(within(drawer).getByRole('button', { name: '授权新课程' }));
    const input = within(drawer).getByLabelText(/课程 ID/) as HTMLInputElement;
    const rawValue = `${VALID_COURSE_UUID_1}, ${VALID_COURSE_UUID_2}`;
    fireEvent.change(input, { target: { value: rawValue } });
    fireEvent.click(within(drawer).getByRole('button', { name: '确认授权' }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(`/api/v1/users/${USER_A_ID}/grant-course`, {
        courseIds: [VALID_COURSE_UUID_1, VALID_COURSE_UUID_2],
      });
    });

    // 失败后表单仍在抽屉内展开，输入值保留，错误可见
    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent('课程不存在或已下架');
    expect((within(drawer).getByLabelText(/课程 ID/) as HTMLInputElement).value).toBe(rawValue);

    // 再次提交成功 → 清空并收起表单，抽屉内展示成功反馈
    fireEvent.click(within(drawer).getByRole('button', { name: '确认授权' }));
    expect(await within(drawer).findByText('已授权 2 门课程')).toBeInTheDocument();
    expect(within(drawer).queryByLabelText(/课程 ID/)).toBeNull();
  });
});

describe('AdminUsersPage — #60 详情失败重试与切换用户数据隔离', () => {
  it('详情读取失败时在抽屉内提供就地重试，重试成功后展示详情', async () => {
    let detailAttempts = 0;
    mockApiGet.mockImplementation(async (url: string) => {
      if (url === '/api/v1/users') {
        return { data: { data: [USER_A_SUMMARY, USER_B_SUMMARY] } };
      }
      if (url === `/api/v1/users/${USER_A_ID}`) {
        detailAttempts += 1;
        if (detailAttempts === 1) {
          throw { response: { status: 500, data: { message: '数据库查询失败' } } };
        }
        return { data: USER_A_DETAIL };
      }
      if (url === '/api/v1/audit-logs') {
        return { data: { data: [], total: 0, page: 1, limit: 10 } };
      }
      return { data: [] };
    });

    renderPage();
    const drawer = await openUserDrawer(0);

    const alert = await within(drawer).findByRole('alert');
    expect(alert).toHaveTextContent('加载用户详情失败');
    const retryBtn = within(drawer).getByRole('button', { name: '重试' });
    fireEvent.click(retryBtn);

    expect(await within(drawer).findByText(USER_A_ID)).toBeInTheDocument();
    expect(within(drawer).queryByRole('alert')).toBeNull();
    expect(detailAttempts).toBe(2);
  });

  it('切换用户时不混用详情数据、课程输入或上一个用户的异步重置结果', async () => {
    const userBDetailDeferred = deferred<{ data: typeof USER_B_DETAIL }>();
    const userAResetDeferred = deferred<{ data: { temporaryPassword: string } }>();

    mockApiGet.mockImplementation(async (url: string) => {
      if (url === '/api/v1/users') {
        return { data: { data: [USER_A_SUMMARY, USER_B_SUMMARY] } };
      }
      if (url === `/api/v1/users/${USER_A_ID}`) {
        return { data: USER_A_DETAIL };
      }
      if (url === `/api/v1/users/${USER_B_ID}`) {
        return userBDetailDeferred.promise;
      }
      if (url === '/api/v1/audit-logs') {
        return { data: { data: [], total: 0, page: 1, limit: 10 } };
      }
      return { data: [] };
    });
    mockApiPost.mockImplementation((url: string) => {
      if (url === `/api/v1/users/${USER_A_ID}/reset-password`) {
        return userAResetDeferred.promise;
      }
      return Promise.resolve({ data: {} });
    });

    renderPage();
    const drawerA = await openUserDrawer(0);
    await within(drawerA).findByText(USER_A_ID);

    // 在用户甲抽屉里打开课程授权并填入输入，再发起重置密码（未返回前切走）
    fireEvent.click(within(drawerA).getByRole('button', { name: '授权新课程' }));
    fireEvent.change(within(drawerA).getByLabelText(/课程 ID/), {
      target: { value: VALID_COURSE_UUID_1 },
    });
    fireEvent.click(within(drawerA).getByRole('button', { name: '重置密码' }));
    fireEvent.click(within(drawerA).getByRole('button', { name: '确认重置' }));

    // 关闭用户甲并切换到用户乙
    fireEvent.click(within(drawerA).getByRole('button', { name: '关闭' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const drawerB = await openUserDrawer(1);
    // 用户乙加载中时标题必须是用户乙，绝不出现用户甲的数据
    expect(drawerB).toHaveTextContent('学员乙 (learner-b@example.test)');
    expect(within(drawerB).queryByText(USER_A_ID)).toBeNull();
    expect(within(drawerB).queryByText('完成首课学习')).toBeNull();

    // 用户甲的慢重置响应此时返回，绝不污染用户乙抽屉
    userAResetDeferred.resolve({ data: { temporaryPassword: SYNTHETIC_TEMP_PASSWORD } });
    userBDetailDeferred.resolve({ data: USER_B_DETAIL });

    await within(drawerB).findByText(USER_B_ID);
    expect(within(drawerB).getByText('讲师徽章奖励')).toBeInTheDocument();
    expect(within(drawerB).queryByText(USER_A_ID)).toBeNull();
    expect(within(drawerB).queryByText('完成首课学习')).toBeNull();
    expect(within(drawerB).queryByDisplayValue(SYNTHETIC_TEMP_PASSWORD)).toBeNull();
    expect(within(drawerB).queryByDisplayValue(VALID_COURSE_UUID_1)).toBeNull();
  });
});
