/**
 * Playwright global setup —— 预热 Vite 开发服务器的模块图
 *
 * ## 为什么需要这个文件
 *
 * `vite dev` 是按需转换的:浏览器第一次请求某个模块时,Vite 才把它 (以及它
 * 递归依赖的整棵树) 转换成 ESM 返回。在冷启动的 dev server 上,首页、课程页
 * 这类重页面的首次转换在 CI runner 上需要 10–30 秒,而 E2E 里
 * `expect(locator).toBeVisible()` 的默认超时只有 5 秒
 * (`playwright.config.ts` → `expect.timeout`)。
 *
 * 结果是:最先跑到的那个 spec 会以「找不到 heading」失败,而同一份代码重跑一次
 * 就通过 —— 因为 Vite 第二次命中的是模块缓存。这与产品代码无关,基线提交同样
 * 复现。CI 上靠 `retries: 2` 侥幸蒙混过去,代价是白白烧掉 Actions 分钟,
 * 而且 runner 一旦更慢就会真的红。
 *
 * ## 做法
 *
 * 在 global setup 阶段用真实浏览器把所有路由走一遍,让 Vite 把模块图全部转换
 * 并缓存好;之后的每个 spec 都跑在热的 dev server 上。Playwright 的任务编排是
 * `plugin setup`(启动并等待 webServer)→ `global setup`,所以这里 dev server
 * 一定已经就绪。
 *
 * ## 两条关键约束
 *
 * 1. **必须等页面真正渲染完成**,不能只等 `networkidle`。
 *    `React.lazy` 的动态 import 是在组件**首次渲染**时才触发的 —— 只等
 *    networkidle 的话,页面可能还停在 `<Suspense>` 的 fallback,chunk 压根没被
 *    请求,预热等于没做。
 *
 * 2. **预热必须走真实 API,不能 mock 数据**。
 *    早期版本把 `/api/**` 全部 mock 成空数组,结果页面的数据形状对不上,组件
 *    抛错进了 ErrorBoundary,判定永远不通过;而且空数据也让详情页无从下手
 *    (列表页渲染不出详情链接)。现在改成:公开页用真实匿名会话,鉴权页用真实
 *    登录拿到的 token,只有 AI 私教课那一页保留 mock —— 因为它的路由要
 *    `capabilities.enabled=true` 才会渲染,而生产默认关闭该功能。
 *
 * ## 副作用控制
 *
 * 预热只发 GET 请求,唯一的写操作是两次登录(student / admin),用来拿到鉴权
 * 页面的 token。登录接口限流 30 次/分钟,匿名读接口限流 600 次/分钟,预热的
 * 请求量都在阈值之内。
 *
 * ## 失败语义
 *
 * 预热是性能优化,不是功能门禁。任何一步失败都只记录警告,不阻断测试 ——
 * 测试自己会暴露真正的功能问题。
 */
import { chromium, type BrowserContext, type FullConfig, type Page } from '@playwright/test';

/** 无需登录即可渲染的路由 */
const PUBLIC_ROUTES = [
  '/',
  '/courses',
  '/degrees',
  '/hackathons',
  '/enterprise',
  '/about',
  '/instructors',
  '/search?q=AI',
  '/auth/login',
  '/auth/register',
  '/auth/forgot',
  '/auth/reset',
  '/403',
  // 任意不存在的路径 —— 命中 NotFoundPage 这个懒加载 chunk。
  // 不预热它的话,「404 路径渲染 NotFound 页」那条用例会第一次冷加载它,
  // 在低配 runner 上撞超时。
  '/this-path-does-not-exist-prewarm',
  '/terms',
  '/privacy',
  '/cookies',
  '/refund',
];

/** 详情页:从列表页抓真实链接,避免硬编码 id 在不同 seed 数据下失效 */
const DETAIL_LISTS = [
  { list: '/courses', pattern: /^\/courses\/[^/]+$/ },
  { list: '/degrees', pattern: /^\/degrees\/[^/]+$/ },
  { list: '/hackathons', pattern: /^\/hackathons\/[^/]+$/ },
  { list: '/instructors', pattern: /^\/instructors\/[^/]+$/ },
];

const STUDENT_ROUTES = [
  '/profile',
  '/dashboard',
  '/dashboard/learning',
  '/dashboard/notifications',
  '/dashboard/orders',
  '/dashboard/certificates',
  '/dashboard/settings/bindings',
  '/dashboard/settings/ai',
];

const ADMIN_ROUTES = [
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
];

/**
 * AI 私教课页面专用的 mock。
 *
 * 只有这一页需要 mock:它的路由挂在 `AiCourseCapabilityGuard` 后面,
 * 必须 `capabilities.enabled=true` 才会渲染出内容 —— 而该功能在生产默认关闭,
 * 真实 API 会返回 `enabled:false`。
 */
const AI_COURSE_MOCKS: Array<[string, unknown]> = [
  [
    '**/api/v1/users/me',
    {
      id: 'prewarm-user',
      email: 'learner@example.com',
      name: 'Prewarm User',
      role: 'student',
      passwordResetRequired: false,
      createdAt: '2026-08-23T00:00:00Z',
      updatedAt: '2026-08-23T00:00:00Z',
    },
  ],
  ['**/api/v1/auth/refresh', { accessToken: 'e2e-prewarm-token' }],
  ['**/api/v1/auth/providers', { providers: [] }],
  ['**/api/v1/auth/identities', []],
  ['**/api/v1/chat/capabilities', { enabled: true }],
  ['**/api/v1/ai-personal-courses/capabilities', { enabled: true }],
  ['**/api/v1/learning-projects/me**', { items: [], nextCursor: null }],
];

const STUDENT_EMAIL = process.env.E2E_STUDENT_EMAIL ?? 'student@test.com';
const STUDENT_PASSWORD = process.env.E2E_STUDENT_PASSWORD ?? '123456';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'admin123';

/**
 * 预热并发数。
 *
 * 2 而不是 3:预热页面的目标是「让浏览器把依赖树跑一遍」,CPU 争抢会让
 * 单页渲染时间成倍拉长(实测 3 并发时 /enterprise 要 26 秒还没渲染完,
 * 2 并发只要 8 秒)—— 预热没渲染完,后面第一个访问该页的 spec 还是要重跑一遍,
 * 反而更慢。宁可多花一点预热时间,也要让每个页面真的渲染完成。
 */
const CONCURRENCY = 2;
const PAGE_TIMEOUT = 30_000;
const IDLE_TIMEOUT = 8_000;
/**
 * 单页渲染完成的等待上限。
 * 比 spec 里的断言超时更宽:预热是「尽量把页面跑完」,跑不完只记警告,
 * 不会让后面的测试失败。
 */
const RENDER_TIMEOUT = 45_000;

function warn(message: string): void {
  // eslint-disable-next-line no-console
  console.warn(`[e2e prewarm] ${message}`);
}

/**
 * 后端是否可用。
 *
 * `/health/ready` 在缺少 MinIO 时会返回 503 —— 那说明 API 本身是活的,只是
 * 对象存储没起,E2E 依然可以跑,所以 503 也算「可用」。
 */
async function apiReachable(baseURL: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseURL}/api/v1/health/ready`, {
      signal: AbortSignal.timeout(5000),
    });
    return res.status < 500 || res.status === 503;
  } catch {
    return false;
  }
}

/**
 * 等页面**真正渲染完成**。
 *
 * 判定条件:`#root` 里不再有 Suspense 的 fallback 标记(Layout 与 PublicSuspense
 * 用的是同一个 `role="status" aria-label="加载中"` 标记),并且有实际文本。
 */
async function waitForRendered(page: Page, timeout: number): Promise<boolean> {
  try {
    await page.waitForFunction(
      () => {
        const root = document.querySelector('#root');
        if (!root) return false;
        if (root.querySelector('[role="status"][aria-label="加载中"]')) return false;
        return (root.textContent ?? '').trim().length > 0;
      },
      undefined,
      { timeout },
    );
    return true;
  } catch {
    return false;
  }
}

/** 打开一个路由:等渲染完成(触发 lazy import),再等网络安静(chunk 下载完) */
async function visit(page: Page, baseURL: string, route: string): Promise<void> {
  const started = Date.now();
  try {
    await page.goto(`${baseURL}${route}`, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT });
    const rendered = await waitForRendered(page, RENDER_TIMEOUT);
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT }).catch(() => {});
    warn(`  ${route} → ${((Date.now() - started) / 1000).toFixed(1)}s${rendered ? '' : ' (未渲染完成)'}`);
  } catch (error) {
    warn(`访问 ${route} 失败(不影响测试): ${(error as Error).message.split('\n')[0]}`);
  }
}

/** 并发跑一批路由,把队列分给固定数量的 worker */
async function warmRoutes(
  context: BrowserContext,
  baseURL: string,
  routes: string[],
): Promise<void> {
  const queue = [...routes];
  const workers = Array.from({ length: Math.min(CONCURRENCY, Math.max(routes.length, 1)) }, async () => {
    while (queue.length > 0) {
      const route = queue.shift();
      if (route === undefined) return;
      const page = await context.newPage();
      try {
        await visit(page, baseURL, route);
      } finally {
        await page.close().catch(() => {});
      }
    }
  });
  await Promise.all(workers);
}

/** 从列表页抓一条真实的详情页链接 */
async function pickDetailLink(page: Page, baseURL: string, list: string, pattern: RegExp): Promise<string | null> {
  try {
    await page.goto(`${baseURL}${list}`, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT });
    // 必须等列表真正渲染出来,否则拿不到卡片上的详情链接
    await waitForRendered(page, RENDER_TIMEOUT);
    await page.waitForLoadState('networkidle', { timeout: IDLE_TIMEOUT }).catch(() => {});
    const hrefs = await page.locator('a[href]').evaluateAll((links) =>
      links.map((link) => (link as HTMLAnchorElement).getAttribute('href') ?? ''),
    );
    return hrefs.find((href) => pattern.test(href)) ?? null;
  } catch {
    return null;
  }
}

/** 带 access token 的上下文 —— 与应用自身的 sessionStorage 约定一致 */
async function authenticatedContext(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  token: string,
): Promise<BrowserContext> {
  const context = await browser.newContext();
  await context.addInitScript((value: string) => {
    sessionStorage.setItem('aicourse.accessToken', value);
  }, token);
  return context;
}

/** 用账号密码换一个 access token —— 失败返回 null(例如本地没起 API) */
async function loginToken(
  context: BrowserContext,
  baseURL: string,
  email: string,
  password: string,
): Promise<string | null> {
  try {
    const response = await context.request.post(`${baseURL}/api/v1/auth/login`, {
      data: { email, password },
      timeout: 15_000,
    });
    if (!response.ok()) {
      warn(`登录 ${email} 失败: HTTP ${response.status()} —— 跳过鉴权路由预热`);
      return null;
    }
    const payload = (await response.json()) as { accessToken?: string; data?: { accessToken?: string } };
    return payload.accessToken ?? payload.data?.accessToken ?? null;
  } catch (error) {
    warn(`登录 ${email} 异常 —— 跳过鉴权路由预热: ${(error as Error).message.split('\n')[0]}`);
    return null;
  }
}

export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = (config.projects?.[0]?.use?.baseURL as string | undefined) ?? 'http://127.0.0.1:5500';
  const started = Date.now();
  const browser = await chromium.launch();

  try {
    if (!(await apiReachable(baseURL))) {
      warn('后端不可达 —— 跳过预热(测试会各自暴露真实问题)');
      return;
    }

    // ── 1. 公开路由(匿名真实会话)────────────────────────────────────────
    const publicContext = await browser.newContext();
    await warmRoutes(publicContext, baseURL, PUBLIC_ROUTES);

    // ── 2. 详情页(从列表页拿真实链接)───────────────────────────────────
    const detailContext = await browser.newContext();
    const detailPage = await detailContext.newPage();
    for (const { list, pattern } of DETAIL_LISTS) {
      const href = await pickDetailLink(detailPage, baseURL, list, pattern);
      if (href) {
        await visit(detailPage, baseURL, href);
      } else {
        warn(`${list} 没有可用的详情页链接 —— 跳过该详情页预热`);
      }
    }
    await detailPage.close().catch(() => {});
    await detailContext.close().catch(() => {});

    // ── 3. AI 私教课(唯一的 mock 页:capabilities 需要 enabled)──────────
    const aiContext = await browser.newContext();
    await aiContext.addInitScript(() => {
      sessionStorage.setItem('aicourse.accessToken', 'e2e-prewarm-token');
    });
    for (const [pattern, json] of AI_COURSE_MOCKS) {
      await aiContext.route(pattern, (route) => route.fulfill({ json }));
    }
    await warmRoutes(aiContext, baseURL, ['/ai-courses']);
    // 确认 AI 课程页真的渲染出来了 —— 否则它的 chunk 根本没被拉下来,
    // 预热等于没做(这正是 e2e/ai-course-dark.spec.ts 之前会超时的原因)。
    const aiPage = await aiContext.newPage();
    try {
      await aiPage.goto(`${baseURL}/ai-courses`, { waitUntil: 'domcontentloaded', timeout: PAGE_TIMEOUT });
      await aiPage.getByRole('heading', { name: /把每一个好问题/ }).waitFor({ state: 'visible', timeout: 30_000 });
      warn('  /ai-courses 预热成功(h1 已渲染)');
    } catch {
      warn('  /ai-courses 预热未渲染出 h1 —— 该页 chunk 可能未被 transform');
    }
    await aiPage.close().catch(() => {});
    await aiContext.close().catch(() => {});

    // ── 4. 鉴权路由(真实登录拿 token)────────────────────────────────────
    const studentToken = await loginToken(publicContext, baseURL, STUDENT_EMAIL, STUDENT_PASSWORD);
    if (studentToken) {
      const studentContext = await authenticatedContext(browser, studentToken);
      await warmRoutes(studentContext, baseURL, STUDENT_ROUTES);
      await studentContext.close().catch(() => {});
    }

    const adminToken = await loginToken(publicContext, baseURL, ADMIN_EMAIL, ADMIN_PASSWORD);
    if (adminToken) {
      const adminContext = await authenticatedContext(browser, adminToken);
      await warmRoutes(adminContext, baseURL, ADMIN_ROUTES);
      await adminContext.close().catch(() => {});
    }

    await publicContext.close().catch(() => {});
  } finally {
    await browser.close().catch(() => {});
  }

  warn(`预热完成,耗时 ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
