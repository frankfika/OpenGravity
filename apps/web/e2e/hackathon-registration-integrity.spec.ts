/**
 * 黑客松「报名数据保全」回归 —— 合并 feature/admin-redesign 后的红线验证。
 *
 * 背景: 管理页被重构为多工作区(Tabs)设计, 后台任何一次保存都会 PATCH 整个黑客松对象。
 * 如果 payload 少带 registrationFields, 后端 Prisma 就会把报名表配置写成空数组,
 * 学员已提交的报名答案就会失去对应的表单定义 —— 表现为「报名数据丢失」。
 *
 * 本文件用真实 API + 真实数据库跑完整链路, 不做任何 mock:
 *   建活动(带 2 个报名字段) → 学员报名(填答案) → 管理员在新版管理页分别执行
 *   「保存基础信息」「保存报名设置」「审核报名」「取消活动」→ 每次之后都断言
 *   ① registrationFields 未丢 ② 报名记录仍在 ③ answers / formSnapshot 未被改写。
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123',
};
const STUDENT = {
  email: process.env.E2E_STUDENT_EMAIL ?? 'student@test.com',
  password: process.env.E2E_STUDENT_PASSWORD ?? '123456',
};

const TITLE = `报名数据保全回归 ${Date.now()}`;
const TITLE_EDITED = `${TITLE} · 已改标题`;

/** 报名表字段配置 —— 与 FORM_FIELDS 相同的结构会写进 hackathon_registration_fields */
const FORM_FIELDS = [
  { id: 'f_project', type: 'text', label: '参赛项目名', required: true, placeholder: '请填写项目名' },
  { id: 'f_track', type: 'select', label: '参赛赛道', required: true, options: ['AI 应用', '智能体'] },
];

/** 学员报名时填写的答案 —— 任何一步之后都必须一字不差 */
const ANSWERS = { f_project: '第二星球观测站', f_track: '智能体' };

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

let hackathonId = '';
let registrationId = '';

async function login(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 15_000 });
}

// 后台列表按 20 条分页且包含已取消活动，测试库累积历史活动后目标活动未必在第 1 页；
// 通过列表页搜索栏精准定位，避免分页漂移。
async function searchAdminHackathon(page: Page, title: string) {
  await page.goto('/admin/hackathons');
  const searchInput = page.getByLabel('搜索活动');
  await expect(searchInput).toBeVisible({ timeout: 15_000 });
  await searchInput.fill(title);
  const searched = page.waitForResponse((response) => {
    if (response.request().method() !== 'GET') return false;
    const url = new URL(response.url());
    return url.pathname.endsWith('/api/v1/hackathons') && url.searchParams.get('search') === title;
  });
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  expect((await searched).ok(), `搜索黑客松失败: ${title}`).toBeTruthy();
}

// 登录态是 Bearer access token (sessionStorage), context.request 不自动携带 —— 手动带 header
async function authedRequest(
  context: BrowserContext,
  page: Page,
  method: string,
  url: string,
  data?: unknown,
) {
  const token = await page.evaluate(() => sessionStorage.getItem('aicourse.accessToken'));
  return context.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { Authorization: `Bearer ${token}` },
  });
}

/** 读取活动当前状态: 报名表字段配置 */
async function fetchFields(context: BrowserContext, page: Page) {
  const res = await authedRequest(context, page, 'GET', `/api/v1/hackathons/${hackathonId}`);
  expect(res.ok(), `读取黑客松详情失败: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as { registrationFields?: Array<{ id: string; label: string; type: string; options?: string[] }> | null };
}

/** 读取报名记录: 报名条数 / 答案 / 提交时快照 / 审核状态 */
async function fetchRegistrations(context: BrowserContext, page: Page) {
  const res = await authedRequest(context, page, 'GET', `/api/v1/hackathons/${hackathonId}/registrations?limit=100`);
  expect(res.ok(), `读取报名列表失败: ${await res.text()}`).toBeTruthy();
  return (await res.json()) as {
    total: number;
    items: Array<{
      id: string;
      status: string;
      answers?: Record<string, unknown> | null;
      formSnapshot?: Array<{ id: string; label: string }> | null;
      reviewStatus: string;
      deletedAt?: string | null;
    }>;
  };
}

/** 红线断言: 报名表字段、报名记录、答案、快照必须全部完好 */
async function expectRegistrationDataIntact(context: BrowserContext, page: Page, stage: string) {
  const detail = await fetchFields(context, page);
  const fields = detail.registrationFields ?? [];

  expect(fields.length, `${stage}: 报名表字段数量不应被清空`).toBe(FORM_FIELDS.length);
  expect(fields.map((f) => f.id), `${stage}: 报名字段 id 应保持不变`).toEqual(FORM_FIELDS.map((f) => f.id));
  expect(fields.map((f) => f.label), `${stage}: 报名字段名称应保持不变`).toEqual(FORM_FIELDS.map((f) => f.label));
  const track = fields.find((f) => f.id === 'f_track');
  expect(track?.options, `${stage}: 单选字段的选项不应丢失`).toEqual(['AI 应用', '智能体']);

  const registrations = await fetchRegistrations(context, page);
  expect(registrations.total, `${stage}: 报名记录条数不应减少`).toBe(1);

  const registration = registrations.items[0];
  expect(registration.id, `${stage}: 报名记录 id 应保持不变`).toBe(registrationId);
  expect(registration.deletedAt ?? null, `${stage}: 报名记录不应被软删`).toBeNull();
  expect(registration.answers, `${stage}: 报名答案不应丢失或被改写`).toEqual(ANSWERS);
  expect(registration.formSnapshot?.map((f) => f.id), `${stage}: 提交时表单快照应保留`).toEqual(
    FORM_FIELDS.map((f) => f.id),
  );
  return registration;
}

test.describe.serial('黑客松报名数据保全', () => {
  test.beforeAll(async ({ browser }) => {
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await login(adminPage, ADMIN.email, ADMIN.password);

    const createRes = await authedRequest(adminContext, adminPage, 'POST', '/api/v1/hackathons', {
      title: TITLE,
      description: '报名数据保全回归 fixture',
      status: 'active',
      startDate: inDays(1),
      endDate: inDays(8),
      // 报名截止必须早于活动开始(服务端校验), 取未来 6 小时保证当前可报名
      registerDeadline: new Date(Date.now() + 6 * 3_600_000).toISOString(),
      submissionDeadline: inDays(7),
      registrationMode: 'internal',
      registrationFields: FORM_FIELDS,
    });
    expect(createRes.ok(), `创建黑客松失败: ${await createRes.text()}`).toBeTruthy();
    const created = (await createRes.json()) as { id: string };
    hackathonId = created.id;

    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await login(studentPage, STUDENT.email, STUDENT.password);
    const registerRes = await authedRequest(studentContext, studentPage, 'POST', `/api/v1/hackathons/${hackathonId}/register`, {
      answers: ANSWERS,
    });
    expect(registerRes.ok(), `学员报名失败: ${await registerRes.text()}`).toBeTruthy();
    const registration = (await registerRes.json()) as { id: string };
    registrationId = registration.id;

    await studentContext.close();
    await adminContext.close();
  });

  // 清理 fixture, 避免残留活动泄进首页列表(首页只拉 active/upcoming/finished)。
  // 注意: 删除守卫已收紧 —— 存在报名记录(含已取消)时活动不可删除, 外键 onDelete: Cascade
  // 会把报名行连同 answers / formSnapshot 一起清空。所以这里只下架, 不删除。
  test.afterAll(async ({ browser }) => {
    if (!hackathonId) return;
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await login(adminPage, ADMIN.email, ADMIN.password);
    const cancelRes = await authedRequest(adminContext, adminPage, 'PATCH', `/api/v1/hackathons/${hackathonId}`, {
      status: 'cancelled',
    });
    expect(cancelRes.ok(), `下架 fixture 黑客松失败: ${await cancelRes.text()}`).toBeTruthy();
    await adminContext.close();
  });

  test('管理员在新版管理页保存基础信息后, 报名表字段与报名记录完好', async ({ page, isMobile }) => {
    // AdminLayout 在 <md 视口拦截并提示桌面访问(产品行为), 移动端没有 admin 工作台可测
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await login(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    await searchAdminHackathon(page, TITLE);
    // 列表里活动标题本身就是编辑入口(不再有单独的「管理」按钮)
    // exact: true —— 「取消活动 {标题}」「删除活动 {标题}」的 aria-label 也含标题, 子串匹配会命中多个
    const titleButton = page.getByRole('button', { name: TITLE, exact: true });
    await expect(titleButton).toBeVisible({ timeout: 15_000 });
    await titleButton.click();
    await expect(page.getByText(`编辑 · ${TITLE}`)).toBeVisible();

    // 只改标题, 不碰报名表 —— 这正是最容易把 registrationFields 覆盖成空数组的操作
    // 管理页的字段用共享 AdminField 渲染: <label htmlFor> 与 input 是兄弟节点,
    // 不是嵌套关系, 所以只能用 getByLabel 走 label 关联, 不能 locator('label').locator('input')
    const titleInput = page.getByLabel(/^标题/);
    await titleInput.fill(TITLE_EDITED);
    const saveBasicButton = page.getByRole('button', { name: '保存基础信息' });
    await expect(saveBasicButton).toBeEnabled();
    const basicPatch = page.waitForRequest(
      (req) => req.method() === 'PATCH' && req.url().endsWith(`/api/v1/hackathons/${hackathonId}`),
    );
    await saveBasicButton.click();
    const basicPayload = (await basicPatch).postDataJSON() as Record<string, unknown>;
    expect(basicPayload.title).toBe(TITLE_EDITED);
    expect('registrationFields' in basicPayload, '保存基础信息不应附带 registrationFields').toBe(false);
    await expect(page.getByText('基础信息已保存', { exact: true })).toBeVisible({ timeout: 15_000 });
    // 新版分区保存后留在编辑页与当前页签
    await expect(page).toHaveURL(`/admin/hackathons/${hackathonId}`);
    await expect(page.getByRole('tab', { name: '基础信息' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText(`编辑 · ${TITLE_EDITED}`)).toBeVisible();

    await expectRegistrationDataIntact(context, page, '保存基础信息后');

    // 标题确实改成了新值, 证明这次保存真的落库了(不是没保存所以"没丢")
    const detail = await fetchFields(context, page);
    expect((detail as { title?: string }).title).toBe(TITLE_EDITED);
  });

  test('在报名表 tab 直接保存, 报名字段配置不丢', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await login(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    await searchAdminHackathon(page, TITLE_EDITED);
    const titleButton = page.getByRole('button', { name: TITLE_EDITED, exact: true });
    await expect(titleButton).toBeVisible({ timeout: 15_000 });
    await titleButton.click();
    await page.getByRole('tab', { name: '报名表' }).click();

    // 表单里两个字段都在
    await expect(page.getByLabel('字段名称')).toHaveCount(FORM_FIELDS.length);

    const saveRegistrationButton = page.getByRole('button', { name: '保存报名设置' });
    await expect(saveRegistrationButton).toBeEnabled();
    const registrationPatch = page.waitForRequest(
      (req) => req.method() === 'PATCH' && req.url().endsWith(`/api/v1/hackathons/${hackathonId}`),
    );
    await saveRegistrationButton.click();
    const registrationPayload = (await registrationPatch).postDataJSON() as Record<string, unknown>;
    expect(Object.keys(registrationPayload).sort()).toEqual(['registrationFields', 'registrationMode']);
    await expect(page.getByText('报名设置已保存', { exact: true })).toBeVisible({ timeout: 15_000 });
    // 新版分区保存后留在编辑页与报名表页签
    await expect(page).toHaveURL(`/admin/hackathons/${hackathonId}`);
    await expect(page.getByRole('tab', { name: '报名表' })).toHaveAttribute('aria-selected', 'true');

    await expectRegistrationDataIntact(context, page, '保存报名设置后');
  });

  test('报名人员面板能读到报名详情, 答案完好', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await login(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    // 报名人员已从活动主页面拆到独立 people 页
    await page.goto(`/admin/hackathons/${hackathonId}/people`);
    await expect(page.getByRole('tab', { name: '报名人员' })).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: '查看报名详情' }).click();
    // 详情弹窗要能读出「提交时表单快照」里的字段与答案
    await expect(page.getByText('提交时表单快照')).toBeVisible();
    await expect(page.getByText('参赛项目名')).toBeVisible();
    await expect(page.getByText(ANSWERS.f_project)).toBeVisible();
    await expect(page.getByText(ANSWERS.f_track)).toBeVisible();

    const registration = await expectRegistrationDataIntact(context, page, '查看详情后');
    // v1.13.0 起报名即通过, 不再有「通过报名」动作
    expect(registration.reviewStatus, '报名即通过, 审核状态应直接是已通过').toBe('approved');
  });

  test('取消活动后报名记录仍保留', async ({ page, isMobile }) => {
    test.skip(isMobile, 'admin layout requires desktop viewport');
    await login(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    await searchAdminHackathon(page, TITLE_EDITED);
    const cancelButton = page.getByRole('button', { name: `取消活动 ${TITLE_EDITED}` });
    await expect(cancelButton).toBeVisible({ timeout: 15_000 });
    await cancelButton.click();
    await page.getByRole('button', { name: '确认取消' }).click();
    // 活动状态改为已取消后, 列表里不再提供「取消活动」按钮(status !== 'cancelled' 才渲染)
    await expect(cancelButton).toHaveCount(0, {
      timeout: 15_000,
    });
    await expect(page.getByRole('button', { name: TITLE_EDITED, exact: true })).toBeVisible();
    // 状态确实落到 cancelled(证明这次操作真的执行了, 不是没生效所以"没丢")
    const detail = await fetchFields(context, page);
    expect((detail as { status?: string }).status, '活动状态应为已取消').toBe('cancelled');

    const registration = await expectRegistrationDataIntact(context, page, '取消活动后');
    expect(registration.status, '报名记录状态不应被连带修改').toBe('registered');
  });

  test('存在报名记录时删除活动被拒绝, 报名数据零丢失', async ({ page }) => {
    await login(page, ADMIN.email, ADMIN.password);
    const context = page.context();

    // 删除必须被拒绝 —— 外键 onDelete: Cascade 会把报名行连同答案与表单快照一起清空
    const deleteRes = await authedRequest(context, page, 'DELETE', `/api/v1/hackathons/${hackathonId}`);
    expect(deleteRes.status(), '存在报名记录时删除活动必须被拒绝').toBe(400);
    const body = (await deleteRes.json()) as { message?: string };
    expect(body.message ?? '', '拒绝原因应指向报名数据保全').toContain('报名记录');

    // 活动还在, 报名数据一条不少
    await expectRegistrationDataIntact(context, page, '删除被拒绝后');
  });
});
