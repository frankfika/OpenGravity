import {
  IsString,
  Matches,
  IsByteLength,
  IsDefined,
  IsOptional,
  IsEnum,
  IsInt,
  IsDateString,
  Min,
  Max,
  MaxLength,
  IsArray,
  ArrayMaxSize,
  IsBoolean,
  IsIn,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import {
  HackathonStatus,
  HackathonChannel,
  RegistrationMode,
  SubmissionStatus,
} from '@prisma/client';
import { SafeUrl } from '../../common/validators/safe-url.decorator';

export class HackathonFormFieldDto {
  @IsString()
  @MaxLength(100)
  id: string;

  @IsString()
  @MaxLength(200)
  label: string;

  @IsIn(['text', 'textarea', 'select', 'multiselect', 'number', 'url', 'file'])
  type: 'text' | 'textarea' | 'select' | 'multiselect' | 'number' | 'url' | 'file';

  @IsBoolean()
  required: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  placeholder?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  options?: string[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  maxLength?: number;
}

export class SubmissionFieldConfigDto {
  @IsBoolean()
  enabled: boolean;

  @IsBoolean()
  required: boolean;
}

export class SubmissionFieldsConfigDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubmissionFieldConfigDto)
  demoUrl: SubmissionFieldConfigDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubmissionFieldConfigDto)
  repoUrl: SubmissionFieldConfigDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubmissionFieldConfigDto)
  videoUrl: SubmissionFieldConfigDto;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubmissionFieldConfigDto)
  attachments: SubmissionFieldConfigDto;

}

export class HackathonSubmissionConfigDto {
  @IsBoolean()
  enabled: boolean;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubmissionFieldsConfigDto)
  fields: SubmissionFieldsConfigDto;
}

export class CreateHackathonDto {
  @ApiProperty({ description: '黑客松标题' })
  @IsString()
  title: string;

  @ApiPropertyOptional({ description: '一句话亮点标语 (不超过 200 字)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  tagline?: string | null;

  @ApiProperty({ description: '黑客松描述' })
  @IsString()
  @IsByteLength(0, 65535)
  description: string;

  @ApiPropertyOptional({ description: '活动海报 URL (http/https 或 /images/...)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000, allowRelative: true })
  bannerUrl?: string;

  @ApiPropertyOptional({ description: '竖版活动海报 URL (http/https 或 /images/...)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000, allowRelative: true })
  portraitBannerUrl?: string | null;

  @ApiPropertyOptional({ enum: HackathonStatus, description: '状态' })
  @IsOptional()
  @IsEnum(HackathonStatus)
  status?: HackathonStatus;

  @ApiPropertyOptional({ description: '发布态：false = 已下架（公开列表/详情/分享页/邀请链接不可见，后台仍可管理）' })
  @IsOptional()
  @IsBoolean()
  published?: boolean;

  @ApiPropertyOptional({ enum: HackathonChannel, description: '渠道: open=自由报名, partner=合作' })
  @IsOptional()
  @IsEnum(HackathonChannel)
  channel?: HackathonChannel;

  @ApiProperty({ description: '开始时间 ISO 字符串' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ description: '结束时间 ISO 字符串' })
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({ description: '作品提交截止时间 ISO 字符串' })
  @IsOptional()
  @IsDateString()
  submissionDeadline?: string;

  @ApiPropertyOptional({ description: '报名开始时间 ISO 字符串，留空表示立即开放' })
  @IsOptional()
  @IsDateString()
  registerStartAt?: string | null;

  @ApiPropertyOptional({ description: '报名截止时间 ISO 字符串' })
  @IsOptional()
  @IsDateString()
  registerDeadline?: string;

  @ApiPropertyOptional({ description: '地点' })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiPropertyOptional({ description: '比赛规则' })
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  rules?: string;

  @ApiPropertyOptional({ description: '作品提交要求，建议逐行填写清单' })
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  submissionRequirements?: string;

  @ApiPropertyOptional({ type: HackathonSubmissionConfigDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HackathonSubmissionConfigDto)
  submissionConfig?: HackathonSubmissionConfigDto;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  featuredOrder?: number;

  @IsOptional()
  @IsIn(['online', 'offline', 'hybrid'])
  eventFormat?: 'online' | 'offline' | 'hybrid' | null;


  @ApiPropertyOptional({ description: '奖项设置' })
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  prizes?: string;

  @ApiPropertyOptional({ description: '外链 CTA URL (报名 / 了解更多 / 官网 等任意一个)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  registrationUrl?: string;

  @ApiPropertyOptional({ description: '外链 CTA 文案, 留空默认 "前往报名"' })
  @IsOptional()
  @IsString()
  registrationLabel?: string;

  @ApiPropertyOptional({ enum: RegistrationMode, default: RegistrationMode.internal })
  @IsOptional()
  @IsEnum(RegistrationMode)
  registrationMode?: RegistrationMode;

  @ApiPropertyOptional({ type: [HackathonFormFieldDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => HackathonFormFieldDto)
  registrationFields?: HackathonFormFieldDto[];

  @ApiPropertyOptional({ description: '是否开启人员邀请功能' })
  @IsOptional()
  @IsBoolean()
  allowInvitations?: boolean;

  @ApiPropertyOptional({ description: '是否开启邀请奖励' })
  @IsOptional()
  @IsBoolean()
  inviteRewardEnabled?: boolean;

  @ApiPropertyOptional({ description: '每成功邀请 1 人奖励积分' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  inviteRewardPoints?: number;

  @ApiPropertyOptional({ description: '邀请奖励说明文案' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  inviteRewardText?: string | null;

  @ApiPropertyOptional({ description: '单人最多可获奖励的邀请人数上限（0 或 null 表示不限）' })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  inviteRewardMaxCount?: number | null;
}

export class UpdateHackathonDto extends PartialType(CreateHackathonDto) {}

export class RegisterHackathonDto {
  @ApiProperty({ description: '动态报名表答案，以字段 id 为键' })
  @IsObject()
  answers: Record<string, unknown>;

  @ApiPropertyOptional({ description: '邀请令牌（来自好友邀请链接）' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  inviteToken?: string;
}

export class CreateHackathonInvitationDto {
  @ApiPropertyOptional({ description: '邀请附言' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  message?: string;
}

export class ListRegistrationsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  /**
   * 报名状态筛选 —— 后台原先只能「看全部」，没法只看有效报名或已签到。
   * active = registered + checked_in（与前台「N 人已报名」口径一致）。
   */
  @IsOptional()
  @IsIn(['registered', 'checked_in', 'cancelled', 'active'])
  status?: 'registered' | 'checked_in' | 'cancelled' | 'active';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ListSubmissionsDto extends OmitType(ListRegistrationsDto, ['status'] as const) {
  @IsOptional()
  @IsEnum(SubmissionStatus)
  status?: SubmissionStatus;
}

/** 管理员对单条报名执行的操作：签到 / 代取消（都写审计） */
export class UpdateRegistrationDto {
  @IsIn(['check_in', 'cancel'])
  action: 'check_in' | 'cancel';
}

export class UploadedFileMetaDto {
  @IsString()
  @MaxLength(1024)
  key: string;

  @IsString()
  @MaxLength(255)
  name: string;

  @IsInt()
  @Min(1)
  @Max(100 * 1024 * 1024)
  size: number;

  @IsString()
  @MaxLength(255)
  mimeType: string;

  /** 服务端在 verify 后盖章; 客户端原样回传(编辑草稿场景), 仍以服务端核验为准 */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  uploadedBy?: string;
}

export class CreateSubmissionDto {
  @ApiProperty({ description: '作品标题' })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiProperty({ description: '作品描述' })
  @IsString()
  @MaxLength(20000)
  description: string;

  @ApiPropertyOptional({ description: 'Demo 链接' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  demoUrl?: string | null;

  @ApiPropertyOptional({ description: '代码仓库链接' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  repoUrl?: string | null;

  @ApiPropertyOptional({ description: '视频链接' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  videoUrl?: string | null;

  @ApiPropertyOptional({ description: '网盘材料下载链接' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  materialsUrl?: string | null;

  @ApiPropertyOptional({ description: '网盘提取码' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  materialsAccessCode?: string | null;

  @ApiPropertyOptional({
    enum: [SubmissionStatus.draft, SubmissionStatus.submitted],
    description: '作品状态',
  })
  @IsOptional()
  @IsIn([SubmissionStatus.draft, SubmissionStatus.submitted])
  status?: SubmissionStatus;

  @ApiPropertyOptional({ type: [UploadedFileMetaDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => UploadedFileMetaDto)
  attachments?: UploadedFileMetaDto[];
}

export class UpdateSubmissionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  demoUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  repoUrl?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  videoUrl?: string | null;

  @ApiPropertyOptional({ description: '网盘材料下载链接' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  materialsUrl?: string | null;

  @ApiPropertyOptional({ description: '网盘提取码' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  materialsAccessCode?: string | null;

  @ApiPropertyOptional({ enum: [SubmissionStatus.draft, SubmissionStatus.submitted] })
  @IsOptional()
  @IsIn([SubmissionStatus.draft, SubmissionStatus.submitted])
  status?: SubmissionStatus;

  @ApiPropertyOptional({ type: [UploadedFileMetaDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => UploadedFileMetaDto)
  attachments?: UploadedFileMetaDto[];
}

export class CreateAnnouncementDto {
  @ApiProperty({ description: '公告标题' })
  @Matches(/\S/)
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiProperty({ description: '公告内容' })
  @Matches(/\S/)
  @IsString()
  @IsByteLength(0, 65535)
  content: string;

  @ApiPropertyOptional({ description: '是否置顶', default: false })
  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

export class JudgeSubmissionDto {
  @ApiProperty({ description: '评分 0-100' })
  @IsInt()
  @Min(0)
  @Max(100)
  score: number;

  @ApiPropertyOptional({ description: '评语' })
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  feedback?: string;

  @ApiPropertyOptional({ enum: SubmissionStatus, description: '评审后状态' })
  @IsOptional()
  @IsEnum(SubmissionStatus)
  status?: SubmissionStatus;
}

// ==================== P0 修复(2026-07-24): Judges / Sponsors 内联 DTO 抽 class ====================

export class CreateJudgeDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: '评委登录账号 userId —— 填了才能以该账号身份评审作品' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: '头像 URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  bio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional({ enum: ['judge', 'advisor', 'host'] })
  @IsOptional()
  @IsString()
  role?: 'judge' | 'advisor' | 'host';
}

export class UpdateJudgeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: '评委登录账号 userId —— 填了才能以该账号身份评审作品' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  title?: string;

  @ApiPropertyOptional({ description: '头像 URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  avatarUrl?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsByteLength(0, 65535)
  bio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;

  @ApiPropertyOptional({ enum: ['judge', 'advisor', 'host'] })
  @IsOptional()
  @IsString()
  role?: 'judge' | 'advisor' | 'host';
}

export class CreateSponsorDto {
  @ApiProperty()
  @IsString()
  name: string;

  @ApiPropertyOptional({ description: 'Logo URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  logoUrl?: string;

  @ApiPropertyOptional({ description: '官网 URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  websiteUrl?: string;

  @ApiPropertyOptional({ enum: ['platinum', 'gold', 'silver', 'bronze'] })
  @IsOptional()
  @IsString()
  tier?: 'platinum' | 'gold' | 'silver' | 'bronze';

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}

export class UpdateSponsorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({ description: 'Logo URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  logoUrl?: string;

  @ApiPropertyOptional({ description: '官网 URL (http/https)' })
  @IsOptional()
  @SafeUrl({ optional: true, maxLength: 1000 })
  websiteUrl?: string;

  @ApiPropertyOptional({ enum: ['platinum', 'gold', 'silver', 'bronze'] })
  @IsOptional()
  @IsString()
  tier?: 'platinum' | 'gold' | 'silver' | 'bronze';

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  orderIndex?: number;
}
