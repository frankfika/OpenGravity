import { readFile } from 'node:fs/promises';
import { expect, test as base, type Locator, type Page } from '@playwright/test';

const course = {
  id: 'qa-entry-course', title: '合成音频入门课', description: '离线课程样例',
  courseType: 'own', costType: 'free', price: 0, level: 'Beginner', duration: '1h',
  instructor: '示例讲师', thumbnail: '', tags: '[]', learningPoints: '[]', chapters: [],
};
const event = {
  id: 'qa-entry-event', title: '合成音频挑战赛', description: '离线赛事样例',
  channel: 'open', status: 'upcoming', registrationMode: 'internal',
  startDate: '2099-06-10T00:00:00Z', endDate: '2099-06-12T00:00:00Z',
};
const projectArticle = {
  articleId: '2ad8af84-9fd4-46b4-bd31-9f250946ee16', kind: 'project',
  title: '开源音频标注器', summary: '离线项目样例', href: '',
  body: '这个合成项目演示如何给音频片段添加标签。',
};
const coursePath = '/courses/' + course.id;
const eventPath = '/hackathons/' + event.id;
const articlePath = '/discover/project/' + projectArticle.articleId;
const reads: Record<string, unknown> = {
  '/courses': [course],
  [coursePath]: course,
  [coursePath + '/similar']: [],
  [coursePath + '/reviews']: { items: [], total: 0 },
  ['/practices' + coursePath]: [],
  '/hackathons': [event],
  [eventPath]: event,
  [eventPath + '/announcements']: [],
  ['/discovery/' + projectArticle.articleId]: projectArticle,
  '/site/topics': [],
  '/site-settings': {}, '/page-settings': {}, '/i18n/messages': {},
  '/enum-translations': [], '/course-categories': [], '/footer-columns': [],
  '/auth/providers': { providers: [] },
  '/chat/capabilities': { enabled: false },
  '/ai-personal-courses/capabilities': { enabled: false },
};

// Each project gets its own anonymous context. Only the local frontend may serve assets.
const test = base.extend({
  page: async ({ page, context, baseURL }, use) => {
    if (!baseURL) throw new Error('离线回归需要本地前端 baseURL');
    const frontend = new URL(baseURL);
    expect(['localhost', '127.0.0.1', '[::1]']).toContain(frontend.hostname);
    const violations: string[] = [];
    await context.routeWebSocket('**/*', () => {}); // Keep sockets (including Vite HMR) offline.
    await context.route('**/*', async (route) => {
      const request = route.request();
      const { origin, pathname } = new URL(request.url());
      const method = request.method();
      if (method === 'POST' && pathname === '/api/v1/auth/refresh') {
        return route.fulfill({ status: 401, json: {} });
      }
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        violations.push(method + ' ' + pathname);
        return route.abort();
      }
      if (pathname.startsWith('/api/')) {
        const key = pathname.replace(/^\/api\/v1(?=\/)/, '');
        if (/\/(me|mine|my-registration|learning-home)(\/|$)/.test(key)) {
          violations.push('游客读取 ' + pathname);
        }
        return Object.hasOwn(reads, key)
          ? route.fulfill({ json: reads[key] })
          : route.fulfill({ status: 404, json: {} });
      }
      if (origin !== frontend.origin || ['fetch', 'xhr', 'ping', 'eventsource'].includes(request.resourceType())) {
        return route.abort();
      }
      return route.continue();
    });
    await use(page);
    expect(violations, '游客访问期间的写请求或私人数据请求').toEqual([]);
  },
});

test.use({ serviceWorkers: 'block', storageState: { cookies: [], origins: [] } });

async function homeNav(page: Page, name: string, href: string, mobile?: boolean) {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: mobile ? '主导航' : '发现导航', exact: true });
  await expect(nav).toBeVisible();
  const link = nav.getByRole('link', { name, exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveText(name);
  await expect(link).toHaveAttribute('href', href);
  return link;
}

async function enterCreate(page: Page, link: Locator) {
  await link.click();
  await expect(page).toHaveURL('/create');
  await expect(page.getByRole('status', { name: '加载中' })).toBeHidden();
  await expect(page.locator('#notfound-search')).toHaveCount(0);
  await expect(page.locator('#create-title')).toBeVisible();
}

async function checkCreateRoundTrip(page: Page, detail: string, title: string, createLabel: string, returnLabel: string) {
  const sourceUrl = detail + '?email=guest%40example.invalid&ref=qa-entry#qa-profile';
  await page.goto(sourceUrl);
  await expect(page).toHaveURL(sourceUrl);
  const main = page.getByRole('main');
  const heading = main.getByRole('heading', { name: title, level: 1, exact: true });
  await expect(heading).toBeVisible();
  const createLink = main.getByRole('link', { name: createLabel, exact: true });
  await expect(createLink).toHaveAttribute('href', '/create');
  await enterCreate(page, createLink);
  await expect(page.locator('#create-title')).toHaveValue(`《${title}》讲解`);
  await expect(page.locator('#create-scene-text-0')).toHaveValue('');

  const returnLink = main.getByRole('link', { name: returnLabel, exact: true });
  await expect(returnLink).toHaveAttribute('href', detail);
  await returnLink.click();
  await expect(page).toHaveURL(detail);
  await expect(heading).toBeVisible();
}

test('游客从首页导航进入创作', async ({ page, isMobile }) => {
  await enterCreate(page, await homeNav(page, '创作', '/create', isMobile));
});

test('游客取消离开后保留草稿，下载讲解后可直接进入课程', async ({ page, isMobile }) => {
  await enterCreate(page, await homeNav(page, '创作', '/create', isMobile));
  const title = '合成音频实验讲解';
  const scene = { heading: '聆听示例', text: '比较两段合成音频的音色。' };
  const draftValues = [title, scene.heading, scene.text];
  const draftRequests: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    const parts = [url, request.postData() ?? ''];
    new URL(url).searchParams.forEach((value, key) => parts.push(key, value));
    if (parts.some((part) => draftValues.some((value) => part.includes(value)))) {
      draftRequests.push(request.method() + ' ' + url);
    }
  });
  const titleInput = page.locator('#create-title');
  const headingInput = page.locator('#create-scene-heading-0');
  const textInput = page.locator('#create-scene-text-0');
  await titleInput.fill(title);
  await headingInput.fill(scene.heading);
  await textInput.fill(scene.text);

  const nav = page.getByRole('navigation', { name: isMobile ? '主导航' : '发现导航', exact: true });
  const courses = nav.getByRole('link', { name: '课程', exact: true });
  await courses.click();
  const dialog = page.getByRole('alertdialog', { name: '离开创作页？', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/create');
  await expect(titleInput).toHaveValue(title);
  await expect(headingInput).toHaveValue(scene.heading);
  await expect(textInput).toHaveValue(scene.text);

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: /下载讲解/ }).click();
  const content = await readFile(await (await downloading).path(), 'utf8');
  expect(JSON.parse(content)).toEqual({ format: 'og-explainer/1', title, scenes: [scene] });
  await expect(page.getByText('草稿只在当前页面，离开前请下载。', { exact: true })).toBeVisible();
  await courses.click();
  await expect(page).toHaveURL('/courses');
  await expect(dialog).toBeHidden();
  expect(draftRequests, '编辑、下载和离开期间携带草稿内容的请求').toEqual([]);
});

for (const journey of [
  { nav: '课程', list: '/courses', card: '查看课程：' + course.title, title: course.title,
    detail: coursePath, primary: '登录后加入课程', from: coursePath,
    createLabel: '为这门课程创作讲解', returnLabel: '返回这门课程' },
  { nav: '黑客松', list: '/hackathons', card: '查看赛事：' + event.title, title: event.title,
    detail: eventPath, primary: '报名参赛', from: eventPath + '?register=1',
    createLabel: '为这场黑客松创作讲解', returnLabel: '返回这场黑客松' },
]) {
  test('游客从首页进入' + journey.nav + '，能使用原主入口和详情创作入口', async ({ page, isMobile }) => {
    const link = await homeNav(page, journey.nav, journey.list, isMobile);
    await link.click();
    await expect(page).toHaveURL(journey.list);
    const main = page.getByRole('main');
    await main.getByRole('link', { name: journey.card, exact: true }).click();
    await expect(page).toHaveURL(journey.detail);
    const title = main.getByRole('heading', { name: journey.title, level: 1, exact: true });
    await expect(title).toBeVisible();

    await main.getByRole('link', { name: journey.primary, exact: true }).click();
    await expect(page).toHaveURL('/auth/login?from=' + encodeURIComponent(journey.from));
    await page.goBack();
    await expect(title).toBeVisible();
    await checkCreateRoundTrip(page, journey.detail, journey.title, journey.createLabel, journey.returnLabel);
  });
}

test('游客从开源项目文章进入创作并返回同一篇原文', async ({ page }) => {
  await checkCreateRoundTrip(page, articlePath, projectArticle.title, '为这篇开源项目创作讲解', '返回原文');
  const article = page.getByRole('main').getByRole('article');
  await expect(article.getByText(projectArticle.body, { exact: true })).toBeVisible();
});
