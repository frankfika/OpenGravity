/**
 * 黑客松「报名 → 提交作品」学员主链路 E2E
 *
 * 覆盖功能ID(见 docs/PRODUCT_MANUAL.md 第 3 节):
 *   F-25 7 类字段自定义报名表 —— **学员端**报名 UI(此前只有后台侧有 E2E 覆盖)
 *   F-29 作品提交 —— 报名后即可建作品、提交作品
 *
 * v1.12.0 起组队功能下线、v1.13.0 起报名即通过(不再有审核态),
 * 所以本文件覆盖的链路是「报名 → 直接建作品 → 提交 → 评审态锁审」。
 *
 * 断言全是行为断言(不是「页面能打开」):
 *   ① 报名答案一字不差落库, 报名状态为 registered 且审核状态直接 approved;
 *   ② 报名后作品区可见, 新建作品的 POST body 带上作品标题并真的落库;
 *   ③ 提交作品后状态变「已提交」, 评审态下编辑/提交入口消失(6 态锁审)。
 *
 * 本文件用真实 API + 真实数据库跑完整链路, 不做任何 mock。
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

const TITLE = `学员主链路 ${Date.now()}`;
const WORK_TITLE = `第二星球观测站 ${Date.now()}`;

/** 报名表字段配置 —— 学员端会按 label 渲染成真实控件 */
const FORM_FIELDS = [
  { id: 'f_project', type: 'text', label: '参赛项目名', required: true, placeholder: '请填写项目名' },
  { id: 'f_track', type: 'select', label: '参赛赛道', required: true, options: ['AI 应用', '智能体'] },
];

const ANSWERS = { f_project: '第二星球观测站', f_track: '智能体' };

const inDays = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();

let hackathonId = '';

/**
 * 冷启动时 Vite 的依赖优化器会触发整页 reload, 首次导航会被 abort(ERR_ABORTED)。
 * 重试即可 —— 不是业务失败。
 */
async function gotoStable(page: Page, path: string) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded' });
      return;
    } catch (error) {
      if (attempt === 3) throw error;
      await page.waitForTimeout(1000);
    }
  }
}

/**
 * 失败诊断: 记录 >=400 的响应与失败请求。
 * 断言失败时把清单带进错误信息 —— 不用再猜「是页面挂了还是接口挂了」。
 */
function trackApiFailures(page: Page) {
  const failures: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failures.push(`${response.status()} ${response.request().method()} ${response.url()}`);
    }
  });
  page.on('requestfailed', (request) => {
    failures.push(`FAILED ${request.method()} ${request.url()} — ${request.failure()?.errorText ?? 'unknown'}`);
  });
  return failures;
}

/**
 * 建立登录态: 直接调登录接口拿 access token, 注入 sessionStorage。
 *
 * 为什么不用 UI 登录:
 *   ① 登录接口有限流(5/秒, 30/分 —— 按 IP 计, 沙箱里多个 agent 的 API 实例
 *      共用 Redis 计数器), 连续多次 UI 登录会随机失败;
 *   ② 沙箱里 Vite 冷编译整站 SPA, 登录页首屏可能超时, 把用例时间预算吃光。
 *   登录页本身的功能由 full-pages.spec.ts 覆盖, 本文件要测的是黑客松/实践项目链路。
 */
async function signIn(page: Page, email: string, password: string) {
  page.setDefaultNavigationTimeout(60_000);
  const token = await cachedToken(page.context(), email, password);
  await page.addInitScript((value) => {
    window.sessionStorage.setItem('aicourse.accessToken', value as string);
  }, token);
}

/**
 * 登录是限流接口(5/秒, 30/分 —— 按 IP 计, 沙箱里多个 agent 共用 Redis 计数),
 * 而且首屏 Vite 冷编译时 React 可能还没挂上 onClick(点击静默失效)。
 * 所以: ① 失败重试; ② 管理员 token 缓存复用, 别把配额浪费在重复登录上。
 */
const TOKEN_TTL_MS = 10 * 60 * 1000;
const tokenCache = new Map<string, { token: string; at: number }>();

async function cachedToken(context: BrowserContext, email: string, password: string) {
  const cached = tokenCache.get(email);
  if (cached && Date.now() - cached.at < TOKEN_TTL_MS) return cached.token;
  const res = await context.request.post('/api/v1/auth/login', { data: { email, password } });
  expect(res.ok(), `登录失败(${email}): ${await res.text()}`).toBeTruthy();
  const token = ((await res.json()) as { accessToken: string }).accessToken;
  tokenCache.set(email, { token, at: Date.now() });
  return token;
}


/** 带 Bearer token 的直连请求 */
async function apiFetch(
  context: BrowserContext,
  token: string,
  method: string,
  url: string,
  data?: unknown,
) {
  return context.request.fetch(url, {
    method,
    ...(data === undefined ? {} : { data }),
    headers: { Authorization: `Bearer ${token}` },
    // 显式超时: 挂起时立刻给出「哪个接口卡住了」, 而不是把整个用例耗到超时
    timeout: 20_000,
  });
}

/** 登录态是 Bearer access token(sessionStorage), context.request 不自动携带 —— 手动带 header */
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
    timeout: 20_000,
  });
}

test.describe.serial('黑客松学员主链路: 报名 → 提交作品', () => {
  // 冷启动下 Vite 首次编译整站 SPA 较慢(NFS), 单个用例放宽到 120s
  test.describe.configure({ timeout: 120_000 });

  test.beforeAll(async ({ browser }) => {
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);

    const createRes = await apiFetch(adminContext, adminToken, 'POST', '/api/v1/hackathons', {
      title: TITLE,
      description: '学员主链路 fixture',
      status: 'active',
      // 时间窗口的三条硬约束(后端 validateHackathonDates / register / ensureSubmissionOpen):
      //   创建:registerDeadline 必须 ≤ startDate
      //   报名:registerDeadline 不得早于 now
      //   提交:startDate 不得晚于 now
      // 三者同时成立会让「报名窗口」与「提交窗口」互斥,所以这里**不设**报名截止 ——
      // 报名由 status='active' 控制,提交窗口用过去的 startDate 打开。
      startDate: inDays(-1),
      endDate: inDays(8),
      submissionDeadline: inDays(7),
      registrationMode: 'internal',
      registrationFields: FORM_FIELDS,
    });
    expect(createRes.ok(), `创建黑客松失败: ${await createRes.text()}`).toBeTruthy();
    hackathonId = ((await createRes.json()) as { id: string }).id;

    await adminContext.close();
  });

  /**
   * 清理 fixture。
   * 只「下架」不删除: 存在报名记录时后端删除守卫会 400(外键 Cascade 会清掉报名答案),
   * 这正是「报名数据保全」红线。
   */
  test.afterAll(async ({ browser }) => {
    // 清理 hook 默认超时只有 30s, 登录接口慢的时候容易踩线
    test.setTimeout(60_000);
    if (!hackathonId) return;
    const adminContext = await browser.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const cancelRes = await apiFetch(adminContext, adminToken, 'PATCH', `/api/v1/hackathons/${hackathonId}`, {
      status: 'cancelled',
    });
    expect(cancelRes.ok(), `下架 fixture 黑客松失败: ${await cancelRes.text()}`).toBeTruthy();
    await adminContext.close();
  });

  test('学员填表报名: 答案一字不差落库, 报名即通过', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);

    await gotoStable(page, `/hackathons/${hackathonId}`);
    // 详情页的报名入口文案是「报名参赛」(登录态渲染成 button, 未登录才是 Link)
    const register = page.getByRole('button', { name: '报名参赛', exact: true });
    const brand = await page.evaluate(() => {
      const rgb = getComputedStyle(document.documentElement).getPropertyValue('--brand-700-rgb');
      return 'rgb(' + rgb.trim().split(/\s+/).join(', ') + ')';
    });
    await expect(register).toHaveCSS('background-color', brand);
    await register.click();
    await expect(page.getByText(`报名 · ${TITLE}`)).toBeVisible();

    // 表单控件用无障碍名定位(不依赖 DOM 结构)。
    // 报名抽屉是 quick 变体: 单选字段渲染成 radiogroup 胶囊(不是 <select>), 提交按钮是「确认报名」。
    await page.getByLabel(/参赛项目名/).fill(ANSWERS.f_project);
    await page
      .getByRole('radiogroup', { name: '参赛赛道' })
      .getByRole('radio', { name: ANSWERS.f_track })
      .click();
    const confirm = page.getByRole('button', { name: '确认报名' });
    await expect(confirm).toHaveCSS('background-color', brand);
    await expect(page.getByRole('dialog')).toContainText('报名截止');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await confirm.click();

    // UI 反馈: 报名即通过, 直接给出成功态
    await expect(page.getByText('已报名', { exact: true })).toBeVisible({ timeout: 15_000 });

    await expect(page.getByRole('link', { name: '我的参赛' })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText(/报名截止/)).toHaveCount(0);
    await expect(page.getByText(/作品提交截止/)).toBeVisible();
    await expect(page.getByRole('button', { name: '取消报名', exact: true })).toHaveCount(0);
    await page.getByRole('link', { name: '赛事介绍' }).click();
    await expect(page.getByRole('heading', { name: '赛事介绍' })).toBeVisible();
    await expect(page.getByRole('button', { name: '新建作品' })).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('link', { name: '赛事介绍' })).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: '查看报名信息' }).click();
    await expect(page.getByText(ANSWERS.f_project, { exact: true })).toBeVisible();
    await page.getByRole('link', { name: '我的报名', exact: true }).click();
    const card = page.locator('article').filter({ hasText: TITLE });
    await expect(card.getByRole('link', { name: '准备参赛作品' })).toHaveAttribute(
      'href', `/hackathons/${hackathonId}?tab=participation`,
    );
    await card.getByRole('link', { name: '准备参赛作品' }).click();
    await expect(page.getByRole('button', { name: /新建作品/ })).toBeVisible();

    // 落库断言(管理员视角读报名列表): 答案不能丢、不能被改写
    const adminContext = await page.context().browser()!.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const res = await apiFetch(adminContext, adminToken, 'GET', `/api/v1/hackathons/${hackathonId}/registrations?limit=100`);
    expect(res.ok(), `读取报名列表失败: ${await res.text()}`).toBeTruthy();
    const body = (await res.json()) as {
      total: number;
      items: Array<{ id: string; answers?: Record<string, unknown> | null; reviewStatus: string; status: string }>;
    };
    expect(body.total, '应当只有本用例这一条报名记录').toBe(1);
    const registration = body.items[0];
    expect(registration.answers, '报名答案必须原样落库').toEqual(ANSWERS);
    expect(registration.reviewStatus, '报名即通过, 审核状态应直接是已通过').toBe('approved');
    expect(registration.status, '报名状态应为已报名').toBe('registered');

    await adminContext.close();
  });

  test('报名后新建作品: 请求与落库都带作品标题', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);
    const failures = trackApiFailures(page);
    await gotoStable(page, `/hackathons/${hackathonId}`);

    // 作品区
    await expect(
      page.getByRole('heading', { name: '参赛作品' }),
      `接口失败清单: ${failures.join(' | ') || '(无)'}`,
    ).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: /新建作品/ }).click();
    const editor = page.getByRole('dialog', { name: '新建参赛作品' });
    const title = editor.getByLabel(/作品标题/);
    const description = editor.getByLabel(/作品介绍/);
    const explainer = {
      format: 'og-explainer/1', title: '我的实践',
      scenes: [{ heading: '实验环境', text: '样本一' }],
    };

    // 预览与导入只应在本机完成。拦下作品创建、上传 API、直传 PUT 和文件表单请求。
    const prematureWrites: string[] = [];
    const importTraffic = '**/*';
    await page.route(importTraffic, async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      const filePost = req.headers()['content-type']?.includes('multipart/form-data');
      if (req.method() === 'PUT' || (req.method() === 'POST' &&
        (/\/(submissions|uploads)(\/|$)/.test(path) || filePost))) {
        prematureWrites.push(`${req.method()} ${path}`);
        await route.abort();
        return;
      }
      await route.fallback();
    });

    await editor.getByLabel('选择讲解文件', { exact: true }).setInputFiles({
      name: 'practice.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(explainer)),
    });
    await expect(editor.getByText('本机预览 · 尚未写入表单', { exact: true })).toBeVisible();
    await expect(title).toHaveValue('');
    await expect(description).toHaveValue('');
    const consent = editor.getByRole('checkbox');
    const applyImport = editor.getByRole('button', { name: '导入到表单', exact: true });
    await expect(consent).not.toBeChecked();
    await expect(applyImport).toHaveAttribute('type', 'button');
    await expect(applyImport).toBeDisabled();
    expect(prematureWrites, '预览讲解时应无创建或上传请求').toEqual([]);

    await consent.check();
    await expect(title).toHaveValue('');
    await expect(description).toHaveValue('');
    await applyImport.click();
    await expect(title).toHaveValue(explainer.title);
    await expect(description).toHaveValue(/实验环境[\s\S]*样本一/);

    await page.getByLabel(/作品标题/).fill(WORK_TITLE);
    await page.getByLabel(/作品介绍/).fill('一个可运行的黑客松作品');
    expect(prematureWrites, '保存草稿前应无创建或上传请求').toEqual([]);
    await page.unroute(importTraffic);

    // 抓真实请求体 —— 直接断言「客户端确实带上了作品标题」
    const createRequest = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().includes(`/api/v1/hackathons/${hackathonId}/submissions`),
    );
    await page.getByRole('button', { name: '保存草稿', exact: true }).click();

    const request = await createRequest;
    const payload = JSON.parse(request.postData() ?? '{}') as { title?: string };
    expect(payload.title, '请求体应带作品标题').toBe(WORK_TITLE);

    // 落库断言
    await expect(page.getByText(WORK_TITLE)).toBeVisible({ timeout: 15_000 });
    // 状态徽章文案就是「草稿 · 未正式提交」
    await expect(page.getByText('草稿 · 未正式提交', { exact: true })).toBeVisible();

    const subsRes = await authedRequest(page.context(), page, 'GET', `/api/v1/hackathons/${hackathonId}/submissions`);
    expect(subsRes.ok(), `读取我的作品失败: ${await subsRes.text()}`).toBeTruthy();
    const submissions = (await subsRes.json()) as Array<{
      id: string;
      title: string;
      status: string;
    }>;
    const work = submissions.find((item) => item.title === WORK_TITLE);
    expect(work, '作品应已落库').toBeTruthy();
    expect(work!.status, '新建作品应为草稿(未提交)').toBe('draft');
    await page.getByRole('banner').getByRole('link', { name: '我的学习与报名' }).click();
    await expect(page.locator('article').filter({ hasText: TITLE }).getByText('继续编辑草稿')).toBeVisible();
  });

  test('提交作品后状态变已提交; 进入评审态后编辑与提交入口消失', async ({ page }) => {
    await signIn(page, STUDENT.email, STUDENT.password);
    await gotoStable(page, `/hackathons/${hackathonId}`);

    await expect(page.getByText(WORK_TITLE)).toBeVisible({ timeout: 15_000 });
    // 草稿卡片的入口是「继续编辑并提交」—— 打开编辑器后, 提交按钮才是「提交作品」
    await page.getByRole('button', { name: '继续编辑并提交', exact: true }).click();
    await page.getByRole('button', { name: '提交作品', exact: true }).click();

    // 状态迁移: 未提交 → 已提交, 且「提交作品」按钮消失
    await expect(page.getByText('已提交', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '提交作品', exact: true })).toHaveCount(0);

    // 评审态(管理员打分)下学员不能再改作品 —— 6 态锁审
    const adminContext = await page.context().browser()!.newContext();
    const adminToken = await cachedToken(adminContext, ADMIN.email, ADMIN.password);
    const subsRes = await apiFetch(adminContext, adminToken, 'GET', `/api/v1/hackathons/${hackathonId}/submissions/all`);
    expect(subsRes.ok(), `读取全部作品失败: ${await subsRes.text()}`).toBeTruthy();
    const all = (await subsRes.json()) as Array<{ id: string; title: string }>;
    const work = all.find((item) => item.title === WORK_TITLE);
    expect(work, '管理员应能看到该作品').toBeTruthy();
    const judgeRes = await apiFetch(
      adminContext,
      adminToken,
      'POST',
      `/api/v1/hackathons/${hackathonId}/submissions/${work!.id}/judge`,
      { score: 88, status: 'under_review' },
    );
    expect(judgeRes.ok(), `评审作品失败: ${await judgeRes.text()}`).toBeTruthy();
    await adminContext.close();

    await gotoStable(page, `/hackathons/${hackathonId}`);
    await expect(page.getByText('评审中', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: '编辑' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '提交作品', exact: true })).toHaveCount(0);
  });
});
