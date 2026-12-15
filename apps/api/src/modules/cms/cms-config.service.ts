/**
 * CmsConfigService — app_settings + site_settings + page_settings 的纯 Prisma 封装
 */
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppSettingScope, SiteSettingScope } from '@prisma/client';
import { validateJsonValue, assertJsonSize, toPrismaJsonInput } from './cms-config.validator';

import { DISCOVERY_KEY, DISCOVERY_MAX_BYTES, discoveryList, discoveryPath } from '@secondplanet/shared-types';

function validatedSiteValue(key: string, value: unknown) {
  validateJsonValue(value);
  assertJsonSize(value, key === DISCOVERY_KEY ? DISCOVERY_MAX_BYTES : undefined);
  if (key === DISCOVERY_KEY) {
    const result = discoveryList.safeParse(value);
    if (!result.success) {
      const error = result.error.issues[0];
      throw new BadRequestException(`发现内容 ${error.path.join('.')}: ${error.message}`);
    }
    if (result.data.some(row => row.kind === 'event' &&
      /^(?:https:\/\/(?:www\.)?secondplanet\.cc(?::\d+)?)?\/hackathons(?:[/?#]|$)/i.test(row.href))) {
      throw new BadRequestException('赛事请在「黑客松管理」发布');
    }
    return result.data;
  }
  return toPrismaJsonInput(value, 'valueJson');
}

function publicSetting(key: string, value: unknown) {
  if (key !== DISCOVERY_KEY) return value;
  const result = discoveryList.safeParse(value);
  if (!result.success) return [];
  return result.data.map(({ body, articleId, ...item }) =>
    body && articleId ? { ...item, href: discoveryPath(item.kind, articleId) } : item,
  );
}

@Injectable()
export class CmsConfigService {
  constructor(private readonly prisma: PrismaService) {}

  // ---- app_settings ----

  listAppSettings(scope?: string) {
    return this.prisma.appSetting.findMany({
      where: scope ? { scope: scope as AppSettingScope } : {},
      orderBy: { key: 'asc' },
    });
  }

  createAppSetting(data: {
    key: string;
    valueJson: unknown;
    scope?: AppSettingScope;
    description?: string;
  }) {
    validateJsonValue(data.valueJson);
    assertJsonSize(data.valueJson);
    return this.prisma.appSetting.create({
      data: {
        key: data.key,
        valueJson: toPrismaJsonInput(data.valueJson, 'valueJson'),
        ...(data.scope !== undefined ? { scope: data.scope } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  updateAppSetting(
    key: string,
    data: { valueJson?: unknown; scope?: AppSettingScope; description?: string },
  ) {
    if (data.valueJson !== undefined) {
      validateJsonValue(data.valueJson);
      assertJsonSize(data.valueJson);
    }
    return this.prisma.appSetting.update({
      where: { key },
      data: {
        ...(data.valueJson !== undefined
          ? { valueJson: toPrismaJsonInput(data.valueJson, 'valueJson') }
          : {}),
        ...(data.scope !== undefined ? { scope: data.scope } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  deleteAppSetting(key: string) {
    return this.prisma.appSetting.delete({ where: { key } });
  }

  // ---- site_settings ----

  async publicSiteSettings() {
    const rows = await this.listSiteSettings();
    return rows.map(row => ({ ...row, value: publicSetting(row.key, row.value) }));
  }

  async discoveryArticle(id: string) {
    const row = await this.prisma.siteSetting.findUnique({ where: { key: DISCOVERY_KEY } });
    const parsed = discoveryList.safeParse(row?.value);
    const entry = parsed.success && parsed.data.find(item => item.articleId === id);
    if (!entry || !entry.body) throw new NotFoundException('内容不存在或已下架');
    return entry;
  }

  listSiteSettings(scope?: string) {
    return this.prisma.siteSetting.findMany({
      where: scope ? { scope: scope as SiteSettingScope } : {},
      orderBy: { key: 'asc' },
    });
  }

  /**
   * 按 keys 批量获取. keys 是逗号分隔字符串 (公开 GET 的 ?keys=brand.hero.headline,brand.auth.shell_headline).
   * 返回 Record<key, value>, 没找到的 key 不在结果中.
   */
  async getSiteSettingsByKeys(keys: string[]) {
    if (keys.length === 0) return {};
    const rows = await this.prisma.siteSetting.findMany({
      where: { key: { in: keys } },
    });
    const out: Record<string, unknown> = {};
    for (const row of rows) {
      out[row.key] = publicSetting(row.key, row.value);
    }
    return out;
  }

  createSiteSetting(data: {
    key: string;
    value: unknown;
    scope?: SiteSettingScope;
    description?: string;
  }) {
    return this.prisma.siteSetting.create({
      data: {
        key: data.key,
        value: validatedSiteValue(data.key, data.value),
        ...(data.scope !== undefined ? { scope: data.scope } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  updateSiteSetting(
    key: string,
    data: { value?: unknown; scope?: SiteSettingScope; description?: string },
  ) {
    return this.prisma.siteSetting.update({
      where: { key },
      data: {
        ...(data.value !== undefined
          ? { value: validatedSiteValue(key, data.value) }
          : {}),
        ...(data.scope !== undefined ? { scope: data.scope } : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  deleteSiteSetting(key: string) {
    return this.prisma.siteSetting.delete({ where: { key } });
  }

  // ---- page_settings ----

  listPageSettings(page?: string) {
    return this.prisma.pageSetting.findMany({
      where: page ? { page } : {},
      orderBy: [{ page: 'asc' }, { key: 'asc' }],
    });
  }

  /**
   * 按 page 列表批量获取 (公开 GET 的 ?page=home&page=courses).
   * 返回 Record<page, Record<key, value>>.
   */
  async getPageSettingsByPages(pages: string[]) {
    if (pages.length === 0) return {};
    const rows = await this.prisma.pageSetting.findMany({
      where: { page: { in: pages } },
    });
    const out: Record<string, Record<string, unknown>> = {};
    for (const row of rows) {
      if (!out[row.page]) out[row.page] = {};
      out[row.page][row.key] = row.value;
    }
    return out;
  }

  createPageSetting(data: {
    page: string;
    key: string;
    value: unknown;
    description?: string;
  }) {
    validateJsonValue(data.value);
    assertJsonSize(data.value);
    return this.prisma.pageSetting.create({
      data: {
        page: data.page,
        key: data.key,
        value: toPrismaJsonInput(data.value, 'valueJson'),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  updatePageSetting(
    page: string,
    key: string,
    data: { value?: unknown; description?: string },
  ) {
    if (data.value !== undefined) {
      validateJsonValue(data.value);
      assertJsonSize(data.value);
    }
    return this.prisma.pageSetting.update({
      where: { page_key: { page, key } },
      data: {
        ...(data.value !== undefined
          ? { value: toPrismaJsonInput(data.value, 'valueJson') }
          : {}),
        ...(data.description !== undefined ? { description: data.description } : {}),
      },
    });
  }

  deletePageSetting(page: string, key: string) {
    return this.prisma.pageSetting.delete({ where: { page_key: { page, key } } });
  }
}
