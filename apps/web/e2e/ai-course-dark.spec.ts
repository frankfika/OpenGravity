import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// 这个页面是整个前端里最重的一屏:AI 私教课工作区要在浏览器里下载并执行一整棵
// 懒加载依赖树(课程列表、追问编辑器、埋点、错误映射…),低配 runner 上
// 「模块下载 + React 首次挂载」实测可以到 10 秒级,叠加并发负载时更久。
// 给 test 与断言都留足余量:默认 test timeout 只有 30 秒,断言超时 5 秒,
// 会把「页面还在正常加载」误判成「页面没渲染出来」。
test.describe.configure({ timeout: 90_000 });

test('AI Hub accent surface remains readable in dark mode', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('aicourse.accessToken', 'e2e-token');
  });
  await page.route('**/api/v1/users/me', (route) => route.fulfill({ json: {
    id: 'user-1', email: 'learner@example.com', name: 'Learner', role: 'student',
    passwordResetRequired: false, createdAt: '2026-08-23T00:00:00Z', updatedAt: '2026-08-23T00:00:00Z',
  } }));
  await page.route('**/api/v1/auth/providers', (route) => route.fulfill({ json: { providers: [] } }));
  await page.route('**/api/v1/auth/identities', (route) => route.fulfill({ json: [] }));
  // 导航用登录身份读取助手能力，测试会话只能交给本地模拟接口。
  await page.route('**/api/v1/chat/capabilities', (route) => route.fulfill({ json: { enabled: true } }));
  await page.route('**/api/v1/ai-personal-courses/capabilities', (route) => route.fulfill({ json: { enabled: true } }));
  await page.route('**/api/v1/learning-projects/me**', (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/v1/top-nav**', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/footer-columns**', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/site-settings**', (route) => route.fulfill({ json: {} }));

  await page.goto('/ai-courses');
  const heading = page.getByRole('heading', { name: /把每一个好问题/ });
  await expect(heading).toBeVisible({ timeout: 30_000 });

  // themeStore 已统一为固定亮色(不再有主题开关),localStorage=theme=dark 不会自动挂 .dark。
  // 但 tokens.css 的暗色调色板仍然存在(.dark 下 12 阶 neutral/brand 全量重定义),
  // 这道门禁守的是那套暗色 token 的对比度,所以这里显式挂 class 后再扫。
  await page.evaluate(() => {
    document.documentElement.classList.add('dark');
  });
  await expect(page.locator('html')).toHaveClass(/dark/);

  const results = await new AxeBuilder({ page }).include('main section:first-of-type').withRules(['color-contrast']).analyze();
  expect(results.violations).toEqual([]);
});
