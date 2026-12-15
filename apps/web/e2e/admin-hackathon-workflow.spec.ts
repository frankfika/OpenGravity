import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const event = {
  id: 'practice', title: '创新挑战赛', description: '隔离界面验收', status: 'upcoming',
  startDate: '2027-02-01T00:00:00Z', endDate: '2027-02-03T00:00:00Z',
  registrationMode: 'internal', registrationFields: [], channel: 'open', published: true,
};
const csv = '\uFEFF作品名称,作者,状态\r\n星图,陈同学,已提交';
const author = { id: 'u1', name: '陈同学', email: 'chen@example.test' };

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, '管理后台仅支持桌面视口');
  const admin = { ...author, id: 'admin', role: 'admin' };
  await page.addInitScript(() => sessionStorage.setItem('aicourse.accessToken', 'local-ui-test-token'));
  let attempts = 0;
  let currentEvent: Record<string, unknown> = { ...event };
  await page.route('**/api/**', async route => {
    const request = route.request();
    const { pathname: path, searchParams: query } = new URL(request.url());
    let data: unknown = [];
    if (path.endsWith('/users/me')) data = admin;
    else if (path.endsWith('/auth/refresh')) data = { accessToken: 'local-ui-test-token', user: admin };
    else if (path.endsWith('/hackathons')) {
      data = query.get('page') === '1' && !query.has('search')
        ? Array.from({ length: 21 }, (_, i) => ({ ...event, id: String(i), title: '活动 ' + i }))
        : [currentEvent];
    } else if (path.endsWith('/hackathons/practice')) {
      if (request.method() === 'PATCH') {
        currentEvent = { ...currentEvent, ...request.postDataJSON() };
      }
      data = currentEvent;
    } else if (path.endsWith('/registrations/summary')) data = { active: 1, cancelled: 0, total: 1 };
    else if (path.endsWith('/registrations')) data = { total: 1, items: [{
      id: 'r', user: author, userId: author.id, status: 'registered', registeredAt: '2026-12-08',
      formSnapshot: [{ id: 'contact', label: '联系方式', type: 'text' }], answers: { contact: 'demo-contact' },
    }] };
    else if (path.endsWith('/submissions/page')) data = { total: 21, items: [{
      id: 's', title: query.get('page') === '2' ? '星图' : '星海', user: author, status: 'submitted',
    }] };
    else if (path.endsWith('/submissions/export')) {
      if (++attempts === 1) return route.fulfill({ status: 403, json: { message: 'Forbidden' } });
      return route.fulfill({ contentType: 'text/csv', body: csv });
    }
    await route.fulfill({ json: data });
  });
});

test('活动翻页、报名表配置、预览和保存', async ({ page }) => {
  await page.goto('/admin/hackathons');
  await page.getByRole('button', { name: '下一页' }).click();
  await page.getByRole('button', { name: event.title, exact: true }).click();
  await page.getByRole('tab', { name: '报名表', exact: true }).click();
  await expect(page.getByText('生效范围 · 报名表')).toBeVisible();
  await page.getByLabel('新字段类型').selectOption('multiselect');
  await page.getByRole('button', { name: '添加字段' }).click();
  await page.getByLabel('字段名称').fill('意向赛道');
  const input = page.getByLabel(/选项（用中文/);
  await input.pressSequentially('AI,Web');
  await expect(input).toHaveValue('AI,Web');
  await input.fill('AI，Web, AI');
  await expect(page.getByText(/含有重复选项/)).toBeVisible();
  await expect(page.getByRole('button', { name: '保存报名设置', exact: true })).toBeDisabled();
  await input.fill('AI，Web, 设计');
  await page.getByRole('button', { name: '预览表单' }).click();
  await expect(page.getByRole('checkbox', { name: '设计' })).toBeVisible();
  const saving = page.waitForRequest(r => r.method() === 'PATCH' && r.url().endsWith('/hackathons/practice'));
  await page.getByRole('button', { name: '保存报名设置', exact: true }).click();
  const payload = (await saving).postDataJSON() as Record<string, unknown>;
  expect(Object.keys(payload).sort()).toEqual(['registrationFields', 'registrationMode']);
  expect(payload.registrationMode).toBe('internal');
  expect(payload.registrationFields).toHaveLength(1);
  expect((payload.registrationFields as Array<Record<string, unknown>>)[0]).toMatchObject({
    label: '意向赛道', type: 'multiselect', options: ['AI', 'Web', '设计'],
  });
  await expect(page.getByText('报名设置已保存', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: '报名表', exact: true })).toHaveAttribute('aria-selected', 'true');
});

test('保存报名设置只提交当前区块 PATCH，不覆盖基础信息草稿', async ({ page }) => {
  await page.goto('/admin/hackathons/practice');
  const titleInput = page.getByRole('textbox', { name: '标题', exact: true });
  await expect(titleInput).toHaveValue(event.title);
  await titleInput.fill('未保存的基础信息草稿');

  await page.getByRole('tab', { name: '报名表', exact: true }).click();
  await expect(page.getByText('生效范围 · 报名表')).toBeVisible();
  await expect(page.getByText(/其他栏目有未保存草稿：基础信息/)).toBeVisible();

  await page.getByRole('button', { name: /外部链接/ }).click();
  await page.getByLabel(/^外链 URL/).fill('https://example.test/signup');
  await page.getByLabel(/^按钮文案/).fill('前往外部报名');

  const saving = page.waitForRequest(r => r.method() === 'PATCH' && r.url().endsWith('/hackathons/practice'));
  await page.getByRole('button', { name: '保存报名设置', exact: true }).click();
  const payload = (await saving).postDataJSON() as Record<string, unknown>;
  expect(payload).toEqual({
    registrationMode: 'external',
    registrationUrl: 'https://example.test/signup',
    registrationLabel: '前往外部报名',
  });
  await expect(
    page.getByText('报名设置已保存，未提交的「基础信息」草稿已保留', { exact: true }),
  ).toBeVisible();

  await page.getByRole('tab', { name: '基础信息', exact: true }).click();
  await expect(titleInput).toHaveValue('未保存的基础信息草稿');
  await expect(page.getByText('本区有未保存修改')).toBeVisible();

  await page.reload();
  await expect(page.getByRole('textbox', { name: '标题', exact: true })).toHaveValue(event.title);
  await page.getByRole('tab', { name: '报名表', exact: true }).click();
  await expect(page.getByLabel(/^外链 URL/)).toHaveValue('https://example.test/signup');
  await expect(page.getByLabel(/^按钮文案/)).toHaveValue('前往外部报名');
});

test('切换页签保留检索及评分，作品跨页下载可重试', async ({ page }) => {
  await page.goto('/admin/hackathons/practice/people');
  await expect(page.getByText('联系方式 · demo-contact')).toBeVisible();
  await page.getByLabel('搜索报名人').fill('demo-contact');
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await page.getByRole('tab', { name: '参赛作品' }).click();
  await page.getByLabel('搜索参赛作品').fill('陈同学');
  await expect(page.getByRole('button', { name: /导出 CSV/ })).toBeDisabled();
  await page.getByRole('button', { name: '搜索', exact: true }).click();
  await page.getByLabel('按作品状态筛选').selectOption('submitted');
  await page.getByRole('button', { name: '下一页' }).click();
  await expect(page.getByText('星图', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '评审', exact: true }).click();
  await page.getByLabel(/评分/).fill('91');
  await page.getByLabel('评语').fill('保留评审草稿');
  await page.getByRole('tab', { name: '报名人员' }).click();
  await expect(page.getByRole('tabpanel', { name: '报名人员' })).toBeVisible();
  await expect(page.getByLabel('搜索报名人')).toHaveValue('demo-contact');
  await page.getByRole('tab', { name: '参赛作品' }).click();
  const panel = page.getByRole('tabpanel', { name: '参赛作品' });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel('评语')).toHaveValue('保留评审草稿');
  await expect(page.getByLabel(/评分/)).toHaveValue('91');
  await panel.getByRole('button', { name: /按当前筛选导出 CSV/ }).click();
  await expect(page.getByText(/没有导出权限/)).toBeVisible();
  const downloading = page.waitForEvent('download');
  const exporting = page.waitForRequest(/submissions\/export/);
  await page.getByRole('button', { name: '重试导出 CSV' }).click();
  const params = new URL((await exporting).url()).searchParams;
  expect(Object.fromEntries(params)).toEqual({ search: '陈同学', status: 'submitted' });
  const file = await downloading;
  expect(file.suggestedFilename()).toContain('参赛作品-创新挑战赛');
  expect(await readFile(await file.path(), 'utf8')).toBe(csv);
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
});
