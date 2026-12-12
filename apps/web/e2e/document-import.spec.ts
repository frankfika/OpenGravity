import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
const ADMIN = {
  email: process.env.E2E_ADMIN_EMAIL ?? 'admin@opencsg.com',
  password: process.env.E2E_ADMIN_PASSWORD ?? 'admin123',
};
async function login(page: Page, email: string, password: string) {
  await page.goto('/auth/login');
  await page.getByLabel('邮箱').fill(email);
  await page.getByLabel(/^密码/).fill(password);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page).not.toHaveURL(/\/auth\/login/, { timeout: 10_000 });
}
async function authedRequest(
  context: import('@playwright/test').BrowserContext,
  page: Page,
  method: string,
  url: string,
  data?: unknown,
) {
  const token = await page.evaluate(() => sessionStorage.getItem('aicourse.accessToken'));
  return context.request.fetch(url, {
    method,
    data,
    headers: { Origin: new URL(page.url()).origin, Authorization: `Bearer ${token}` },
  });
}
import { deflateRawSync, crc32 } from 'node:zlib';
import { readFileSync } from 'node:fs';

// Small synthetic Word package, with no external fixtures or real participant data.
function docx(title: string, picture: boolean) {
  const text = (s: string) => Buffer.from(s);
  const entries: Record<string, Buffer> = {
    'word/document.xml': text(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="urn:r" xmlns:a="urn:drawing"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>' +
        title +
        '</w:t></w:r></w:p><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>开放交流</w:t></w:r></w:p>' +
        (picture ? '<w:p><w:r><w:drawing><a:blip r:embed="rId2"/></w:drawing></w:r></w:p>' : '') +
        '<w:p><w:r><w:t>欢迎大家参加</w:t></w:r></w:p></w:body></w:document>',
    ),
    'word/_rels/document.xml.rels': text(
      '<Relationships><Relationship Id="rId2" Target="media/cover.webp"/></Relationships>',
    ),
    'word/media/cover.webp': readFileSync('public/images/open-gravity.webp'),
  };
  const files: Buffer[] = [],
    directory: Buffer[] = [];
  let offset = 0;
  for (const [path, data] of Object.entries(entries)) {
    const name = text(path),
      packed = deflateRawSync(data);
    const local = Buffer.alloc(30),
      central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    central.writeUInt32LE(0x02014b50);
    local.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    files.push(local, name, packed);
    offset += local.length + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, ...directory, end]);
}

test('Word 导入活动并在手机端阅读，访客不能发布', async ({ page, browser, isMobile }) => {
  test.skip(isMobile, '桌面编辑并在独立手机视口验收');
  const title = '分享会-' + randomUUID();
  const picture = process.env.E2E_STORAGE_ENABLED === 'true';
  const cms = '/api/v1/admin/cms/site-settings';
  await login(page, ADMIN.email, ADMIN.password);
  const before = await (await authedRequest(page.context(), page, 'GET', cms)).json();
  const previous = before.find((r: { key: string }) => r.key === 'home.discovery');
  await page.goto('/discover/event');
  await page.getByRole('link', { name: /发布活动/ }).click();
  const area = page.getByRole('group', { name: '活动正文' }).getByRole('textbox').first();
  await area.fill('旧内容');
  const picker = page.locator('input[accept*=".docx"]');
  const file = {
    name: '分享会.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
  await picker.setInputFiles({ ...file, buffer: Buffer.from('bad') });
  await expect(page.getByRole('alert')).toContainText('无法打开文档');
  await expect(area).toHaveValue('旧内容');
  await area.fill('');
  await picker.setInputFiles({ ...file, buffer: docx(title, picture) });
  await expect(area).toHaveValue(/开放交流[\s\S]*欢迎大家参加/);
  await expect(page.getByLabel('标题', { exact: true })).toHaveValue(title);
  if (picture) await expect(area).toHaveValue(/开放交流[\s\S]*editor\/content[\s\S]*欢迎大家参加/);
  await page.getByRole('button', { name: '预览' }).click();
  await expect(page.locator('strong', { hasText: '开放交流' })).toBeVisible();
  await page.getByLabel('活动时间', { exact: true }).fill('2099-07-01T14:30');
  const guest = await browser.newPage({ viewport: { width: 375, height: 812 } });
  try {
    await page.getByRole('button', { name: '确认发布' }).click();
    await expect(page.getByRole('link', { name: /查看已发布/ })).toBeVisible();
    await guest.goto('/discover/event');
    await expect(guest.getByRole('link', { name: /发布活动/ })).toHaveCount(0);
    const link = guest.getByRole('link', { name: new RegExp(title) });
    await expect(link).toHaveAttribute('href', /^\/discover\/event\//);
    await link.click();
    await expect(guest.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(guest.locator('article strong')).toHaveText('开放交流');
    if (picture) {
      const img = guest.getByRole('img', { name: '插图 1' });
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
    expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(
      (
        await guest.request.patch(cms + '/home.discovery', {
          headers: { Origin: new URL(guest.url()).origin },
          data: { valueJson: [] },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await guest.close();
    const after = await (await authedRequest(page.context(), page, 'GET', cms)).json();
    const items = after.find((r: { key: string }) => r.key === 'home.discovery')?.value;
    if (items?.some((r: { title: string }) => r.title === title)) {
      const valueJson = items.filter((r: { title: string }) => r.title !== title);
      const remove = !previous && !valueJson.length;
      const cleanup = await authedRequest(
        page.context(),
        page,
        remove ? 'DELETE' : 'PATCH',
        cms + '/home.discovery',
        remove ? undefined : { valueJson },
      );
      expect(
        cleanup.ok(),
        String(cleanup.status()) + ' ' + (await cleanup.text()).slice(0, 130),
      ).toBeTruthy();
    }
  }
});
