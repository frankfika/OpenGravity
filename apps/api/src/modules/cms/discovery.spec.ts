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
