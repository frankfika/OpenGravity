import { BadRequestException } from '@nestjs/common';
import { DISCOVERY_KEY as key } from '@secondplanet/shared-types';
import { CmsConfigService } from './cms-config.service';
import type { PrismaService } from '../prisma/prisma.service';

const siteSetting = { create: jest.fn(), update: jest.fn() };
const service = new CmsConfigService({ siteSetting } as unknown as PrismaService);
const item = { kind: 'project', title: '语音助手', summary: '需要贡献者', href: '/courses/voice' };
it.each([
  { href: '//example.org' }, { href: '/courses/../admin' }, { href: 'javascript:alert(1)' },
  { href: '/dashboard' }, { href: '/\\example.org' }, { kind: 'event' }, { secret: 'private' },
])('rejects invalid discovery records on both write paths %j', change => {
  const value = [{ ...item, ...change }];
  expect(() => service.createSiteSetting({ key, value })).toThrow(BadRequestException);
  expect(() => service.updateSiteSetting(key, { value })).toThrow(BadRequestException);
});
it('accepts public links and leaves unrelated settings alone', () => {
  const value = [item, { ...item, kind: 'event', startsAt: '2026-12-13T10:00:00+08:00', href: 'https://example.org' }];
  service.createSiteSetting({ key, value });
  expect(siteSetting.create).toHaveBeenCalledWith({ data: { key, value } });
  service.updateSiteSetting('brand.name', { value: 'Example' });
  expect(siteSetting.update).toHaveBeenCalledWith({ where: { key: 'brand.name' }, data: { value: 'Example' } });
});

it('keeps the article on the admin record and sends only the internal link in public feeds', async () => {
  const articleId = '8d1d1f96-057e-442e-9875-631f20ca6f2c';
  const article = { ...item, href: '', articleId, body: '## 图文正文' };
  const row = { key, value: [article] };
  const config = new CmsConfigService({ siteSetting: {
    findUnique: async () => row, findMany: async () => [row],
  } } as unknown as PrismaService);
  expect(await config.listSiteSettings()).toEqual([row]);
  const card = { ...item, href: '/discover/project/' + articleId };
  expect(await config.publicSiteSettings()).toEqual([{ key, value: [card] }]);
  expect(await config.getSiteSettingsByKeys([key])).toEqual({ [key]: [card] });
  expect(await config.discoveryArticle(articleId)).toEqual(article);
  await expect(config.discoveryArticle('missing')).rejects.toThrow('下架');
  expect(() => service.updateSiteSetting(key, { value: [article, article] })).toThrow(BadRequestException);
  expect(() => service.updateSiteSetting(key, { value: [{...article, kind: 'event', startsAt: new Date().toISOString(), href: '/hackathons/1'}] })).toThrow(BadRequestException);
});
