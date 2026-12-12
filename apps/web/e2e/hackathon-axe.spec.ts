import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const STUDENT = { email: process.env.E2E_STUDENT_EMAIL ?? 'student@test.com', password: process.env.E2E_STUDENT_PASSWORD ?? '123456' };
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com', password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123' };
// 同一进程可能多次执行 beforeAll。每次创建活动都要有独立名称。
let eventTitle: string;

async function login(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 10_000 });
}

async function axe(page: Page, label: string) {
  // 掐掉入场动画 — 扫描瞬间文字还在 fade-in 会算出过低的对比度(误报)
  await page.addStyleTag({ content: '*,*::before,*::after{animation:none !important;transition:none !important;}' });
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? ''));
  if (serious.length) {
    console.log(`\n[axe:${label}]`);
    for (const v of serious) {
      console.log(`  ${v.impact} ${v.id}: ${v.description}`);
      for (const n of v.nodes.slice(0, 3)) console.log(`    -> ${n.html.slice(0, 140)}`);
    }
  }
  expect(serious, `${label} should have 0 serious/critical axe violations`).toHaveLength(0);
}

// 登录态是 Bearer access token (sessionStorage), context.request 不自动携带 — 手动带 header
async function authedRequest(context: import('@playwright/test').BrowserContext, page: Page, method: string, url: string, data?: unknown) {
  const token = await page.evaluate(() => sessionStorage.getItem('aicourse.accessToken'));
  return context.request.fetch(url, {
    method,
    data,
    headers: { Authorization: `Bearer ${token}` },
  });
}

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
let hackathonId = '';

// CI 是全新种子库, 不能依赖本地开发库里的固定活动 id — 每个 worker 自给自足:
// 管理员建一个进行中的站内报名活动, 学员报名(使 ParticipantHub 渲染「我的报名」面板)。
test.beforeAll(async ({ browser }) => {
  hackathonId = '';
  eventTitle = `axe 门禁自包含测试赛 ${randomUUID().slice(0, 8)}`;
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await login(adminPage, ADMIN.email, ADMIN.password);
  const createRes = await authedRequest(adminContext, adminPage, 'POST', '/api/v1/hackathons', {
    title: eventTitle,
    description: 'axe e2e gate fixture — 审核前参赛面板门禁',
    status: 'active',
    startDate: inDays(1),
    endDate: inDays(8),
    // 报名截止必须早于活动开始(服务端校验), 取未来 6 小时保证当前可报名
    registerDeadline: new Date(Date.now() + 6 * 3_600_000).toISOString(),
    submissionDeadline: inDays(7),
  });
  expect(createRes.ok(), `create hackathon failed: ${await createRes.text()}`).toBeTruthy();
  const created = await createRes.json();
  hackathonId = created.id;
  await adminContext.close();

  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  await login(studentPage, STUDENT.email, STUDENT.password);
  // 报名表留空时后端回落到默认字段(姓名 / 联系方式必填), 这里按默认字段给答案。
  // 兜底「联系方式」字段按手机号/微信号校验(邮箱不算), 用一个合法微信号。
  const registerRes = await authedRequest(studentContext, studentPage, 'POST', `/api/v1/hackathons/${hackathonId}/register`, { answers: { name: 'axe 学员', contact: 'axe_wechat01' } });
  expect(registerRes.ok(), `register failed: ${await registerRes.text()}`).toBeTruthy();
  await studentContext.close();
});

// 清理 fixture, 避免残留数据泄进首页列表。每个 worker 各建各删:
// beforeAll 只在 worker 进程内运行, 模块级 hackathonId 不会被跨 worker 共享/竞争。
//
// 删除守卫已收紧: 只要存在报名记录(含已取消)就拒绝删除活动 —— 外键 onDelete: Cascade
// 会把报名行连同 answers / formSnapshot 一起清空, 报名数据零丢失优先于「活动删得掉」。
// 所以这里不再删活动, 改为取消活动(status=cancelled): 首页只拉 active/upcoming/finished,
// cancelled 的活动不会泄进首页列表。
test.afterAll(async ({ browser }) => {
  if (!hackathonId) return; // beforeAll 里创建失败时没什么可清的

  const studentContext = await browser.newContext();
  const studentPage = await studentContext.newPage();
  await login(studentPage, STUDENT.email, STUDENT.password);
  const cancelRes = await authedRequest(studentContext, studentPage, 'POST', `/api/v1/hackathons/${hackathonId}/cancel`);
  expect(cancelRes.ok(), `cancel registration failed: ${await cancelRes.text()}`).toBeTruthy();
  await studentContext.close();

  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await login(adminPage, ADMIN.email, ADMIN.password);

  // 已取消的报名也算数 —— 删除必须被拦截, 否则级联删除会抹掉报名历史
  const deleteRes = await authedRequest(adminContext, adminPage, 'DELETE', `/api/v1/hackathons/${hackathonId}`);
  expect(deleteRes.status(), '存在报名记录时删除活动必须被拒绝').toBe(400);

  // 下架: 置为 cancelled, 首页只拉 active/upcoming/finished, 不会泄进首页列表
  const cancelHackathonRes = await authedRequest(adminContext, adminPage, 'PATCH', `/api/v1/hackathons/${hackathonId}`, {
    status: 'cancelled',
  });
  expect(cancelHackathonRes.ok(), `cancel hackathon failed: ${await cancelHackathonRes.text()}`).toBeTruthy();
  await adminContext.close();
});

test.describe('hackathon pages axe gate', () => {
  // axe-core 要遍历整棵 DOM 并计算对比度,管理端工作台(报名人员列表 + 抽屉 + 表单)
  // 的 DOM 很大,单个页面的扫描实测可以超过默认的 30 秒 test timeout。
  // 这是扫描预算不足,不是可访问性问题 —— 给足时间让门禁能真正跑完并判定。
  test.describe.configure({ timeout: 180_000 });

  test('participant pages light + dark', async ({ page }) => {
    await login(page, STUDENT.email, STUDENT.password);
    await page.goto(`/hackathons/${hackathonId}`);
    await expect(page.getByRole('heading', { name: eventTitle })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('link', { name: '我的参赛' })).toHaveAttribute('aria-current', 'page');
    await axe(page, 'participation-light');
    await page.getByRole('link', { name: '活动详情' }).click();
    await axe(page, 'detail-light');
    // 直接挂 dark class, 保证暗色门禁真的在暗色下跑
    await page.evaluate(() => {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    });
    await page.waitForTimeout(400);
    await axe(page, 'detail-dark');
    await page.getByRole('link', { name: '我的参赛' }).click();
    await axe(page, 'participation-dark');
  });

  test('admin hackathon workspaces', async ({ page, isMobile }) => {
    // AdminLayout 在 <md 视口拦截并提示桌面访问(产品行为), 移动端没有 admin 工作台可门禁
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await login(page, ADMIN.email, ADMIN.password);
    await page.goto('/admin/hackathons');
    // 列表里活动标题本身就是编辑入口(不再有单独的「管理」按钮)
    // exact: true —— 「取消活动 {标题}」「删除活动 {标题}」的 aria-label 也含标题, 子串匹配会命中多个
    const titleButton = page.getByRole('button', { name: eventTitle, exact: true });
    await expect(titleButton).toBeVisible({ timeout: 15_000 });
    await titleButton.click();
    // 页签已从 7 个收敛为 4 个: 基础信息 / 报名表 / 作品设置 / 邀请设置
    await expect(page.getByRole('tab', { name: '基础信息' })).toBeVisible({ timeout: 10_000 });
    await axe(page, 'admin-basic');
    await page.getByRole('tab', { name: '报名表' }).click();
    await page.waitForTimeout(800);
    await axe(page, 'admin-form-builder');
    await page.getByRole('tab', { name: '作品设置' }).click();
    await page.waitForTimeout(800);
    await axe(page, 'admin-submission');
    await page.getByRole('tab', { name: '邀请设置' }).click();
    await page.waitForTimeout(800);
    await axe(page, 'admin-invitations');
    // 报名人员 / 邀请统计 / 参赛作品 已拆到独立 people 页
    // Keep the detail request pending to exercise the actual loading state deterministically.
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    await page.route(`**/api/v1/hackathons/${hackathonId}?*`, async route => {
      await pending;
      await route.continue();
    }, { times: 1 });
    await page.goto(`/admin/hackathons/${hackathonId}/people`);
    try {
      await expect(page.getByText('正在加载活动数据…')).toBeVisible();
      await expect(page.getByRole('tablist', { name: '活动数据' })).toHaveCount(0);
      await axe(page, 'admin-people-loading');
    } finally {
      release();
    }
    await expect(page.getByRole('tabpanel', { name: '报名人员' })).toBeVisible();
    await axe(page, 'admin-people');
  });
});
