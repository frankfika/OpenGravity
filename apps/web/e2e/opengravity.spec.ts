import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';

// Synthetic dates and responses isolate the timing, account state and editorial examples.
const user = { id: 'visitor', role: 'student', name: '小雨', email: 'visitor@example.test' };
const event = {
  id: 'weekend',
  title: '语音周末挑战',
  status: 'active',
  registrationMode: 'internal',
  startDate: new Date(Date.now() - 3600000).toISOString(),
  endDate: new Date(Date.now() + 86400000).toISOString(),
};
const course = {
  kind: 'platform',
  id: 'a',
  title: '音频处理',
  progress: 40,
  continueHref: '/dashboard/learning/a/lessons/b',
};

function isYellow(color: string) {
  // Allow different shades on light and dark surfaces.
  const [red, green, blue] = (color.match(/\d+/g) ?? []).map(Number);
  return red >= green && green >= red * 0.75 && blue < green * 0.5;
}

async function expectYellowHomeText(page: Page) {
  const samples = await page.locator('header :visible, main :visible, footer :visible').evaluateAll((elements) =>
    elements.flatMap((el) => {
      if (el instanceof HTMLInputElement) {
        return [
          { text: '搜索输入', color: getComputedStyle(el).color },
          { text: el.placeholder, color: getComputedStyle(el, '::placeholder').color },
        ];
      }
      // Only the direct parent determines a text node's rendered color.
      const text = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      return text ? [{ text: text.textContent, color: getComputedStyle(el).color }] : [];
    }),
  );
  expect(samples.length).toBeGreaterThan(0);
  expect(samples.filter(({ color }) => !isYellow(color))).toEqual([]);
}

async function checkHome(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations
      .filter((v) => ['serious', 'critical'].includes(v.impact ?? ''))
      .map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
}

async function fixture(page: Page, role?: string, state?: string) {
  const personal: string[] = [];
  let entries: unknown[] | undefined;
  if (role) await page.addInitScript(() => sessionStorage.setItem('aicourse.accessToken', 'fixture'));
  await page.route('**/api/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const account = { ...user, role };
    let json: unknown = [];
    if (path.endsWith('/auth/refresh')) {
      if (!role) return route.fulfill({ status: 401, json: {} });
      json = { user: account, accessToken: 'fixture' };
    } else if (path.endsWith('/users/me')) json = account;
    else if (path.endsWith('/chat/capabilities')) json = { enabled: true };
    else if (path.endsWith('/capabilities')) json = { enabled: false };
    else if (path.includes('/site-settings')) {
      if (request.method() !== 'GET') entries = request.postDataJSON().valueJson;
      json = entries ? [{ key: 'home.discovery', value: entries }] : [];
    } else if (path.endsWith('/learning-home')) {
      personal.push(path);
      json = { items: [course], nextCursor: null };
    } else if (path.endsWith('/registrations/mine')) {
      personal.push(path);
      json = state
        ? [{ id: 'r', status: 'registered', hackathonId: event.id, hackathon: event, submissionState: state }]
        : [];
    } else if (path.endsWith('/hackathons')) json = [event];
    return route.fulfill({ json });
  });
  return personal;
}

test('游客可搜索与浏览更多，不加载私人数据', async ({ page }) => {
  const privateRequests = await fixture(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: /语音周末挑战/ })).toHaveAttribute(
    'href',
    '/hackathons/weekend?register=1',
  );
  const more = page.getByRole('button', { name: '更多', exact: true });
  await more.click();
  const nav = page.getByRole('navigation', { name: '发现导航' });
  await expect(nav.getByRole('link', { name: '近期活动' })).toBeVisible();
  await expect(nav.getByRole('link', { name: '基金支持' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /参与开源/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /浏览课程/ }).first()).toHaveAttribute('href', '/courses');
  await expectYellowHomeText(page);
  await page.keyboard.press('Escape');
  await expect(more).toBeFocused();
  expect(privateRequests).toEqual([]);
  await checkHome(page);
  await page.getByRole('search').getByRole('textbox').fill('语音');
  await expectYellowHomeText(page);
  await page.getByRole('search').getByRole('textbox').press('Enter');
  await expect(page.getByRole('heading', { name: /搜索「语音」/ })).toBeVisible();
  for (const selector of ['header .og-logo span', 'main h1', 'footer span:visible']) {
    const color = await page.locator(selector).first().evaluate((el) => getComputedStyle(el).color);
    expect(isYellow(color), selector).toBe(false);
  }
});

test('仅展示运营发布的有效合作入口，点击可进入基金页', async ({ page }) => {
  await fixture(page);
  const fund = { kind: 'fund', title: '开源资助', summary: '申请条件', href: 'https://example.org/fund' };
  await page.route('**/api/v1/site-settings*', (route) =>
    route.fulfill({
      json: { 'home.discovery': [fund, { ...fund, kind: 'company', expiresAt: '2020-01-01T00:00:00Z' }] },
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('link', { name: '基金支持' }).click();
  await expect(page.getByRole('heading', { name: '基金支持' })).toBeVisible();
  await expect(page.getByRole('link', { name: /开源资助/ })).toHaveAttribute('href', fund.href);
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await expect(page.getByRole('link', { name: '生态企业' })).toHaveCount(0);
});

for (const state of ['draft', 'submitted']) {
  test('回访首页只突出一个优先行动 · ' + state, async ({ page }) => {
    await fixture(page, 'student', state);
    await page.goto('/');
    const resume = page.locator('.og-resume');
    await expect(resume).toHaveCount(1);
    await expect(resume).toHaveAttribute(
      'href',
      state === 'draft' ? '/hackathons/weekend?tab=participation' : course.continueHref,
    );
    await expect(resume).toContainText(state === 'draft' ? '继续编辑草稿' : '继续学习');
    await expectYellowHomeText(page);
    await checkHome(page);
    await page.reload();
    await expect(resume).toContainText(state === 'draft' ? '继续编辑草稿' : '继续学习');
  });
}

test('运营发布前校验链接，发布后首页与搜索同步', async ({ page, isMobile }) => {
  await fixture(page, 'admin');
  await page.goto('/admin/settings');
  if (isMobile) {
    await expect(page.getByRole('heading', { name: '请用桌面访问' })).toBeVisible();
    return;
  }
  await page.getByRole('button', { name: '首页与发现' }).click();
  await page.getByRole('button', { name: '添加内容' }).click();
  await page.getByLabel('标题', { exact: true }).fill('Waveform');
  await page.getByLabel('介绍', { exact: true }).fill('音频工具');
  await page.getByLabel('公开链接').fill('/dashboard');
  await page.getByRole('button', { name: '发布到前台' }).click();
  await expect(page.getByRole('alert')).toContainText('HTTPS');
  await page.getByRole('combobox', { name: '类型', exact: true }).selectOption('event');
  await page.getByLabel('活动时间', { exact: true }).fill('2099-10-01T12:00');
  await page.getByLabel('公开链接').fill('/hackathons/weekend?tab=overview');
  await page.getByRole('button', { name: '发布到前台' }).click();
  await expect(page.getByRole('alert')).toContainText('黑客松管理');
  await page.getByRole('combobox', { name: '类型', exact: true }).selectOption('project');
  await page.getByLabel('公开链接').fill('https://example.org/audio');
  await page.getByRole('button', { name: '发布到前台' }).click();
  await expect(page.getByText(/已发布，首页/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: /Waveform/ })).toHaveAttribute(
    'href',
    'https://example.org/audio',
  );
  await page.getByRole('search').getByRole('textbox').fill('Waveform');
  await page.getByRole('search').getByRole('textbox').press('Enter');
  await expect(page.getByRole('heading', { name: '项目与社区' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Waveform/ })).toHaveAttribute(
    'href',
    'https://example.org/audio',
  );
});

test('先把问题带入助手草稿，用户确认前不发送', async ({ page }) => {
  await fixture(page, 'student');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/chat/') && request.method() === 'POST') writes.push(request.url());
  });
  await page.goto('/');
  const input = page.getByRole('search').getByRole('textbox');
  await input.fill('帮我找一场语音黑客松');
  await page.getByRole('button', { name: '问 AI 助手' }).click();
  await expect(page.getByTestId('chat-input')).toHaveValue('帮我找一场语音黑客松');
  await expect(page.getByTestId('chat-send')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('chat-input')).toBeHidden();
  await expect(input).toHaveValue('帮我找一场语音黑客松');
  expect(writes).toEqual([]);
});

test('主题只收录相关内容，过期基金不可跳转，品牌可覆盖', async ({ page }) => {
  await fixture(page);
  const project = {
    kind: 'project',
    title: '语音项目',
    summary: '开源项目',
    topic: '声音',
    href: 'https://example.org/audio',
  };
  await page.route('**/api/v1/site-settings*', (route) =>
    route.fulfill({
      json: {
        'brand.name': '测试社区',
        'home.discovery': [
          project,
          { ...project, topic: '其他', title: '图像项目' },
          { ...project, kind: 'mentor', title: '语音导师' },
          { ...project, kind: 'fund', title: '已过期基金', expiresAt: '2020-01-01T00:00:00Z' },
        ],
      },
    }),
  );
  await page.goto('/');
  const logo = page.getByRole('banner').getByRole('link', { name: '测试社区' });
  await expect(logo).toBeVisible();
  await page.getByRole('link', { name: /语音项目/ }).click();
  await expect(page.getByRole('heading', { name: '声音' })).toBeVisible();
  await expect(page.getByRole('link', { name: /语音导师/ })).toBeVisible();
  await expect(page.getByText('已截止')).toBeVisible();
  await expect(page.getByRole('link', { name: /已过期基金/ })).toHaveCount(0);
  await expect(page.getByText('图像项目')).toHaveCount(0);
  await logo.click();
  await expect(page.getByRole('search')).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
});

test('普通活动与黑客松分别展示，活动页不依赖赛事接口', async ({ page }) => {
  await fixture(page);
  const talk = {
    kind: 'event',
    title: '社区分享会',
    startsAt: '2099-06-01T12:00:00Z',
    summary: '技术交流',
    href: 'https://example.org/talk',
  };
  await page.route('**/api/v1/site-settings*', (route) =>
    route.fulfill({
      json: {
        'home.discovery': [
          talk,
          { ...talk, title: '旧赛事链接', href: 'https://www.secondplanet.cc/hackathons/weekend?register=1' },
        ],
      },
    }),
  );
  await page.goto('/');
  const races = page.getByRole('link', { name: '全部黑客松' });
  await expect(races).toHaveAttribute('href', '/hackathons');
  await expect(page.getByRole('link', { name: /语音周末挑战/ })).toBeVisible();
  await expect(page.getByText('社区分享会')).toBeVisible();
  await expect(page.getByText('旧赛事链接')).toHaveCount(0);
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/v1/hackathons')) requests.push(r.url());
  });
  await page.getByRole('link', { name: '全部近期活动' }).click();
  await expect(page).toHaveURL(/\/discover\/event$/);
  await page.reload();
  await expect(page.getByRole('link', { name: /社区分享会/ })).toHaveAttribute('href', talk.href);
  await expect(page.getByText('语音周末挑战')).toHaveCount(0);
  await expect(page.getByText('旧赛事链接')).toHaveCount(0);
  expect(requests).toEqual([]);
  await checkHome(page);
});

test('游客在报名截止后可切换赛事介绍、规则和公告，不能进入个人作品', async ({ page, isMobile }) => {
  await fixture(page);
  await page.route('**/api/v1/hackathons/weekend', (route) =>
    route.fulfill({
      json: {
        ...event,
        channel: 'open',
        description: '挑战简介',
        rules: '个人参赛',
        prizes: '金奖：作品展示',
        registerDeadline: new Date(Date.now() - 3600000).toISOString(),
      },
    }),
  );
  await page.route('**/api/v1/hackathons/weekend/announcements', (route) =>
    route.fulfill({
      json: [{ id: 'a1', title: '赛程通知', content: '周末展示', createdAt: event.startDate }],
    }),
  );
  await page.goto('/hackathons/weekend?tab=participation');
  const signup = page.getByRole('complementary', { name: '赛事报名' });
  await expect(signup.getByText('报名已截止', { exact: true })).toBeVisible();
  await expect(page.getByText('自由报名')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '我的参赛' })).toHaveCount(0);
  await expect(page.getByText('挑战简介')).toBeVisible();
  await expect(page.getByText('个人参赛')).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: '赛事导航' });
  const bounds = await signup.boundingBox();
  const nav = await tabs.boundingBox();
  if (isMobile) expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(nav!.y);
  else expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(nav!.x);
  await tabs.getByRole('link', { name: '规则与奖项' }).click();
  await page.reload();
  await expect(page.getByText('个人参赛')).toBeVisible();
  await expect(page.getByText('赛程通知')).toHaveCount(0);
  await tabs.getByRole('link', { name: /公告/ }).click();
  await expect(page.getByText('赛程通知')).toBeVisible();
  await expect(page.getByText('个人参赛')).toHaveCount(0);
  await checkHome(page);
});
