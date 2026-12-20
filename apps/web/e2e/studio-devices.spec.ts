/**
 * QA 独立验收 T18 · 网页设备管理（Studio 设备）兼容性与跨账号隔离
 *
 * 契约来源：
 *   - apps/web/src/features/auth/StudioDevices.tsx（能力探测 / 列表 / 撤销）
 *   - apps/web/src/features/auth/BindingsPage.tsx（/dashboard/settings/bindings 入口）
 *   - apps/api/src/modules/auth/studio-devices.controller.ts / studio-devices.service.ts
 *   - packages/shared-types/src/studio-device.ts、docs/STUDIO_DEVICE_AUTH.md
 *
 * 明确不在本文件验收范围（不得据此声称已验收）：
 *   - 原生授权（系统浏览器回环、授权码 + PKCE、外部 AS、opaque 设备令牌）当前未实现，
 *     服务端 deviceLoginEnabled 恒为 false。本文件只验证「网页只读能力 + 列出/撤销已有会话」，
 *     以及旧服务 / 未知协议下保持 M1 网页交接、不发起任何连接。
 *   - 服务端会话表、撤销审计、并发与事务由后端在隔离 MySQL 上另做集成测试；
 *     本文件里的 /api/** 全部是本文件自己的替身，替身按 service 的过滤 / 排序 / 归属条件实现，
 *     替身行为不等于产品服务端验收。
 *
 * 隔离约束：
 *   - 所有 /api/** 由本文件的路由应答，绝不落到真实后端；
 *   - 非回环（127.0.0.1 / localhost 之外）的 http(s) 请求一律 abort 并记录到 externalCalls；
 *   - 全部为合成账号 / 合成会话，不使用真实账号、凭据或环境变量，不创建任何真实对象；
 *   - 只读断言 + 本次测试自己发起的撤销 / 解绑，清理只影响本文件的合成会话表；
 *   - 不 sleep、不依赖 production hook、不触碰无关组件。
 *
 * 覆盖：能力就绪（暂停新授权）/ 旧服务 404 / 未知协议 / 字段缺失；
 *      只列本账号未撤销且未过期会话、名称按文本渲染、权限文案、无创建连接入口、无凭据外泄；
 *      取消撤销零写入；确认撤销只发一次 DELETE 且刷新后仍消失；
 *      撤销失败不报成功、对话框保持打开、可原位重试；列表加载失败可重试；
 *      跨账号不可见、跨账号撤销不生效；未登录不请求设备接口；移动端可用性。
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

const BINDINGS_PATH = '/dashboard/settings/bindings';
const CAPS_PATH = '/api/v1/studio/capabilities';
const DEVICES_PATH = '/api/v1/auth/studio-devices';
const IDENTITIES_PATH = '/api/v1/auth/identities';
const TOKEN_PREFIX = 'fixture-';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_SCOPES = ['studio:self:read', 'studio:works:read', 'studio:works:submit'];

const OWNER_MACBOOK_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_DESKTOP_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_UNNAMED_ID = '33333333-3333-4333-8333-333333333333';

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

// ── 合成数据 ────────────────────────────────────────────────────────────────
type CapsMode = 'ready' | 'legacy' | 'unknown-protocol' | 'malformed';

interface Account {
  id: string;
  role: 'student' | 'admin' | 'instructor';
  name: string;
  email: string;
}

interface DeviceSession {
  id: string;
  userId: string;
  deviceName: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  revokedAt: string | null;
}

interface Identity {
  id: string;
  /** 仅 mock 使用：身份归属账号 */
  userId: string;
  provider: string;
  displayName?: string;
  linkedAt: string;
  lastUsedAt?: string;
  isPrimary?: boolean;
}

const owner: Account = {
  id: 'owner-a',
  role: 'student',
  name: '阿岚',
  email: 'owner-a@example.test',
};
const other: Account = {
  id: 'owner-b',
  role: 'student',
  name: '小舟',
  email: 'owner-b@example.test',
};
const admin: Account = {
  id: 'admin-1',
  role: 'admin',
  name: '管理员',
  email: 'admin@example.test',
};
const ACCOUNTS: Record<string, Account> = {
  [owner.id]: owner,
  [other.id]: other,
  [admin.id]: admin,
};

const PROVIDERS = [
  { id: 'email_password', label: '邮箱密码', type: 'email_password', enabled: true },
  { id: 'github', label: 'GitHub', type: 'oauth', enabled: true },
];

function seedSessions(): DeviceSession[] {
  const now = Date.now();
  const at = (offset: number) => new Date(now + offset).toISOString();
  return [
    {
      id: OWNER_MACBOOK_ID,
      userId: owner.id,
      deviceName: '阿岚的 MacBook',
      scopes: ['studio:self:read', 'studio:works:read', 'studio:works:submit'],
      createdAt: at(-3 * DAY),
      lastUsedAt: at(-2 * HOUR),
      expiresAt: at(20 * DAY),
      revokedAt: null,
    },
    {
      id: OWNER_DESKTOP_ID,
      userId: owner.id,
      deviceName: '阿岚的备用台式机',
      scopes: ['studio:works:read'],
      createdAt: at(-6 * DAY),
      lastUsedAt: null,
      expiresAt: at(10 * DAY),
      revokedAt: null,
    },
    {
      // 设备名带标签：只能按文本渲染；空权限应给出明确文案。
      id: OWNER_UNNAMED_ID,
      userId: owner.id,
      deviceName: '<b>未命名</b> 设备',
      scopes: [],
      createdAt: at(-9 * DAY),
      lastUsedAt: at(-8 * DAY),
      expiresAt: at(5 * DAY),
      revokedAt: null,
    },
    {
      // 已过期：service 的 expiresAt > now 过滤掉，页面不应出现。
      id: '44444444-4444-4444-8444-444444444444',
      userId: owner.id,
      deviceName: '已过期的旧设备',
      scopes: ['studio:self:read'],
      createdAt: at(-40 * DAY),
      lastUsedAt: at(-35 * DAY),
      expiresAt: at(-5 * DAY),
      revokedAt: null,
    },
    {
      // 已撤销：service 的 revokedAt = null 过滤掉，页面不应出现。
      id: '55555555-5555-4555-8555-555555555555',
      userId: owner.id,
      deviceName: '早已撤销的设备',
      scopes: ['studio:self:read'],
      createdAt: at(-30 * DAY),
      lastUsedAt: at(-29 * DAY),
      expiresAt: at(15 * DAY),
      revokedAt: at(-20 * DAY),
    },
    {
      id: '66666666-6666-4666-8666-666666666666',
      userId: other.id,
      deviceName: '小舟的 Studio',
      scopes: ['studio:self:read', 'studio:works:read'],
      createdAt: at(-2 * DAY),
      lastUsedAt: at(-1 * HOUR),
      expiresAt: at(25 * DAY),
      revokedAt: null,
    },
    {
      id: '77777777-7777-4777-8777-777777777777',
      userId: admin.id,
      deviceName: '管理员的设备',
      scopes: ['studio:works:submit'],
      createdAt: at(-1 * DAY),
      lastUsedAt: null,
      expiresAt: at(29 * DAY),
      revokedAt: null,
    },
  ];
}

function seedIdentities(): Identity[] {
  const now = Date.now();
  const at = (offset: number) => new Date(now + offset).toISOString();
  return [
    {
      id: 'ident-local-a',
      userId: owner.id,
      provider: 'email_password',
      linkedAt: at(-90 * DAY),
      lastUsedAt: at(-1 * HOUR),
      isPrimary: true,
    },
    {
      id: 'ident-github-a',
      userId: owner.id,
      provider: 'github',
      displayName: 'alan@example.test',
      linkedAt: at(-60 * DAY),
      lastUsedAt: at(-2 * DAY),
      isPrimary: false,
    },
    {
      id: 'ident-local-b',
      userId: other.id,
      provider: 'email_password',
      linkedAt: at(-45 * DAY),
      isPrimary: true,
    },
    {
      id: 'ident-local-admin',
      userId: admin.id,
      provider: 'email_password',
      linkedAt: at(-120 * DAY),
      isPrimary: true,
    },
  ];
}

// ── 替身 ────────────────────────────────────────────────────────────────────
interface MockState {
  user: Account | null;
  sessions: DeviceSession[];
  identities: Identity[];
  capsMode: CapsMode;
  deviceLoginEnabled: boolean;
  apiCalls: string[];
  /** 所有非 GET 的 /api 调用 */
  writeCalls: string[];
  /** 命中 studio / device 路径的调用（含能力探测） */
  studioCalls: string[];
  deviceListCalls: Array<{ userId: string; authorization: string }>;
  revokeCalls: Array<{ id: string; userId: string }>;
  identityDeletes: Array<{ id: string; userId: string }>;
  /** 落在 /api/** 但本替身没有显式处理的调用 */
  unexpectedCalls: string[];
  /** 被拦截的外网请求 */
  externalCalls: string[];
  failDeviceList: number;
  failRevokes: number;
}

interface InstallOptions {
  user?: Account | null;
  /** 跨账号用例把同一张合成会话表传给多个页面，撤销对所有页面可见 */
  sessions?: DeviceSession[];
  identities?: Identity[];
  capsMode?: CapsMode;
  deviceLoginEnabled?: boolean;
}

/** 与 studio-devices.service.ts 的 list() 保持一致：归属 + 未撤销 + 未过期 + createdAt desc / id asc。 */
function visibleSessions(sessions: DeviceSession[], userId: string) {
  return sessions
    .filter(
      (session) =>
        session.userId === userId &&
        session.revokedAt === null &&
        Date.parse(session.expiresAt) > Date.now(),
    )
    .sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id),
    )
    .map(({ id, deviceName, scopes, createdAt, lastUsedAt, expiresAt }) => ({
      id,
      deviceName,
      createdAt,
      lastUsedAt,
      expiresAt,
      scopes: ALLOWED_SCOPES.filter((scope) => scopes.includes(scope)),
    }));
}

/**
 * 拦截整个页面的网络：
 *   - 非回环 http(s) → abort（并记录）
 *   - /api/** → 由本文件应答
 *   - 其余同源资源 → 放行给本地 dev server
 */
async function installApi(page: Page, options: InstallOptions = {}): Promise<MockState> {
  const state: MockState = {
    user: options.user ?? null,
    sessions: options.sessions ?? seedSessions(),
    identities: options.identities ?? seedIdentities(),
    capsMode: options.capsMode ?? 'ready',
    deviceLoginEnabled: options.deviceLoginEnabled ?? false,
    apiCalls: [],
    writeCalls: [],
    studioCalls: [],
    deviceListCalls: [],
    revokeCalls: [],
    identityDeletes: [],
    unexpectedCalls: [],
    externalCalls: [],
    failDeviceList: 0,
    failRevokes: 0,
  };

  if (state.user) {
    await page.addInitScript((token: string) => {
      sessionStorage.setItem('aicourse.accessToken', token);
    }, TOKEN_PREFIX + state.user.id);
  }

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      await route.continue();
      return;
    }
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
      state.externalCalls.push(`${request.method()} ${url.href}`);
      await route.abort();
      return;
    }
    if (!url.pathname.startsWith('/api/')) {
      await route.continue();
      return;
    }

    const method = request.method();
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const call = `${method} ${path}`;
    state.apiCalls.push(call);
    if (method !== 'GET') state.writeCalls.push(call);
    if (path.includes('studio') || path.includes('device')) state.studioCalls.push(call);

    const json = (status: number, body: unknown) => route.fulfill({ status, json: body });
    const noContent = () => route.fulfill({ status: 204 });

    const authorization = request.headers()['authorization'] ?? '';
    const token = authorization.replace(/^Bearer\s+/i, '');
    const currentUser = token.startsWith(TOKEN_PREFIX)
      ? (ACCOUNTS[token.slice(TOKEN_PREFIX.length)] ?? null)
      : null;

    // ── 身份与站点基础数据 ────────────────────────────────────────────────
    if (path.endsWith('/auth/refresh')) {
      return state.user
        ? json(200, { user: state.user, accessToken: TOKEN_PREFIX + state.user.id })
        : json(401, { message: '未登录' });
    }
    if (path.endsWith('/users/me')) {
      return currentUser ? json(200, currentUser) : json(401, { message: '未登录' });
    }
    if (path.endsWith('/auth/providers')) return json(200, { providers: PROVIDERS });
    if (path === IDENTITIES_PATH) {
      if (method !== 'GET') {
        state.unexpectedCalls.push(call);
        return json(405, { message: '身份列表只读' });
      }
      if (!currentUser) return json(401, { message: '未登录' });
      return json(200, state.identities.filter((identity) => identity.userId === currentUser.id));
    }
    const identityMatch = path.match(new RegExp(`^${IDENTITIES_PATH}/([^/]+)$`));
    if (identityMatch) {
      if (method !== 'DELETE') {
        state.unexpectedCalls.push(call);
        return json(405, { message: '不支持的方法' });
      }
      if (!currentUser) return json(401, { message: '未登录' });
      const id = decodeURIComponent(identityMatch[1]);
      state.identityDeletes.push({ id, userId: currentUser.id });
      const index = state.identities.findIndex(
        (identity) => identity.id === id && identity.userId === currentUser.id,
      );
      if (index >= 0) state.identities.splice(index, 1);
      return noContent();
    }

    // ── Studio 设备能力（只读公开）────────────────────────────────────────
    if (path === CAPS_PATH) {
      if (method !== 'GET') {
        state.unexpectedCalls.push(call);
        return json(405, { message: '能力端点只读' });
      }
      if (state.capsMode === 'legacy') {
        return json(404, { statusCode: 404, message: 'Cannot GET /api/v1/studio/capabilities' });
      }
      if (state.capsMode === 'unknown-protocol') {
        return json(200, {
          protocolVersion: 2,
          deviceLoginEnabled: true,
          exactReceiptsEnabled: true,
          newSubmissionsEnabled: true,
        });
      }
      if (state.capsMode === 'malformed') {
        return json(200, { protocolVersion: 1, deviceLoginEnabled: false });
      }
      return json(200, {
        protocolVersion: 1,
        deviceLoginEnabled: state.deviceLoginEnabled,
        exactReceiptsEnabled: false,
        newSubmissionsEnabled: false,
      });
    }

    // ── 设备会话：列出 / 撤销 ─────────────────────────────────────────────
    if (path === DEVICES_PATH) {
      if (method !== 'GET') {
        state.unexpectedCalls.push(call);
        return json(405, { message: '不支持的方法' });
      }
      if (!currentUser) return json(401, { message: '未登录' });
      state.deviceListCalls.push({ userId: currentUser.id, authorization });
      if (state.failDeviceList > 0) {
        state.failDeviceList -= 1;
        return json(502, { message: '设备列表暂不可用' });
      }
      return json(200, visibleSessions(state.sessions, currentUser.id));
    }

    const revokeMatch = path.match(new RegExp(`^${DEVICES_PATH}/([^/]+)$`));
    if (revokeMatch) {
      if (method !== 'DELETE') {
        state.unexpectedCalls.push(call);
        return json(405, { message: '不支持的方法' });
      }
      if (!currentUser) return json(401, { message: '未登录' });
      const id = decodeURIComponent(revokeMatch[1]);
      state.revokeCalls.push({ id, userId: currentUser.id });
      if (state.failRevokes > 0) {
        state.failRevokes -= 1;
        return json(503, { message: '撤销服务暂不可用' });
      }
      // 与 service.revoke() 的 where 条件一致：id + 本人 + 未撤销 + 未过期；
      // 非 UUID / 他人会话 / 已撤销 / 已过期都是幂等空操作（仍返回 204）。
      if (UUID_PATTERN.test(id)) {
        const target = state.sessions.find(
          (session) =>
            session.id === id &&
            session.userId === currentUser.id &&
            session.revokedAt === null &&
            Date.parse(session.expiresAt) > Date.now(),
        );
        if (target) target.revokedAt = new Date().toISOString();
      }
      return noContent();
    }

    // ── 页面与布局的只读依赖 ──────────────────────────────────────────────
    if (path.endsWith('/site-settings') || path.endsWith('/page-settings')) return json(200, {});
    if (path.endsWith('/i18n/messages')) return json(200, { locale: 'zh-CN', messages: {} });
    if (path.endsWith('/footer-columns') || path.endsWith('/top-nav') || path.endsWith('/auth-providers')) {
      return json(200, []);
    }
    if (path.endsWith('/chat/capabilities')) return json(200, { enabled: false });
    if (path.endsWith('/ai-personal-courses/capabilities')) return json(200, { enabled: false });
    if (path.endsWith('/hackathons')) return json(200, []);

    // 其它 API 一律 404，绝不回落真实后端。
    state.unexpectedCalls.push(call);
    return json(404, { message: `未 mock: ${path}` });
  });

  return state;
}

// ── 选择器与等待 ────────────────────────────────────────────────────────────
async function openBindings(page: Page) {
  await page.goto(BINDINGS_PATH);
  await expect(
    page.getByRole('heading', { level: 1, name: '绑定第三方账号,登录更便捷' }),
  ).toBeVisible();
}

function devicesRegion(page: Page): Locator {
  return page.getByRole('region', { name: 'Studio 设备' });
}

function deviceRow(page: Page, deviceName: string): Locator {
  return devicesRegion(page).getByRole('listitem').filter({ hasText: deviceName });
}

function revokeButton(page: Page, deviceName: string): Locator {
  return deviceRow(page, deviceName).getByRole('button', { name: `撤销授权 ${deviceName}` });
}

function revokeDialog(page: Page): Locator {
  return page.getByRole('alertdialog', { name: '撤销该设备的授权?' });
}

function toast(page: Page, message: string): Locator {
  return page.getByRole('status').filter({ hasText: message });
}

function revokeResponse(page: Page, id: string) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'DELETE' &&
      url.pathname.replace(/\/+$/, '') === `${DEVICES_PATH}/${id}`
    );
  });
}

/** 命中设备 / 授权 / 令牌路径却未被替身显式处理的调用 —— 出现即说明页面发起了契约外请求。 */
function riskyCalls(state: MockState): string[] {
  return state.unexpectedCalls.filter((call) =>
    /studio|device|oauth|authoriz|link\/start|token/i.test(call),
  );
}

// ════════════════════════════════════════════════════════════════════════════
// 展示与只读边界
// ════════════════════════════════════════════════════════════════════════════
test.describe('Studio 设备 · 网页管理', () => {
  test('能力就绪：只列本账号未撤销且未过期的会话，名称/权限/时间如实展示，无创建入口、无凭据外泄', async ({
    page,
  }) => {
    const state = await installApi(page, { user: owner });
    await openBindings(page);

    const region = devicesRegion(page);
    const rows = region.getByRole('listitem');
    // service 排序：createdAt desc（MacBook → 台式机 → 未命名），过期与已撤销会话不出现。
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('阿岚的 MacBook');
    await expect(rows.nth(1)).toContainText('阿岚的备用台式机');
    await expect(rows.nth(2)).toContainText('<b>未命名</b> 设备');
    await expect(region).not.toContainText('已过期的旧设备');
    await expect(region).not.toContainText('早已撤销的设备');

    // 展示权限：已知 scope 给中文文案，未知 scope 服务端已过滤，空权限给明确文案。
    await expect(rows.nth(0)).toContainText('授权能力');
    await expect(rows.nth(0)).toContainText('读取账号信息、读取你的作品、提交作品');
    await expect(rows.nth(1)).toContainText('读取你的作品');
    await expect(rows.nth(2)).toContainText('无有效权限');

    // 展示时间：连接于 / 上次使用 / 从未使用 / 到期。
    await expect(rows.nth(0)).toContainText('连接于');
    await expect(rows.nth(0)).toContainText('上次使用');
    await expect(rows.nth(0)).toContainText('到期');
    await expect(rows.nth(1)).toContainText('从未使用');

    // 设备名只按文本渲染，不解析 HTML。
    await expect(rows.nth(2).locator('b')).toHaveCount(0);

    // 不展示任何会话标识 / 凭据。
    for (const session of state.sessions.filter((item) => item.userId === owner.id)) {
      await expect(region).not.toContainText(session.id);
    }

    // 区域内唯一的操作是逐台撤销：没有任何「连接 / 授权新设备」入口。
    await expect(region.getByRole('button')).toHaveCount(3);
    await expect(revokeButton(page, '阿岚的 MacBook')).toBeVisible();
    await expect(region).toContainText('本页面只管理已授权的设备会话');

    // 列表按令牌归属返回，且只发生只读调用。
    expect(state.deviceListCalls.length).toBeGreaterThan(0);
    expect(new Set(state.deviceListCalls.map((call) => call.userId))).toEqual(new Set([owner.id]));
    expect(
      state.deviceListCalls.every(
        (call) => call.authorization === `Bearer ${TOKEN_PREFIX}${owner.id}`,
      ),
    ).toBe(true);
    expect(state.studioCalls).toContain(`GET ${CAPS_PATH}`);
    expect(state.studioCalls).toContain(`GET ${DEVICES_PATH}`);
    expect(state.studioCalls.filter((call) => !call.startsWith('GET '))).toEqual([]);
    expect(state.revokeCalls).toEqual([]);
  });

  test('取消撤销不产生任何写请求（取消按钮与 Esc 都能关闭确认框）', async ({ page }) => {
    const state = await installApi(page, { user: owner });
    await openBindings(page);

    await revokeButton(page, '阿岚的 MacBook').click();
    const dialog = revokeDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('阿岚的 MacBook');
    await expect(dialog).toContainText('读取账号信息、读取你的作品、提交作品');
    await dialog.getByRole('button', { name: '取消' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(deviceRow(page, '阿岚的 MacBook')).toBeVisible();

    await revokeButton(page, '阿岚的备用台式机').click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(deviceRow(page, '阿岚的备用台式机')).toBeVisible();

    expect(state.revokeCalls).toEqual([]);
    expect(state.studioCalls.filter((call) => !call.startsWith('GET '))).toEqual([]);
    expect(state.writeCalls.filter((call) => call.includes('studio'))).toEqual([]);
  });

  test('确认撤销：只发一次 DELETE，成功后刷新仍消失，其余设备与另一账号不受影响', async ({
    page,
  }) => {
    const sessions = seedSessions();
    const state = await installApi(page, { user: owner, sessions });
    await openBindings(page);

    // 站点当前暂停新的设备授权：已有会话仍可管理。
    const region = devicesRegion(page);
    await expect(region).toContainText('站点当前暂停新的 Studio 设备授权');

    const peer = await page.context().newPage();
    const peerState = await installApi(peer, { user: other, sessions });
    await openBindings(peer);
    await expect(devicesRegion(peer).getByRole('listitem')).toHaveCount(1);

    await revokeButton(page, '阿岚的 MacBook').click();
    const dialog = revokeDialog(page);
    const deleted = revokeResponse(page, OWNER_MACBOOK_ID);
    await dialog.getByRole('button', { name: '确认撤销' }).click();
    await deleted;

    await expect(dialog).toHaveCount(0);
    await expect(deviceRow(page, '阿岚的 MacBook')).toHaveCount(0);
    await expect(toast(page, '已撤销该设备的授权')).toBeVisible();
    await expect(devicesRegion(page).getByRole('listitem')).toHaveCount(2);

    // 刷新后从服务端重读：撤销已落库，设备不再出现。
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: '绑定第三方账号,登录更便捷' })).toBeVisible();
    await expect(deviceRow(page, '阿岚的 MacBook')).toHaveCount(0);
    await expect(deviceRow(page, '阿岚的备用台式机')).toBeVisible();
    await expect(deviceRow(page, '<b>未命名</b> 设备')).toBeVisible();

    // 另一账号不受影响。
    await peer.reload();
    await expect(deviceRow(peer, '小舟的 Studio')).toBeVisible();
    expect(peerState.revokeCalls).toEqual([]);

    expect(state.revokeCalls).toEqual([{ id: OWNER_MACBOOK_ID, userId: owner.id }]);
    await peer.close();
  });

  test('撤销失败：不报成功、确认框保持打开、设备仍在，可原位重试成功', async ({ page }) => {
    const state = await installApi(page, { user: owner });
    state.failRevokes = 1;
    await openBindings(page);

    await revokeButton(page, '阿岚的备用台式机').click();
    const dialog = revokeDialog(page);
    const failed = revokeResponse(page, OWNER_DESKTOP_ID);
    await dialog.getByRole('button', { name: '确认撤销' }).click();
    await failed;

    await expect(toast(page, '撤销服务暂不可用')).toBeVisible();
    await expect(toast(page, '已撤销该设备的授权')).toHaveCount(0);
    await expect(dialog).toBeVisible();
    await expect(deviceRow(page, '阿岚的备用台式机')).toBeVisible();
    expect(state.revokeCalls).toEqual([{ id: OWNER_DESKTOP_ID, userId: owner.id }]);

    const retried = revokeResponse(page, OWNER_DESKTOP_ID);
    await dialog.getByRole('button', { name: '确认撤销' }).click();
    await retried;

    await expect(dialog).toHaveCount(0);
    await expect(deviceRow(page, '阿岚的备用台式机')).toHaveCount(0);
    await expect(toast(page, '已撤销该设备的授权')).toBeVisible();
    expect(state.revokeCalls).toEqual([
      { id: OWNER_DESKTOP_ID, userId: owner.id },
      { id: OWNER_DESKTOP_ID, userId: owner.id },
    ]);
  });

  test('设备列表加载失败：给出明确错误与重试入口，重试后恢复，期间无任何写入', async ({ page }) => {
    const state = await installApi(page, { user: owner });
    state.failDeviceList = 1;
    await openBindings(page);

    const alert = page.getByRole('alert');
    await expect(alert).toContainText('设备列表暂不可用');
    await expect(devicesRegion(page).getByRole('listitem')).toHaveCount(0);
    expect(state.revokeCalls).toEqual([]);

    await alert.getByRole('button', { name: '重试' }).click();
    await expect(devicesRegion(page).getByRole('listitem')).toHaveCount(3);
    await expect(alert).toHaveCount(0);
    expect(state.revokeCalls).toEqual([]);
    expect(state.studioCalls.filter((call) => !call.startsWith('GET '))).toEqual([]);
  });

  test('跨账号隔离：互不可见，用自己令牌撤销他人会话不生效', async ({ page }) => {
    const sessions = seedSessions();
    const state = await installApi(page, { user: owner, sessions });
    await openBindings(page);

    await expect(devicesRegion(page).getByRole('listitem')).toHaveCount(3);
    await expect(devicesRegion(page)).not.toContainText('小舟的 Studio');
    await expect(devicesRegion(page)).not.toContainText('管理员的设备');

    const peer = await page.context().newPage();
    const peerState = await installApi(peer, { user: other, sessions });
    await openBindings(peer);
    await expect(devicesRegion(peer).getByRole('listitem')).toHaveCount(1);
    await expect(devicesRegion(peer)).not.toContainText('阿岚的 MacBook');
    await expect(devicesRegion(peer)).not.toContainText('管理员的设备');
    // 页面上没有任何指向他人会话的撤销入口。
    await expect(devicesRegion(peer).getByRole('button')).toHaveCount(1);

    const adminPage = await page.context().newPage();
    await installApi(adminPage, { user: admin, sessions });
    await openBindings(adminPage);
    // 管理员也不因为角色看到别人的设备。
    await expect(devicesRegion(adminPage).getByRole('listitem')).toHaveCount(1);
    await expect(devicesRegion(adminPage)).toContainText('管理员的设备');

    // 小舟用自己的令牌直接撤销阿岚的会话：替身按 service 的 (id, userId) 条件处理，
    // 应为幂等空操作 —— 这里验证的是替身与前端都不跨账号生效，不代表产品服务端验收。
    const status = await peer.evaluate(
      async ({ url, token }) => {
        const response = await fetch(url, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        return response.status;
      },
      {
        url: `${DEVICES_PATH}/${OWNER_MACBOOK_ID}`,
        token: `${TOKEN_PREFIX}${other.id}`,
      },
    );
    expect(status).toBe(204);
    expect(peerState.revokeCalls).toEqual([{ id: OWNER_MACBOOK_ID, userId: other.id }]);

    await page.reload();
    await expect(deviceRow(page, '阿岚的 MacBook')).toBeVisible();
    await expect(devicesRegion(page).getByRole('listitem')).toHaveCount(3);
    expect(state.revokeCalls).toEqual([]);

    await peer.close();
    await adminPage.close();
  });

  test('旧服务与未知协议：显示不支持说明，不请求设备列表、不发任何写入', async ({ page }) => {
    for (const capsMode of ['legacy', 'unknown-protocol', 'malformed'] as const) {
      const actor = await page.context().newPage();
      const state = await installApi(actor, { user: owner, capsMode });
      await openBindings(actor);

      const region = devicesRegion(actor);
      await expect(region).toContainText('当前服务未开放 Studio 设备连接');
      await expect(region).toContainText('你已有的账号绑定不受影响');
      await expect(region.getByRole('listitem')).toHaveCount(0);
      await expect(region.getByRole('button')).toHaveCount(0);

      // 能力探测可能被 React StrictMode 重复触发，但只允许出现这一种只读调用。
      expect(new Set(state.studioCalls), capsMode).toEqual(new Set([`GET ${CAPS_PATH}`]));
      expect(state.deviceListCalls, capsMode).toEqual([]);
      expect(state.revokeCalls, capsMode).toEqual([]);
      expect(state.studioCalls.filter((call) => !call.startsWith('GET ')), capsMode).toEqual([]);
      await actor.close();
    }
  });

  test('旧服务下原网页绑定仍可用：身份列表照常展示并可解绑', async ({ page }) => {
    const state = await installApi(page, { user: owner, capsMode: 'legacy' });
    await openBindings(page);

    await expect(page.getByRole('listitem').filter({ hasText: '主登录' })).toBeVisible();
    await expect(
      page.getByRole('listitem').filter({ hasText: 'GitHub · alan@example.test' }),
    ).toBeVisible();

    await page.getByRole('button', { name: '解绑', exact: true }).click();
    const dialog = page.getByRole('alertdialog', { name: '确认解绑?' });
    await dialog.getByRole('button', { name: '确认解绑' }).click();

    await expect(toast(page, '已解绑')).toBeVisible();
    await expect(page.getByRole('button', { name: '解绑', exact: true })).toHaveCount(0);
    expect(state.identityDeletes).toEqual([{ id: 'ident-github-a', userId: owner.id }]);
    // 设备能力不支持时，设备相关端点始终零调用（能力探测除外）。
    expect(new Set(state.studioCalls)).toEqual(new Set([`GET ${CAPS_PATH}`]));
    expect(state.deviceListCalls).toEqual([]);
    expect(state.revokeCalls).toEqual([]);
  });

  test('未登录：跳登录页，不请求任何设备接口', async ({ page }) => {
    const state = await installApi(page, { user: null });
    await page.goto(BINDINGS_PATH);

    await expect(page).toHaveURL(/\/auth\/login\?from=/);
    expect(state.studioCalls).toEqual([]);
    expect(state.deviceListCalls).toEqual([]);
    expect(state.revokeCalls).toEqual([]);
    expect(state.identityDeletes).toEqual([]);
  });

  test('移动端：设备区可操作、无横向溢出，撤销流程可完成', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅移动端 project 验证');
    const state = await installApi(page, { user: owner });
    await openBindings(page);

    const region = devicesRegion(page);
    await expect(region.getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('navigation', { name: '主导航' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await revokeButton(page, '阿岚的备用台式机').click();
    const dialog = revokeDialog(page);
    await expect(dialog).toBeVisible();
    const deleted = revokeResponse(page, OWNER_DESKTOP_ID);
    await dialog.getByRole('button', { name: '确认撤销' }).click();
    await deleted;

    await expect(deviceRow(page, '阿岚的备用台式机')).toHaveCount(0);
    await expect(region.getByRole('listitem')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(state.revokeCalls).toEqual([{ id: OWNER_DESKTOP_ID, userId: owner.id }]);
  });

  test('隔离：无外网请求、无契约外的设备/授权调用、无真实后端写入', async ({ page }) => {
    const state = await installApi(page, { user: owner });
    await openBindings(page);

    await revokeButton(page, '阿岚的 MacBook').click();
    const deleted = revokeResponse(page, OWNER_MACBOOK_ID);
    await revokeDialog(page).getByRole('button', { name: '确认撤销' }).click();
    await deleted;
    await expect(deviceRow(page, '阿岚的 MacBook')).toHaveCount(0);

    expect(state.externalCalls, '设备管理页发起了外网请求').toEqual([]);
    expect(riskyCalls(state), '出现了契约外的设备/授权/令牌调用').toEqual([]);
    expect(state.studioCalls.filter((call) => !call.startsWith('GET '))).toEqual([
      `DELETE ${DEVICES_PATH}/${OWNER_MACBOOK_ID}`,
    ]);
    expect(state.apiCalls).toContain(`GET ${CAPS_PATH}`);
    expect(state.apiCalls).toContain(`GET ${DEVICES_PATH}`);
    // 除本次撤销外没有其它写入（登录 / 刷新 / 登出属于会话维持，不属于业务写入）。
    const businessWrites = state.writeCalls.filter(
      (call) => !/^POST \/api\/v1\/auth\/(refresh|logout)$/.test(call),
    );
    expect(businessWrites).toEqual([`DELETE ${DEVICES_PATH}/${OWNER_MACBOOK_ID}`]);
  });
});
