import { expect, type Page, test } from '@playwright/test';

/**
 * 「页面渲染完成」的判定时限。
 *
 * 这些用例要等整页挂载完:懒加载路由 chunk 的下载与执行、React 首次渲染、
 * 以及列表页拿到后端数据后再渲染出链接。预热能消掉「服务端 transform」这一段,
 * 但浏览器端的模块解析与执行每个 context 都要重做 —— 低配 runner 上单个重页面
 * 实测可以到 10 秒级。20 秒仍会把「还在正常加载」误判成「渲染失败」。
 *
 * 30 秒仍然远小于本文件用例的 test timeout(180 秒),不会掩盖真正的失败。
 */
const RENDER_TIMEOUT = 45_000;

const studentEmail = process.env.E2E_STUDENT_EMAIL ?? 'student@test.com';
const studentPassword = process.env.E2E_STUDENT_PASSWORD ?? '123456';
const adminEmail = process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com';
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? 'admin123';

const publicPages = [
  '/',
  '/courses',
  '/degrees',
  '/hackathons',
  '/discover/project',
  '/discover/event',
  '/discover/fund',
  '/enterprise',
  '/about',
  '/instructors',
  '/search?q=AI',
  '/auth/login',
  '/auth/register',
  '/auth/forgot',
  '/terms',
  '/privacy',
  '/cookies',
  '/refund',
] as const;

const studentPages = [
  '/profile',
  '/dashboard',
  '/dashboard/learning',
  '/dashboard/notifications',
  '/dashboard/orders',
  '/dashboard/certificates',
  '/dashboard/settings/bindings',
  '/dashboard/settings/ai',
] as const;

const profileServiceLinks = studentPages.filter((path) => path !== '/profile' && path !== '/dashboard/learning');

const adminPages = [
  '/admin/dashboard',
  '/admin/courses',
  '/admin/instructors',
  '/admin/degrees',
  '/admin/users',
  '/admin/badges',
  '/admin/hackathons',
  '/admin/enterprise',
  '/admin/reviews',
  '/admin/audit',
  '/admin/ai',
  '/admin/settings',
] as const;

/**
 * 已登录账号的 access token 缓存(按账号分)。
 *
 * `POST /api/v1/auth/login` 的限流是 30 次/分钟 —— 这套 spec 在 chromium 与
 * mobile-chrome 两个 project 下要登录十几次,再加上 CI 的 `retries: 2`,
 * 很容易把登录接口打到 429,表现为「登录后页面莫名跳回登录页」。
 *
 * 所以第一次登录走真实 UI(顺带覆盖登录页本身),之后复用拿到的 token;
 * token 过期(access token 15 分钟)或被服务端拒绝时,自动回退到 UI 登录。
 */
const sessionTokens = new Map<string, string>();

async function login(page: Page, email: string, password: string) {
  const cached = sessionTokens.get(email);
  if (cached) {
    // 有效性**直接问后端**,不要靠「页面上有没有个人中心入口」来判断 ——
    // 后者是一次性检查,页面还没渲染完就会误判成失效,导致回退到 UI 登录;
    // 而此时注入的 token 又会让登录页自动重定向,密码框永远等不到。
    const probe = await page.request
      .get('/api/v1/users/me', { headers: { Authorization: `Bearer ${cached}` } })
      .catch(() => null);
    if (probe?.ok()) {
      await page.addInitScript((token: string) => {
        sessionStorage.setItem('aicourse.accessToken', token);
      }, cached);
      return;
    }
    sessionTokens.delete(email);
  }

  await page.goto('/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: RENDER_TIMEOUT });
  await page.goto('/courses');
  await expect(page.getByRole('link', { name: '我的学习与报名' })).toBeVisible({ timeout: RENDER_TIMEOUT });

  const token = await page.evaluate(() => sessionStorage.getItem('aicourse.accessToken'));
  if (token) sessionTokens.set(email, token);
}

async function assertCurrentPageHealthy(page: Page, path: string, opts: { requireHeading?: boolean } = {}) {
  await expect(page.locator('body')).not.toBeEmpty();
  await expect(page.locator('body')).not.toContainText(/Application error|Unexpected Application Error/i);
  // 等懒加载和 AuthGuard 完成，避免把 loading skeleton 误判为页面可用。
  if (opts.requireHeading === false) {
    // 移动端正版首页是单栏对话视图(发现画布收起),没有任何 heading —
    // 退化为等待主内容区渲染出非空文本。
    await expect
      .poll(async () => ((await page.locator('main').first().innerText()) ?? '').trim().length, {
        timeout: RENDER_TIMEOUT,
      })
      .toBeGreaterThan(0);
  } else {
    await expect(page.getByRole('heading').first()).toBeVisible({ timeout: RENDER_TIMEOUT });
  }
  await expect.poll(
    () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
    { message: `${path} must not overflow horizontally` },
  ).toBe(true);
}

async function assertPageHealthy(page: Page, path: string, opts: { requireHeading?: boolean } = {}) {
  const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
  expect(response?.status(), `${path} document status`).toBeLessThan(400);
  await assertCurrentPageHealthy(page, path, opts);
}

test.describe('全前端页面健康检查', () => {
  // 这个 describe 里的用例覆盖面很大(15 个公开页 + 8 个学员页 + 12 个管理页),
  // 每个页面都要完整渲染一遍。低配 runner 上单页可达 10 秒级,累计会撞默认的
  // 30 秒 test timeout —— 那是预算不足,不是页面有问题,给足时间让断言能判定。
  test.describe.configure({ timeout: 360_000 });

  test('所有公开静态页均可渲染且无横向溢出', async ({ page }) => {
    for (const path of publicPages) {
      await test.step(path, () => assertPageHealthy(page, path));
    }
  });

  test('公开动态详情页由真实列表入口可达', async ({ page }) => {
    const entries = [
      { list: '/courses', pattern: /^\/courses\/[^/]+$/ },
      { list: '/degrees', pattern: /^\/degrees\/[^/]+$/ },
      { list: '/hackathons', pattern: /^\/hackathons\/[^/]+$/ },
      { list: '/instructors', pattern: /^\/instructors\/[^/]+$/ },
    ];

    for (const { list, pattern } of entries) {
      await page.goto(list);
      const detailPath = await expect.poll(async () => {
        const hrefs = await page.locator('a[href]').evaluateAll((links) =>
          links.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''),
        );
        return hrefs.find((href) => pattern.test(href));
      }, { message: `${list} should expose a real detail-page link`, timeout: RENDER_TIMEOUT }).toBeTruthy().then(async () => {
        const hrefs = await page.locator('a[href]').evaluateAll((links) =>
          links.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''),
        );
        return hrefs.find((href) => pattern.test(href));
      });
      expect(detailPath, `${list} should expose a real detail-page link`).toBeTruthy();
      await assertPageHealthy(page, detailPath!);
    }
  });

  test('学员个人中心与所有关联子页可达', async ({ page }) => {
    await login(page, studentEmail, studentPassword);

    await page.goto('/');
    await page.getByRole('banner').getByRole('link', { name: '我的学习与报名' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.getByRole('link', { name: '个人资料' }).click();
    await expect(page).toHaveURL(/\/profile$/);
    await expect(page.getByRole('heading', { name: '我的空间' })).toBeVisible({ timeout: RENDER_TIMEOUT });
    const profileLinks = await page.locator('a[href]').evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).getAttribute('href')),
    );
    for (const path of profileServiceLinks) {
      expect(profileLinks, `profile should link to ${path}`).toContain(path);
    }

    for (const path of studentPages) {
      await test.step(path, async () => {
        await assertPageHealthy(page, path);
        const suffix = path === '/dashboard/learning' ? '(?:/|[?#]|$)' : '(?:[?#]|$)';
        await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${suffix}`));
      });
    }

    for (const collection of ['/dashboard/orders', '/dashboard/certificates'] as const) {
      await page.goto(collection);
      const detailLink = page.locator(`a[href^="${collection}/"]`).first();
      if (await detailLink.count()) {
        const href = await detailLink.getAttribute('href');
        await assertPageHealthy(page, href!);
      }
    }
  });

  test('学员不能越权进入管理后台', async ({ page }) => {
    await login(page, studentEmail, studentPassword);
    await page.goto('/admin/dashboard');
    await expect(page).toHaveURL(/\/403$/);
  });

  test('管理员全部页面可达', async ({ page, isMobile }) => {
    test.skip(isMobile, '管理端在移动设备上统一显示桌面访问提示');
    await login(page, adminEmail, adminPassword);
    await page.goto(adminPages[0]);
    await expect(page).toHaveURL(/\/admin\/dashboard$/);
    await assertCurrentPageHealthy(page, adminPages[0]);

    for (const path of adminPages.slice(1)) {
      await test.step(path, async () => {
        // AdminLayout 里 DOM 顺序在侧栏之前的是 md:hidden 的移动横滑导航,
        // 桌面视口下不可见 —— 必须用 :visible 过滤,否则 .first() 命中隐藏元素点击超时。
        await page.locator(`a[href="${path}"]:visible`).first().click();
        await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:[?#]|$)`));
        await assertCurrentPageHealthy(page, path);
      });
    }
  });

  test('移动端管理页显示桌面访问提示', async ({ page, isMobile }) => {
    test.skip(!isMobile, '仅移动端验证统一拦截页');
    await login(page, adminEmail, adminPassword);
    await page.goto('/admin/dashboard');
    await expect(page.getByText(/桌面|电脑/).first()).toBeVisible({ timeout: RENDER_TIMEOUT });
  });

  test('未登录访问所有受保护页都保留来源并跳转登录', async ({ page, isMobile }) => {
    // This scenario hard-navigates through every protected route, and each
    // navigation boots auth. Keep it out of the shared loopback rate-limit
    // bucket so concurrently running login/page-health tests cannot delay the
    // guard beyond the assertion timeout.
    await page.setExtraHTTPHeaders({
      'X-Forwarded-For': isMobile ? '203.0.113.22' : '203.0.113.21',
    });
    for (const path of [...studentPages, '/admin/dashboard']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/auth\/login\?from=/, { timeout: RENDER_TIMEOUT });
      expect(new URL(page.url()).searchParams.get('from')).toBe(path);
    }
  });
});
