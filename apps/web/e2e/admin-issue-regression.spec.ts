/**
 * 后台回归 —— #55 / #61 / #66 / #67 桌面端验收
 *
 * 约束:
 *   - 全部 API 走 page.route 合成数据, 不接任何真实服务、不用真实账号、不发外网请求;
 *   - 登录态用 sessionStorage 注入(与 admin-hackathon-ui.spec.ts 同一套 mock 方式);
 *   - 本文件只新增, 不改动其他文件; 由负责人本地跑, 这里不启动服务。
 *
 * 断言口径: 以验收目标为准, 不写死「前端新加的文案」。
 *   - 能用结构(href / role / 请求体)判定的, 一律用结构;
 *   - 定位不到即视为产品缺陷, 不放宽断言。
 *
 * 2026-12-13 首次 Playwright 反馈后的修正:
 *   - #55: AdminField 的 label 里带 aria-hidden 的必填星号, getByLabel('标题', exact) 命中不到;
 *     改用 getByRole('textbox', { name: '标题', exact: true })。保存按钮在报名表面板内,
 *     直接按可访问名「保存报名设置」精确点击, 不再走 tabpanel 定位;
 *     断言收紧为 PATCH 请求体不得出现 title 键。
 *   - #67: 议题只涉及讲师搜索空态, 删除无关的用户搜索清空用例;
 *     「清空」控件名排除「密码」, 避免误点「重置密码」。
 *   - #66: 草稿行允许出现「发布后可预览」说明文字, 但不得有任何预览链接/按钮。
 *
 * 合成数据只存在于本用例的 route handler 内存里, 结束后随 context 销毁, 无需清理。
 */
import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

const TOKEN = 'local-issue-regression-token';

const ADMIN_ME = {
  id: 'admin-regression',
  name: '回归管理员',
  email: 'admin@example.test',
  role: 'admin',
};

// ---------------------------------------------------------------------------
// 通用工具
// ---------------------------------------------------------------------------

async function signIn(page: Page) {
  await page.addInitScript((token) => {
    sessionStorage.setItem('aicourse.accessToken', token);
  }, TOKEN);
}

/**
 * 统一 API mock: 命中 handler 就用它返回, 没命中(返回 undefined)回空数组。
 * 任何未 mock 的真实请求都不会发出 —— 全部 **\/api\/** 都被拦截。
 */
async function mockApi(
  page: Page,
  handler: (request: Request, url: URL) => unknown | Promise<unknown>,
) {
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const data = await handler(request, url);
    await route.fulfill({ json: data === undefined ? [] : data });
  });
}

/** 登录态相关请求(/users/me 与 refresh), 各用例共用。 */
function sessionResponse(url: URL): unknown {
  if (url.pathname === '/api/v1/users/me') return ADMIN_ME;
  if (url.pathname.endsWith('/auth/refresh')) return { accessToken: TOKEN, user: ADMIN_ME };
  return undefined;
}

/** 桌面后台: AdminLayout 在 <md 视口整页拦截, 移动端没有后台可测。 */
function desktopOnly(isMobile: boolean | undefined) {
  test.skip(Boolean(isMobile), 'admin layout requires desktop viewport');
}

interface PageSlice<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  offset: number;
}

/**
 * 服务端分页切片: 同时认 page / offset / skip 三种约定, 前端用哪种都能翻页。
 * 缺省 limit 取 20 —— 若前端仍不传 limit, 101 条会落成多页, 「下一页」必须存在。
 */
function paginate<T>(items: T[], url: URL, defaultLimit = 20): PageSlice<T> {
  const rawLimit = Number(url.searchParams.get('limit') ?? defaultLimit);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : defaultLimit;
  const offsetParam = url.searchParams.get('offset') ?? url.searchParams.get('skip');
  const offset =
    offsetParam !== null && offsetParam !== ''
      ? Math.max(Number(offsetParam) || 0, 0)
      : (Math.max(Number(url.searchParams.get('page') ?? 1) || 1, 1) - 1) * limit;
  const total = items.length;
  return {
    items: items.slice(offset, offset + limit),
    total,
    page: Math.floor(offset / limit) + 1,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
    offset,
  };
}

/** 该请求是否已经翻到第二页(任一约定)。 */
function isSecondPageRequest(url: URL, firstUrl: URL): boolean {
  if (url.pathname !== firstUrl.pathname) return false;
  const page = Number(url.searchParams.get('page') ?? 1) || 1;
  const offset = Number(url.searchParams.get('offset') ?? url.searchParams.get('skip') ?? 0) || 0;
  const firstPage = Number(firstUrl.searchParams.get('page') ?? 1) || 1;
  const firstOffset = Number(firstUrl.searchParams.get('offset') ?? firstUrl.searchParams.get('skip') ?? 0) || 0;
  if (page >= 2 && page !== firstPage) return true;
  return offset > 0 && offset !== firstOffset;
}

/** 「下一页」控件: 按钮或链接, 名称覆盖常见写法, 不依赖具体新文案。 */
function nextPageControl(page: Page) {
  const name = /下一页|下一頁|下页|next|›|»|→/i;
  return page
    .getByRole('button', { name })
    .or(page.getByRole('link', { name }))
    .first();
}

/**
 * 搜索无结果时的「清空」控件。
 * 名称必须含清空/清除/重置/clear, 且不得含「密码」—— 宁可命中不到(判缺陷),
 * 也不能误点「重置密码」这类破坏性操作。
 */
function clearSearchControl(page: Page) {
  const name = /^(?!.*密码).*(清空|清除|重置|clear).*$/i;
  return page
    .getByRole('button', { name })
    .or(page.getByRole('link', { name }))
    .first();
}

// ---------------------------------------------------------------------------
// 合成数据
// ---------------------------------------------------------------------------

const TOTAL_ITEMS = 101;

function makeUsers(count = TOTAL_ITEMS) {
  return Array.from({ length: count }, (_, i) => {
    const index = String(i + 1).padStart(3, '0');
    return {
      id: `user-${index}`,
      name: `回归用户 ${index}`,
      email: `user${index}@example.test`,
      role: 'student',
      createdAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
      isHackathonParticipant: false,
    };
  });
}

function makeInstructors(count = TOTAL_ITEMS) {
  return Array.from({ length: count }, (_, i) => {
    const index = String(i + 1).padStart(3, '0');
    return {
      id: `instructor-${index}`,
      slug: `regression-instructor-${index}`,
      name: `回归讲师 ${index}`,
      nameEn: null,
      title: '回归讲师',
      company: null,
      headline: null,
      avatarUrl: null,
      publishedAt: '2026-01-01T00:00:00.000Z',
      orderIndex: i,
      expertiseLinks: [],
      _count: { courseLinks: 0 },
      studentCount: 0,
      completionRate: 0,
      averageRating: 0,
      reviewCount: 0,
    };
  });
}

const NO_MATCH_KEYWORD = '不存在的回归关键词-ZZZ';

function matchesKeyword(keyword: string, ...haystack: Array<string | null | undefined>) {
  const q = keyword.trim().toLowerCase();
  if (!q) return true;
  return haystack.some((value) => (value ?? '').toLowerCase().includes(q));
}

/** 讲师列表 mock(列表请求 + 专长), #61 / #67 共用。 */
function instructorListResponse(instructors: ReturnType<typeof makeInstructors>, url: URL) {
  const keyword = url.searchParams.get('search') ?? '';
  const filtered = instructors.filter((inst) =>
    matchesKeyword(keyword, inst.name, inst.slug, inst.title, inst.headline),
  );
  const slice = paginate(filtered, url);
  return {
    items: slice.items,
    data: slice.items,
    total: slice.total,
    page: slice.page,
    limit: slice.limit,
    totalPages: slice.totalPages,
  };
}

// ---------------------------------------------------------------------------
// #55 编辑已发布活动: 改标题 → 切「报名表」保存, 请求不得带草稿标题
// ---------------------------------------------------------------------------

test.describe('#55 报名表保存不携带基础信息草稿标题', () => {
  const ACTIVITY_ID = 'regression-55';
  const SERVER_TITLE = '服务端已发布标题';
  const DRAFT_TITLE = '本地未保存草稿标题';

  test('保存报名表不带草稿标题, 回基础信息草稿保留, reload 后仍是旧标题', async ({ page, isMobile }) => {
    desktopOnly(isMobile);
    await signIn(page);

    // 服务端活动: 已发布。PATCH 只按请求体改服务端副本 —— 若前端把草稿标题带上,
    // 服务端标题就会被改掉, 下面的 reload 断言会失败(这正是要抓的缺陷)。
    let server: Record<string, unknown> = {
      id: ACTIVITY_ID,
      title: SERVER_TITLE,
      tagline: null,
      description: '回归用已发布活动',
      status: 'active',
      channel: 'open',
      eventFormat: 'online',
      location: '',
      bannerUrl: '',
      portraitBannerUrl: null,
      rules: '',
      prizes: '',
      isFeatured: false,
      featuredOrder: 0,
      published: true,
      startDate: '2027-03-01T00:00:00.000Z',
      endDate: '2027-03-10T00:00:00.000Z',
      registerStartAt: null,
      registerDeadline: null,
      submissionDeadline: null,
      registrationMode: 'internal',
      registrationFields: [],
      registrationUrl: '',
      registrationLabel: '',
      allowInvitations: true,
      inviteRewardEnabled: false,
      inviteRewardPoints: 0,
      _count: { registrations: 0 },
    };

    const patchBodies: Array<Record<string, unknown>> = [];

    await mockApi(page, async (request, url) => {
      const session = sessionResponse(url);
      if (session) return session;
      if (url.pathname === '/api/v1/hackathons' && request.method() === 'GET') return [server];
      if (url.pathname === `/api/v1/hackathons/${ACTIVITY_ID}`) {
        if (request.method() === 'GET') return server;
        if (request.method() === 'PATCH' || request.method() === 'PUT') {
          const body = (request.postDataJSON() ?? {}) as Record<string, unknown>;
          patchBodies.push(body);
          server = { ...server, ...body };
          return server;
        }
      }
      return undefined;
    });

    await page.goto(`/admin/hackathons/${ACTIVITY_ID}`);

    const titleInput = page.getByRole('textbox', { name: '标题', exact: true });
    await expect(titleInput).toHaveValue(SERVER_TITLE);

    // ① 在「基础信息」里改标题, 但不保存 —— 只是本地草稿
    await titleInput.fill(DRAFT_TITLE);
    await expect(titleInput).toHaveValue(DRAFT_TITLE);

    // ② 切到「报名表」并保存
    await page.getByRole('tab', { name: '报名表', exact: true }).click();

    const patchRequest = page.waitForRequest(
      (request) =>
        ['PATCH', 'PUT'].includes(request.method()) &&
        new URL(request.url()).pathname === `/api/v1/hackathons/${ACTIVITY_ID}`,
    );
    await page.getByRole('button', { name: '保存报名设置', exact: true }).click();
    await patchRequest;
    await expect.poll(() => patchBodies.length, { message: '报名表保存必须发出一次更新请求' }).toBeGreaterThan(0);

    // ③ 请求体里不得出现 title 键(报名表分区不负责标题), 也不得夹带草稿标题
    const body = patchBodies[patchBodies.length - 1];
    expect(body, '保存报名表时不得提交标题字段').not.toHaveProperty('title');
    expect(
      JSON.stringify(body),
      '保存报名表时不得把「基础信息」的未保存草稿标题一起提交',
    ).not.toContain(DRAFT_TITLE);

    // ④ 回到「基础信息」, 草稿必须还在(保存报名表不能吞掉草稿)
    await page.getByRole('tab', { name: '基础信息', exact: true }).click();
    await expect(page.getByRole('textbox', { name: '标题', exact: true })).toHaveValue(DRAFT_TITLE);

    // ⑤ reload 后回到服务端旧标题(草稿从未被发布)
    await page.reload();
    await expect(page.getByRole('textbox', { name: '标题', exact: true })).toHaveValue(SERVER_TITLE);
  });
});

// ---------------------------------------------------------------------------
// #61 用户 / 讲师各 101 条: 必须有下一页, 且翻页发出分页请求
// ---------------------------------------------------------------------------

test.describe('#61 列表分页(101 条)', () => {
  test('用户列表 101 条: 出现下一页, 点击后发出分页请求并渲染第二页数据', async ({ page, isMobile }) => {
    desktopOnly(isMobile);
    await signIn(page);

    const users = makeUsers();
    const listUrls: URL[] = [];

    await mockApi(page, (request, url) => {
      const session = sessionResponse(url);
      if (session) return session;
      if (url.pathname === '/api/v1/users' && request.method() === 'GET') {
        listUrls.push(url);
        const keyword = url.searchParams.get('search') ?? '';
        const filtered = users.filter((user) => matchesKeyword(keyword, user.name, user.email));
        const slice = paginate(filtered, url);
        // 同时给 data / items 两种形状, 前端用哪种都能解析
        return {
          data: slice.items,
          items: slice.items,
          total: slice.total,
          page: slice.page,
          limit: slice.limit,
          totalPages: slice.totalPages,
          meta: { total: slice.total, page: slice.page, limit: slice.limit, totalPages: slice.totalPages },
        };
      }
      return undefined;
    });

    await page.goto('/admin/users');
    await expect(page.getByText('回归用户 001', { exact: true })).toBeVisible();
    await expect.poll(() => listUrls.length, { message: '用户列表必须发起列表请求' }).toBeGreaterThan(0);

    const firstUrl = listUrls[0];
    const firstLimit = paginate(users, firstUrl).limit;
    const secondPageFirst = users[firstLimit];
    expect(secondPageFirst, '合成数据必须足够翻到第二页').toBeTruthy();

    const next = nextPageControl(page);
    await expect(next, '101 条数据时必须有可用的「下一页」入口').toBeVisible();
    await expect(next).toBeEnabled();

    const before = listUrls.length;
    await next.click();

    await expect
      .poll(
        () => listUrls.slice(before).some((url) => isSecondPageRequest(url, firstUrl)),
        { message: '点击下一页必须发出带分页参数(第二页)的新请求' },
      )
      .toBe(true);

    await expect(
      page.getByText(secondPageFirst.name, { exact: true }),
      '第二页首条数据必须渲染出来',
    ).toBeVisible();
  });

  test('讲师列表 101 条: 出现下一页, 点击后发出分页请求并渲染第二页数据', async ({ page, isMobile }) => {
    desktopOnly(isMobile);
    await signIn(page);

    const instructors = makeInstructors();
    const listUrls: URL[] = [];

    await mockApi(page, (request, url) => {
      const session = sessionResponse(url);
      if (session) return session;
      if (url.pathname === '/api/v1/instructors/expertises') return [];
      if (url.pathname === '/api/v1/admin/instructors' && request.method() === 'GET') {
        listUrls.push(url);
        return instructorListResponse(instructors, url);
      }
      return undefined;
    });

    await page.goto('/admin/instructors');
    await expect(page.getByText('回归讲师 001', { exact: true })).toBeVisible();
    await expect.poll(() => listUrls.length, { message: '讲师列表必须发起列表请求' }).toBeGreaterThan(0);

    const firstUrl = listUrls[0];
    const firstLimit = paginate(instructors, firstUrl).limit;
    const secondPageFirst = instructors[firstLimit];
    expect(secondPageFirst, '合成数据必须足够翻到第二页').toBeTruthy();

    const next = nextPageControl(page);
    await expect(next, '101 条数据时必须有可用的「下一页」入口').toBeVisible();
    await expect(next).toBeEnabled();

    const before = listUrls.length;
    await next.click();

    await expect
      .poll(
        () => listUrls.slice(before).some((url) => isSecondPageRequest(url, firstUrl)),
        { message: '点击下一页必须发出带分页参数(第二页)的新请求' },
      )
      .toBe(true);

    await expect(
      page.getByText(secondPageFirst.name, { exact: true }),
      '第二页首条数据必须渲染出来',
    ).toBeVisible();
  });
});

// ---------------------------------------------------------------------------
// #66 草稿无预览入口, 已发布可预览
// ---------------------------------------------------------------------------

test.describe('#66 草稿不提供预览入口', () => {
  test('已发布讲师有预览入口, 草稿讲师没有任何预览链接或按钮', async ({ page, isMobile }) => {
    desktopOnly(isMobile);
    await signIn(page);

    const published = {
      id: 'instructor-published',
      slug: 'regression-published',
      name: '回归已发布讲师',
      nameEn: null,
      title: '回归讲师',
      company: null,
      headline: null,
      avatarUrl: null,
      publishedAt: '2026-01-01T00:00:00.000Z',
      orderIndex: 0,
      expertiseLinks: [],
      _count: { courseLinks: 0 },
    };
    const draft = {
      ...published,
      id: 'instructor-draft',
      slug: 'regression-draft',
      name: '回归草稿讲师',
      publishedAt: null,
      orderIndex: 1,
    };

    await mockApi(page, (request, url) => {
      const session = sessionResponse(url);
      if (session) return session;
      if (url.pathname === '/api/v1/instructors/expertises') return [];
      if (url.pathname === '/api/v1/admin/instructors' && request.method() === 'GET') {
        return { items: [published, draft], total: 2, page: 1, limit: 20, totalPages: 1 };
      }
      return undefined;
    });

    await page.goto('/admin/instructors');

    const publishedRow = page.getByRole('row').filter({ hasText: published.name });
    const draftRow = page.getByRole('row').filter({ hasText: draft.name });
    await expect(publishedRow).toBeVisible();
    await expect(draftRow).toBeVisible();

    /**
     * 预览入口: 指向前台讲师页的链接, 或名字含「预览 / preview」的链接/按钮。
     * 纯说明文字(如「发布后可预览」)不算入口, 因此只按 role / href 判定。
     */
    const previewIn = (row: Locator, slug: string) =>
      row
        .locator(`a[href*="/instructors/${slug}"]`)
        .or(row.getByRole('link', { name: /预览|preview/i }))
        .or(row.getByRole('button', { name: /预览|preview/i }));

    await expect(
      previewIn(publishedRow, published.slug).first(),
      '已发布讲师必须能预览',
    ).toBeVisible();

    await expect(
      previewIn(draftRow, draft.slug),
      '草稿讲师不得提供任何预览入口(说明文字可以, 链接/按钮不行)',
    ).toHaveCount(0);
  });
});

// ---------------------------------------------------------------------------
// #67 讲师搜索无结果: 必须有空态且能清空回到完整列表
// ---------------------------------------------------------------------------

test.describe('#67 讲师搜索空态可清空', () => {
  test('讲师列表: 搜索无结果 → 空态无残留行 → 清空后恢复完整列表', async ({ page, isMobile }) => {
    desktopOnly(isMobile);
    await signIn(page);

    const instructors = makeInstructors();

    await mockApi(page, (request, url) => {
      const session = sessionResponse(url);
      if (session) return session;
      if (url.pathname === '/api/v1/instructors/expertises') return [];
      if (url.pathname === '/api/v1/admin/instructors' && request.method() === 'GET') {
        return instructorListResponse(instructors, url);
      }
      return undefined;
    });

    await page.goto('/admin/instructors');
    await expect(page.getByText('回归讲师 001', { exact: true })).toBeVisible();

    const box = page.getByRole('textbox', { name: /搜索/ });
    await expect(box).toBeVisible();
    await box.fill(NO_MATCH_KEYWORD);

    // 空态: 上一轮的讲师行必须全部消失, 不能残留旧数据
    await expect(
      page.getByRole('row').filter({ hasText: '回归讲师' }),
      '搜索无结果时不得残留任何讲师行',
    ).toHaveCount(0);

    // 不能停在死路: 必须有清空入口, 且不能是「重置密码」这类破坏性按钮
    const clear = clearSearchControl(page);
    await expect(clear, '搜索无结果时必须提供清空入口').toBeVisible();
    await clear.click();

    await expect(box, '清空后搜索框必须为空').toHaveValue('');
    await expect(
      page.getByText('回归讲师 001', { exact: true }),
      '清空后必须恢复完整列表',
    ).toBeVisible();
  });
});
