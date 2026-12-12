/**
 * 关键流 e2e smoke 测试
 *
 * 覆盖:
 *   1) 首页发现与搜索
 *   2) 课程列表 + 筛选
 *   3) 登录页可访问
 *   4) ⌘K 搜索弹层可开
 *   5) 固定亮色主题契约(无 dark class / 存储归一 / 无主题开关)
 *   6) 移动端 bottom tab 出现(< md)
 *
 * 此套件只验证前端壳层交互；真实 API 与依赖连通性由 CI 的 api-integration
 * job 通过 GET /api/v1/health/ready 单独门禁，不能以本套件替代。
 */
import { test, expect } from '@playwright/test';

test.describe('Smoke', () => {
  test('匿名首页无运行时错误或失败请求', async ({ page, isMobile }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    const errorResponses: string[] = [];

    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('requestfailed', (request) => {
      failedRequests.push(`${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown error'}`);
    });
    page.on('response', (response) => {
      if (response.status() >= 400) {
        errorResponses.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });

    // The wider E2E suite intentionally performs many navigations through one
    // loopback address. Give this isolated page-health probe its own proxy IP
    // bucket so earlier tests cannot turn a clean first visit into a 429.
    await page.setExtraHTTPHeaders({
      'X-Forwarded-For': isMobile ? '203.0.113.12' : '203.0.113.11',
    });
    await page.goto('/');
    // 首页使用 OpenGravity 默认品牌，
    // 等它渲染出来(桌面 worker 首次访问要付 Vite 冷编译成本)。
    await expect(page.getByRole('banner').getByRole('link', { name: 'OpenGravity' })).toBeVisible({ timeout: 20_000 });
    // Give lazy sections and image requests time to settle before asserting the
    // full anonymous-home runtime surface, not just the initial document.
    await page.waitForLoadState('networkidle');

    expect(pageErrors, 'uncaught page errors').toEqual([]);
    expect(consoleErrors, 'console.error messages').toEqual([]);
    expect(failedRequests, 'failed network requests').toEqual([]);
    expect(errorResponses, 'HTTP responses with status >= 400').toEqual([]);
  });

  test('首页加载 + 搜索、精选与活动', async ({ page }) => {
    await page.goto('/');
    // 等 nav 出来(任何 main 元素)
    await expect(page.locator('main, header').first()).toBeVisible({ timeout: 10_000 });
    // 新首页内容由查询驱动(课程/黑客松/学位/讲师),等首屏请求收敛再断言文案,
    // 否则读到的是查询未完成的 loading 态。
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(page.getByRole('search')).toBeVisible();
    await expect(page.getByRole('heading', { name: '本周精选' })).toBeVisible();
    await expect(page.getByRole('heading', { name: '黑客松', exact:true })).toBeVisible();
  });

  test('课程列表页 + 筛选区存在', async ({ page }) => {
    await page.goto('/courses');
    // 等页面 main 内容(2 个 main: Layout 包 + courses 内容)
    await expect(page.locator('main').last()).toBeVisible({ timeout: 10_000 });

    // 新版列表页:排序是常驻 <select>,「更多筛选」折叠面板两个视口一致
    await expect(page.getByLabel('课程排序')).toBeVisible();
    const filterBtn = page.getByRole('button', { name: /更多筛选|筛选/ }).first();
    await filterBtn.click();
    // 展开后面板里有「难度」分组(桌面/移动同一实现)
    await expect(page.getByText('难度', { exact: true }).first()).toBeVisible();
  });

  test('登录页可访问', async ({ page }) => {
    await page.goto('/auth/login');
    // LoginPage h1 是 "欢迎回来"
    await expect(page.getByRole('heading', { name: /欢迎回来|登录/ })).toBeVisible({ timeout: 10_000 });
    // 邮箱 + 密码 input
    await expect(page.getByLabel(/邮箱|email/i).first()).toBeVisible();
    await expect(page.getByLabel(/密码|password/i).first()).toBeVisible();
  });

  test('登录页按后端能力启用 OAuth provider', async ({ page }) => {
    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({ status: 401, json: { message: 'No refresh token' } }),
    );
    await page.route('**/api/v1/auth/providers', (route) =>
      route.fulfill({
        json: {
          providers: [
            { id: 'email_password', label: '邮箱', type: 'email_password', enabled: true },
            { id: 'oauth.google', label: 'Google', type: 'oauth', enabled: true },
          ],
        },
      }),
    );

    await page.goto('/auth/login');
    await expect(page.getByRole('button', { name: '用 Google 登录' })).toBeEnabled();
    await expect(page.getByRole('button', { name: /GitHub/ })).toHaveCount(0);
  });

  test('无效 OAuth 回调明确显示失败而非空白页', async ({ page }) => {
    await page.goto('/auth/oauth/callback?code=invalid&state=invalid');
    await expect(page.getByRole('heading', { name: '第三方登录失败' })).toBeVisible();
    await expect(page.getByText(/回调参数无效或已过期/)).toBeVisible();
  });

  test('自助密码重置完成申请与一次性链接确认', async ({ page }) => {
    await page.route('**/api/v1/auth/password-reset/capability', (route) =>
      route.fulfill({ json: { enabled: true } }),
    );
    await page.route('**/api/v1/auth/password-reset/request', (route) =>
      route.fulfill({ status: 202, json: { accepted: true } }),
    );
    await page.goto('/auth/forgot');
    await page.getByLabel('邮箱').fill('learner@example.com');
    await page.getByRole('button', { name: '发送重置邮件' }).click();
    await expect(page.getByRole('heading', { name: '请检查你的邮箱' })).toBeVisible();

    await page.route('**/api/v1/auth/password-reset/confirm', (route) =>
      route.fulfill({ status: 200, json: { changed: true } }),
    );
    await page.goto(`/auth/reset?token=${'x'.repeat(43)}`);
    await page.getByLabel(/^新密码/).fill('Strong!Password123');
    await page.getByLabel(/^确认新密码/).fill('Strong!Password123');
    await page.getByRole('button', { name: '确认重置密码' }).click();
    await expect(page.getByRole('heading', { name: '密码已更新' })).toBeVisible();
  });

  test('购买与退款咨询可携带业务上下文进入真实表单', async ({ page }) => {
    const params = new URLSearchParams({
      topic: '购买咨询：RAG 实战',
      description: '课程 ID：course-1',
    });
    await page.goto(`/enterprise?${params.toString()}#inquiry`);

    // /enterprise 是全站最重的一屏(单文件 120KB+ 的营销页 + 整棵依赖树),
    // 冷启动下实测首屏渲染要 20 秒以上,默认的 5 秒 / 全局 12 秒都不够。
    await expect.poll(() => page.locator('input').evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLInputElement).value),
    ), { timeout: 30_000 }).toContain('购买咨询：RAG 实战');
    await expect(page.locator('textarea')).toHaveValue('课程 ID：course-1', { timeout: 30_000 });
    await expect(page.locator('#inquiry')).toBeVisible({ timeout: 30_000 });
  });

  test('⌘K 搜索弹层: 顶部搜索按钮可点', async ({ page, isMobile }) => {
    // 顶部 ⌘K 按钮桌面端专属(hidden md:flex);移动端各页面自带内联搜索框
    test.skip(!!isMobile, '⌘K 按钮仅桌面端渲染,移动端使用页面内搜索框');
    // CI 排障: 记录未完成请求。弹层打不开时多半是模块/代理请求被挂起,
    // 失败信息里直接给出 pending 列表,不用再猜网络状态。
    const pending = new Set<string>();
    page.on('request', (r) => pending.add(`${r.method()} ${r.url()}`));
    page.on('requestfinished', (r) => pending.delete(`${r.method()} ${r.url()}`));
    page.on('requestfailed', (r) => pending.delete(`${r.method()} ${r.url()}`));
    const dumpPending = () =>
      `[pending requests]\n${[...pending].join('\n') || '(none)'}`;

    // 新首页是自包含工作区(不渲染全站 header),搜索按钮在非首页的 Layout header 里
    await page.goto('/courses');
    // 桌面/移动同一按钮(旧版移动端的「打开搜索」按钮已随 header 重构移除)
    const searchBtn = page.locator('button[aria-label="打开搜索(⌘K)"]');
    await expect(searchBtn).toBeVisible();
    // CI 上首页 API 较慢,按钮 DOM 已渲染但 React 可能尚未 hydrate 完成,
    // 此时点击静默失效 —— onClick 还没绑定,既不会开弹层也没有 pending 请求。
    // 等首屏请求收敛,给 hydration 留出时间再点。
    await page.waitForLoadState('networkidle').catch(() => {});
    // CommandPalette 是懒加载 chunk；冷启动 CI 上 vite 依赖优化器可能触发整页
    // reload，把点击写入的 isSearchOpen 状态清掉。弹层没出现就重新点击。
    try {
      await expect(async () => {
        await searchBtn.click();
        await expect(page.getByRole('dialog')).toBeVisible({ timeout: 12_000 });
      }).toPass({ timeout: 30_000 });
    } catch (err) {
      console.log(`⌘K dialog never opened. ${dumpPending()}`);
      throw err;
    }
    // ESC 关闭
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).not.toBeVisible();
  });

  test('固定亮色主题:无 dark class、存储归一为 light、无主题开关', async ({ page }) => {
    // 全站已统一为日光亮色模式(themeStore 固定 light,清理 .dark 残留)
    await page.goto('/courses');
    await expect(page.locator('html.dark')).toHaveCount(0);
    const stored = await page.evaluate(() => localStorage.getItem('theme'));
    expect(stored).toBe('light');
    // 历史主题开关已移除,不应再出现
    await expect(page.getByLabel(/切换为暗色|切换为亮色|切换明暗主题/)).toHaveCount(0);
  });

  test('移动端 bottom tab 出现(< md)', async ({ page, isMobile }) => {
    test.skip(!isMobile, '只在 mobile viewport 跑');
    // 新首页是自包含工作区(自带对话/发现切换),不渲染全站 bottom tab;
    // 非首页仍保留 5 宫格底部导航。
    await page.goto('/courses');
    // bottom tab 为 3 宫格:发现 / 课程 / 我的
    await expect(page.getByRole('link', { name: '发现' })).toBeVisible();
    await expect(page.getByRole('link', { name: '课程' }).last()).toBeVisible();
    await expect(page.getByRole('link', { name: '我的' })).toBeVisible();
  });

  test('未登录访问受保护路由重定向到 login', async ({ page }) => {
    await page.goto('/dashboard');
    // 应该跳到 /auth/login
    await page.waitForURL(/\/auth\/login/, { timeout: 12_000 });
    expect(page.url()).toMatch(/\/auth\/login/);
  });

  test('404 路径渲染 NotFound 页', async ({ page }) => {
    // SPA 单页应用: 任意路径都返回 index.html(200), 客户端 router 渲染 NotFoundPage
    await page.goto('/this-path-does-not-exist-xyz');
    // 页面有 "404" 或 "找不到" 文案
    await expect(page.locator('body')).toContainText(/404|找不到|not.found/i, {
      timeout: 12_000,
    });
  });

  test('footer 关于我们链接可到达', async ({ page, isMobile }) => {
    // 移动端只渲染极简版权 footer,完整 footer 列桌面端专属(hidden md:grid)
    test.skip(!!isMobile, '完整 footer 仅桌面端渲染');
    // 新首页不渲染全站 footer;从课程页进入
    await page.goto('/courses');
    await page.getByRole('link', { name: '关于我们' }).click();
    await page.waitForURL(/\/about$/);
    await expect(page.getByRole('heading', { name: /让 AI 时代的能力/ })).toBeVisible();
  });

  test('讲师详情页使用公开 slug 与统计接口', async ({ page }) => {
    await page.route('**/api/v1/instructors/alice', (route) =>
      route.fulfill({
        json: {
          id: 'inst-1',
          slug: 'alice',
          name: 'Alice',
          title: 'AI 工程师',
          headline: '专注于可落地的 AI 应用',
          expertiseLinks: [],
          _count: { courseLinks: 1 },
          courseLinks: [],
        },
      }),
    );
    await page.route('**/api/v1/instructors/inst-1/stats', (route) =>
      route.fulfill({
        json: {
          instructorId: 'inst-1',
          name: 'Alice',
          courseCount: 1,
          studentCount: 20,
          completionRate: 0.75,
          averageRating: 4.8,
          reviewCount: 10,
        },
      }),
    );

    await page.goto('/instructors/alice');
    await expect(page.getByRole('heading', { name: 'Alice' })).toBeVisible();
    await expect(page.getByText('4.8')).toBeVisible();
  });

  test('课程排序把真实 sort 参数发送给后端', async ({ page }) => {
    const requestedSorts: string[] = [];
    await page.route('**/api/v1/courses?**', (route) => {
      requestedSorts.push(new URL(route.request().url()).searchParams.get('sort') ?? '');
      return route.fulfill({ json: [] });
    });

    await page.goto('/courses');
    // 新版列表页桌面/移动都是同一个「课程排序」下拉
    await page.getByLabel('课程排序').selectOption('rating');
    await expect.poll(() => requestedSorts).toContain('rating');
  });
});
