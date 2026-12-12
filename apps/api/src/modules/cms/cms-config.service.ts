/**
 * CmsConfigService — app_settings + site_settings + page_settings 的纯 Prisma 封装
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppSettingScope, SiteSettingScope } from '@prisma/client';
import { validateJsonValue, assertJsonSize, toPrismaJsonInput } from './cms-config.validator';

import { DISCOVERY_KEY, discoveryList } from '@secondplanet/shared-types';

function validatedSiteValue(key: string, value: unknown) {
  validateJsonValue(value);
  assertJsonSize(value);
  if (key === DISCOVERY_KEY) {
    const result = discoveryList.safeParse(value);
    if (!result.success) {
      const error = result.error.issues[0];
      throw new BadRequestException(`发现内容 ${error.path.join('.')}: ${error.message}`);
    }
    return result.data;
  }
  return toPrismaJsonInput(value, 'valueJson');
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
      out[row.key] = row.value;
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
