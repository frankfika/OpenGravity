/**
 * cms-admin.dto.ts — Admin CRUD 的 class-validator DTO (P0-1 2026-07-24)
 *
 * 22 个 createX/updateX endpoint 之前全用 `@Body() body: Record<string, unknown>`,
 * admin 凭证泄露 / 误操作可写恶意 payload (auth_provider.config / topNav.path /
 * industry.bullets 等). 这里用 class-validator + 自定义校验, 12 个 resource 各
 * 1 CreateDto + 1 UpdateDto (UpdateDto 全字段 optional).
 *
 * 约束:
 *   - 跟 uploads.dto.ts 风格一致: @IsString / @IsOptional / @MaxLength / @IsEnum
 *     / @IsArray / @IsInt + @ApiProperty / @ApiPropertyOptional
 *   - valueJson / config 跑 `validateJsonValue` + `assertJsonSize` 防 DoS
 *   - topNav.path / footer.link.path 跑 `safeNavPath` 防 XSS / open-redirect
 *     (前后端白名单一致, 拒 javascript: / data: / vbscript: / 协议相对 //)
 *   - service 层签名不变, controller 在 body 解析后用 plain object 传入
 *
 * P1-2 契约修复 (2026-11-27) —— **DTO 字段必须与表列一一对应**:
 *   以前 DTO 与 prisma schema 有两类真实故障:
 *     (A) DTO 没声明 web 端在发的字段 → whitelist 剥掉 → 永远存不进去
 *         (industries.description / industries.methodology / testimonials.title
 *          / popular_searches.clickCount / 各 resource 的 isActive+orderIndex)
 *     (B) DTO 声明了表里没有的列 → 整个 DTO 塞进 prisma.create → Unknown argument → 500
 *         (Industry.desc / Industry.bullets / Testimonial.role / Testimonial.company
 *          / CourseCategory.order / PopularSearch.order / HotKeyword.order
 *          / TopNavItem.key / TopNavItem.order / FooterColumn.key / FooterColumn.order
 *          / I18nMessage.description)
 *   现在每个 DTO 的字段 == 表列名 (Create / Update 两套都改), 且 service 层做
 *   "DTO → Prisma data" 的显式映射 —— 非法/多余字段一律丢弃 + warn, 不会再 500。
 */
import {
  IsDefined,
  IsString,
  IsOptional,
  IsNotEmpty,
  IsInt,
  IsBoolean,
  IsArray,
  IsEnum,
  MaxLength,
  Min,
  ArrayMaxSize,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BadRequestException } from '@nestjs/common';
import {
  AppSettingScope,
  SiteSettingScope,
  DateFormatTemplateScope,
  I18nCategory,
  QuickPromptScope,
  HotKeywordScope as PrismaHotKeywordScope,
} from '@prisma/client';
import { DISCOVERY_MAX_BYTES } from '@secondplanet/shared-types';
import { assertJsonSize, validateJsonValue } from './cms-config.validator';

// ========== 共享 helper ==========

/** 后端等价 safeNavPath: 与 apps/web/src/lib/cms.ts:1070-1085 白名单一致 */
export function assertSafeNavPath(value: unknown, fieldName = 'path'): void {
  if (typeof value !== 'string' || value.length === 0) {
    throw new BadRequestException(`${fieldName} must be a non-empty string`);
  }
  const p = value.trim();
  if (p.startsWith('//')) {
    throw new BadRequestException(`${fieldName} must not be a protocol-relative URL`);
  }
  if (p.startsWith('/')) return;
  if (/^https?:\/\//i.test(p)) return;
  if (p.startsWith('#')) return;
  if (/^(mailto|tel):/i.test(p)) return;
  throw new BadRequestException(
    `${fieldName} must start with "/", "http(s)://", "#", "mailto:", or "tel:"`,
  );
}

/** 给 DTO 字段的 @Transform, 把 incoming value 走一遍 validateJsonValue + assertJsonSize */
function TransformJsonField(limit?:number) {
  return Transform(({ value }) => {
    if (value === undefined) return value;
    validateJsonValue(value);
    assertJsonSize(value,limit);
    return value;
  });
}

// ========== app_settings / site_settings ==========

export class CreateAppSettingDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  key: string;

  @ApiProperty({ description: 'JSON value (任意合法 JSON, ≤64KB, depth≤10)' })
  @IsDefined()
  @TransformJsonField()
  valueJson: unknown;

  @ApiPropertyOptional({ enum: AppSettingScope })
  @IsOptional()
  @IsEnum(AppSettingScope)
  scope?: AppSettingScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateAppSettingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TransformJsonField()
  valueJson?: unknown;

  @ApiPropertyOptional({ enum: AppSettingScope })
  @IsOptional()
  @IsEnum(AppSettingScope)
  scope?: AppSettingScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class CreateSiteSettingDto {
  @ApiProperty()
  @IsString()
  @MaxLength(100)
  key: string;

  @ApiProperty({ description: 'JSON value (任意合法 JSON, 发现内容 ≤768KB，其他 ≤64KB, depth≤10)' })
  @IsDefined()
  @TransformJsonField(DISCOVERY_MAX_BYTES)
  valueJson: unknown;

  @ApiPropertyOptional({ enum: SiteSettingScope })
  @IsOptional()
  @IsEnum(SiteSettingScope)
  scope?: SiteSettingScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdateSiteSettingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TransformJsonField(DISCOVERY_MAX_BYTES)
  valueJson?: unknown;

  @ApiPropertyOptional({ enum: SiteSettingScope })
  @IsOptional()
  @IsEnum(SiteSettingScope)
  scope?: SiteSettingScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

// ========== page_settings ==========

export class CreatePageSettingDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  page: string;

  @ApiProperty()
  @IsString()
  @MaxLength(100)
  key: string;

  @ApiProperty({ description: 'JSON value (任意合法 JSON, ≤64KB, depth≤10)' })
  @IsDefined()
  @TransformJsonField()
  valueJson: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class UpdatePageSettingDto {
  @ApiPropertyOptional()
  @IsOptional()
  @TransformJsonField()
  valueJson?: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

// ========== enum_translations ==========

export class CreateEnumTranslationDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  enumType: string;

  @ApiProperty()
  @IsString()
  @MaxLength(50)
  enumValue: string;

  @ApiProperty()
  @IsString()
  @MaxLength(10)
  locale: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  colorClass?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

export class UpdateEnumTranslationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20)
  colorClass?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  sortOrder?: number;
}

// ========== date_format_templates ==========

export class CreateDateFormatTemplateDto {
  @ApiProperty({ enum: DateFormatTemplateScope })
  @IsEnum(DateFormatTemplateScope)
  scope: DateFormatTemplateScope;

  @ApiProperty()
  @IsString()
  @MaxLength(10)
  locale: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  template: string;
}

export class UpdateDateFormatTemplateDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  template: string;
}

// ========== industries ==========
// 表列 (prisma industries): key / label / description / icon / methodology / isActive / orderIndex
//
// P1-2 契约修复 (2026-11-27):
//   - desc → description  (真实列名是 description; desc 从来存不进去, 客户端一发送还 400)
//   - 删 bullets          (表里没有这一列, 客户端一发送就是 Prisma Unknown argument → 500)
//   - 补 methodology      (Json 列, web 端 AdminSettingsPage 一直在发)
//   - 补 isActive/orderIndex (web 端通用编辑器对每个 resource 都发这两项)
export class CreateIndustryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional({ description: 'JSON value (任意合法 JSON, ≤64KB, depth≤10)' })
  @IsOptional()
  @TransformJsonField()
  methodology?: unknown;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

export class UpdateIndustryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  key?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional({ description: 'JSON value (任意合法 JSON, ≤64KB, depth≤10)' })
  @IsOptional()
  @TransformJsonField()
  methodology?: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

// ========== enterprise_methods ==========
// 表列 (prisma enterprise_methods): num / title / desc / bullets / isActive / orderIndex
// P1-2 契约修复 (2026-11-27): desc / bullets 本来就与表列对齐 (不动),
//   只补上表里有但 DTO 漏声明的 isActive / orderIndex —— web 端通用编辑器
//   对每个 resource 都会发这两项, 漏声明会让整个请求被 whitelist 挡成 400。
export class CreateEnterpriseMethodDto {
  @ApiProperty()
  @IsString()
  @MaxLength(10)
  num: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  desc?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  bullets?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

export class UpdateEnterpriseMethodDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  num?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  desc?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  bullets?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

// ========== testimonials ==========
// 表列 (prisma testimonials): name / title / quote / avatar / isActive / orderIndex
//
// P1-2 契约修复 (2026-11-27):
//   - role → title  (真实列名是 title; web 端字段 label 就是「身份」, 语义一致)
//   - 删 company    (表里没有这一列, 客户端一发送就是 Prisma Unknown argument → 500)
//   - 补 isActive/orderIndex
export class CreateTestimonialDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ description: '学员身份 (表列 title)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  quote: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatar?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

export class UpdateTestimonialDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ description: '学员身份 (表列 title)' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  quote?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatar?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

// ========== quick_prompts ==========

export class CreateQuickPromptDto {
  @ApiPropertyOptional({ default: '💡' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  emoji?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  promptText: string;

  @ApiPropertyOptional({ enum: QuickPromptScope })
  @IsOptional()
  @IsEnum(QuickPromptScope)
  scope?: QuickPromptScope;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

export class UpdateQuickPromptDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(16)
  emoji?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  promptText?: string;

  @ApiPropertyOptional({ enum: QuickPromptScope })
  @IsOptional()
  @IsEnum(QuickPromptScope)
  scope?: QuickPromptScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

// ========== course_categories ==========
// 表列 (prisma course_categories): key / label / isActive / orderIndex
// P1-2 契约修复: order → orderIndex (真实列名是 order_index)
export class CreateCourseCategoryDto {
  @ApiProperty()
  @IsString()
  @MaxLength(50)
  key: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCourseCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  key?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== popular_searches ==========
// 表列 (prisma popular_searches): keyword / clickCount / isActive / orderIndex
// P1-2 契约修复: order → orderIndex, 补 clickCount (web 端一直在发, 之前存不进去)
export class CreatePopularSearchDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  keyword: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  clickCount?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdatePopularSearchDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  keyword?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  clickCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== hot_keywords ==========

// P1-2 (2026-07-24): scope 改成 prisma enum 同步 (courses / home / search / all).
// 之前 DTO 是 ['homepage', 'search', 'course', 'all'] — 跟 prisma default 'courses' 不一致,
// 与 Prisma enum 保持一致，避免后台写入前端无法识别的 scope。
// P1-2 契约修复 (2026-11-27): order → orderIndex (真实列名是 order_index), 补 isActive。
const HOT_KEYWORD_SCOPES = ['courses', 'home', 'search', 'all'] as const;
export type HotKeywordScope = (typeof HOT_KEYWORD_SCOPES)[number];

export class CreateHotKeywordDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  keyword: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional({ enum: HOT_KEYWORD_SCOPES })
  @IsOptional()
  @IsEnum(PrismaHotKeywordScope)
  scope?: HotKeywordScope;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateHotKeywordDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  keyword?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional({ enum: HOT_KEYWORD_SCOPES })
  @IsOptional()
  @IsEnum(PrismaHotKeywordScope)
  scope?: HotKeywordScope;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== auth_providers ==========

export class CreateAuthProviderDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  id: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  icon?: string;

  @ApiPropertyOptional({ description: 'JSON config (≤64KB, depth≤10). 不要存 OAuth client_secret。' })
  @IsOptional()
  @TransformJsonField()
  config: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAuthProviderDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  icon?: string;

  @ApiPropertyOptional({ description: 'JSON config (≤64KB, depth≤10). 不要存 OAuth client_secret。' })
  @IsOptional()
  @TransformJsonField()
  config?: unknown;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orderIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== top_nav ==========
// 表列 (prisma top_nav_items): label / path / icon / isActive / orderIndex
// P1-2 契约修复: 删 key (表里没有这一列), order → orderIndex
export class CreateTopNavItemDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiProperty({
    description:
      '白名单: 内部路由("/xxx") / 外部("https://...") / 锚点("#xxx") / mailto: / tel:. 拒 javascript: / data: / vbscript: / 协议相对("//evil.com")',
  })
  @IsString()
  @MaxLength(500)
  path: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateTopNavItemDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label?: string;

  @ApiPropertyOptional({
    description:
      '白名单: 内部路由("/xxx") / 外部("https://...") / 锚点("#xxx") / mailto: / tel:. 拒 javascript: / data: / vbscript: / 协议相对("//evil.com")',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  path?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(50)
  icon?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== footer_columns ==========

export class FooterLinkDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label: string;

  @ApiProperty({
    description:
      '白名单: 内部路由("/xxx") / 外部("https://...") / 锚点("#xxx") / mailto: / tel:. 拒 javascript: / data: / vbscript: / 协议相对("//evil.com")',
  })
  @IsString()
  @MaxLength(500)
  path: string;
}

export class CreateFooterColumnDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional({ type: [FooterLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => FooterLinkDto)
  @ArrayMinSize(0)
  links?: FooterLinkDto[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateFooterColumnDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional({ type: [FooterLinkDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => FooterLinkDto)
  @ArrayMinSize(0)
  links?: FooterLinkDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ========== i18n_messages ==========
// 表列 (prisma i18n_messages): key / locale / value / category (I18nCategory enum)
//
// P1-2 契约修复 (2026-11-27):
//   - 删 description (表里没有这一列, 客户端一发送就是 Prisma Unknown argument → 500)
//   - category 从自由 string 收紧成 prisma enum (原 DTO 接受任意字符串, 越界值写库直接 500)
//   - 空串 '' 视为"不设置" → 走 DB 默认 category='common'
export class CreateI18nMessageDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  key: string;

  @ApiProperty()
  @IsString()
  @MaxLength(10)
  locale: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  value: string;

  @ApiPropertyOptional({ enum: I18nCategory })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsEnum(I18nCategory)
  category?: I18nCategory;
}

export class UpdateI18nMessageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  value?: string;

  @ApiPropertyOptional({ enum: I18nCategory })
  @IsOptional()
  @Transform(({ value }) => (value === '' ? undefined : value))
  @IsEnum(I18nCategory)
  category?: I18nCategory;
}
