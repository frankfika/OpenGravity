import { registrationContactKind, registrationContactError, normalizeRegistrationContact } from '@secondplanet/shared-types';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Logger,
  Optional,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { Prisma, RegistrationMode, ReviewStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationService } from '../notification/notification.service';
import { UploadsService } from '../uploads/uploads.service';
import { PointsService } from '../points/points.service';
import { UPLOAD_SCOPES } from '../uploads/uploads.config';
import {
  CreateHackathonDto,
  UpdateHackathonDto,
  CreateSubmissionDto,
  UpdateSubmissionDto,
  CreateAnnouncementDto,
  JudgeSubmissionDto,
  HackathonFormFieldDto,
  UploadedFileMetaDto,
  ListRegistrationsDto,
  ListSubmissionsDto,
  CreateHackathonInvitationDto,
} from './hackathons.dto';
import { HackathonStatus, SubmissionStatus, UserRole } from '@prisma/client';
import { CertificatesService } from '../certificates/certificates.service';

/**
 * 邀请归因结果（报名接口据此给用户明确提示，不再静默丢归因）。
 * - attributed: 本次成功关联到邀请人
 * - already_attributed: 之前已关联过，本次不重复关联
 * - no_match: 没找到可关联的邀请记录
 * - disabled: 该活动没开邀请
 * - invalid_token: 带了码但码无效（已有报名记录时不阻断整单）
 */
type AttributionOutcome = 'attributed' | 'already_attributed' | 'no_match' | 'disabled' | 'invalid_token';

/** 报名状态中文名 —— 导出与后台列表共用，避免把枚举原值直接给人看 */
const REGISTRATION_STATUS_LABELS: Record<string, string> = {
  registered: '有效报名',
  checked_in: '已签到',
  cancelled: '已取消',
};

const SUBMISSION_LABELS: Record<SubmissionStatus, string> = {
  draft: '草稿', submitted: '已提交', under_review: '评审中',
  shortlisted: '入围', winner: '获奖', rejected: '未通过',
};

function csvDocument(header: string[], rows: unknown[][]): string {
  const escape = (cell: unknown) => {
    const value = String(cell ?? '');
    const safe = /^(?:[\t\r\n]|\s*[=+@-])/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [header, ...rows].map(row => row.map(escape).join(',')).join('\r\n');
}

const submissionOrder: Prisma.SubmissionOrderByWithRelationInput[] = [
  { status: 'asc' }, { createdAt: 'desc' }, { id: 'asc' },
];

/**
 * 报名表兜底配置：主办方没设置报名问题时使用。
 * 报名只收集联系方式, 作品内容走参赛区的提交表单(两者分开)。
 */
const DEFAULT_REGISTRATION_FIELDS = [
  { id: 'name', label: '姓名', type: 'text', required: true, maxLength: 40, placeholder: '怎么称呼你' },
  { id: 'contact', label: '联系方式', type: 'text', required: true, maxLength: 60, placeholder: '手机号或微信，方便组织方联系你' },
  { id: 'note', label: '想参加的原因（可选）', type: 'textarea', required: false, maxLength: 200 },
];

/** 报名答案转 CSV 单元格文本：数组用、分隔, 文件题取文件名, 对象取 name */
function formatAnswerCell(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (item && typeof item === 'object' && 'name' in item) return String((item as { name: unknown }).name);
        if (item && typeof item === 'object' && 'key' in item) return String((item as { name?: unknown; key: unknown }).name ?? (item as { key: unknown }).key);
        return String(item);
      })
      .filter(Boolean)
      .join('、');
  }
  if (typeof value === 'object') {
    const obj = value as { name?: unknown; key?: unknown };
    if (obj.name) return String(obj.name);
    if (obj.key) return String(obj.key);
    return '';
  }
  return String(value);
}

@Injectable()
export class HackathonsService {
  private readonly logger = new Logger(HackathonsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly notifications: NotificationService,
    private readonly uploads: UploadsService,
    private readonly certificatesService: CertificatesService,
    @Optional() private readonly points?: PointsService,
  ) {}

  private baseSelect = {
    id: true,
    title: true,
    tagline: true,
    description: true,
    bannerUrl: true,
    portraitBannerUrl: true,
    status: true,
    published: true,
    channel: true,
    startDate: true,
    endDate: true,
    registerStartAt: true,
    registerDeadline: true,
    submissionDeadline: true,
    location: true,
    rules: true,
    submissionRequirements: true,
    submissionConfig: true,
    isFeatured: true,
    featuredOrder: true,
    eventFormat: true,
    prizes: true,
    registrationUrl: true,
    registrationLabel: true,
    registrationMode: true,
    registrationFields: true,
    allowInvitations: true,
    inviteRewardEnabled: true,
    inviteRewardPoints: true,
    inviteRewardText: true,
    inviteRewardMaxCount: true,
    organizerId: true,
    createdAt: true,
    updatedAt: true,
  };

  private organizerSelect = {
    id: true,
    name: true,
    avatarUrl: true,
  };

  private userSelect = {
    id: true,
    name: true,
    avatarUrl: true,
  };

  private validateSchedule(input: {
    startDate: string | Date;
    endDate: string | Date;
    registerStartAt?: string | Date | null;
    registerDeadline?: string | Date | null;
    submissionDeadline?: string | Date | null;
  }) {
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);
    if (start >= end) {
      throw new BadRequestException('结束时间必须晚于开始时间');
    }
    if (input.registerStartAt && new Date(input.registerStartAt) >= new Date(input.registerDeadline || input.endDate)) {
      throw new BadRequestException('报名开始时间必须早于报名截止时间');
    }
    if (input.registerDeadline) {
      const deadline = new Date(input.registerDeadline);
      if (deadline > end) {
        throw new BadRequestException('报名截止时间不能晚于活动结束时间');
      }
    }
    if (input.submissionDeadline) {
      const deadline = new Date(input.submissionDeadline);
      if (deadline < start || deadline > end) {
        throw new BadRequestException('作品提交截止时间必须位于活动开始与结束时间之间');
      }
    }
  }

  /**
   * Keep public status consistent with the event dates even when an organizer
   * has not manually advanced an event. Legacy judging states map to finished.
   */
  private effectiveStatus(hackathon: {
    status: HackathonStatus;
    startDate: Date;
    endDate: Date;
  }, now = new Date()): HackathonStatus {
    if (
      hackathon.status === HackathonStatus.cancelled ||
      hackathon.status === HackathonStatus.finished
    ) {
      return hackathon.status;
    }
    if (hackathon.status === HackathonStatus.judging) {
      return HackathonStatus.finished;
    }

    if (now < hackathon.startDate) return HackathonStatus.upcoming;
    if (now <= hackathon.endDate) return HackathonStatus.active;
    return HackathonStatus.finished;
  }

  async findAll(params: {
    status?: HackathonStatus;
    adminPage?: number;
    search?: string;
    userId?: string;
    /** 仅管理员可传 true：连同已下架 / 已取消的活动一起返回（后台列表用） */
    includeUnpublished?: boolean;
  }) {
    const where: any = {};
    if (params.search) {
      where.OR = [
        { title: { contains: params.search } },
        { description: { contains: params.search } },
        { location: { contains: params.search } },
      ];
    }
    // 公开口径：只出「已发布 + 未取消」的活动。测试活动靠 published 下架，
    // 已取消活动不再对外（原先 API 照常返回，只靠前端过滤）。
    if (!params.includeUnpublished) {
      where.published = true;
      where.status = { not: HackathonStatus.cancelled };
    }

    const hackathons = await this.prisma.hackathon.findMany({
      where,
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
        _count: {
          select: {
            registrations: { where: { status: { in: ['registered', 'checked_in'] }, deletedAt: null } },
          },
        },
        registrations: params.userId
          ? {
              where: { userId: params.userId },
              take: 1,
            }
          : undefined,
      },
      orderBy: [{ startDate: 'desc' }, { id: 'asc' }],
      skip: params.includeUnpublished && params.adminPage ? (params.adminPage - 1) * 20 : undefined,
      take: params.includeUnpublished && params.adminPage ? 21 : 100,
    });

    const now = new Date();
    return hackathons
      .map((h) => ({
        ...h,
        status: this.effectiveStatus(h, now),
        myRegistration: h.registrations?.[0] ?? null,
        registrations: undefined,
      }))
      .filter((h) => !params.status || h.status === params.status);
  }

  async findOne(id: string, userId?: string, includeUnpublished = false) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
        judges: true,
        _count: {
          select: {
            registrations: { where: { status: { in: ['registered', 'checked_in'] }, deletedAt: null } },
            submissions: { where: { deletedAt: null } },
          },
        },
      },
    });

    // 已下架活动对外一律 404（后台传 includeUnpublished 才可见）
    if (!hackathon || (!includeUnpublished && hackathon.published === false)) {
      throw new NotFoundException('Hackathon not found');
    }

    let myRegistration = null;
    if (userId) {
      myRegistration = await this.prisma.hackathonRegistration.findUnique({
        where: { hackathonId_userId: { hackathonId: id, userId } },
      });
    }

    return {
      ...hackathon,
      status: this.effectiveStatus(hackathon),
      myRegistration,
    };
  }

  async create(dto: CreateHackathonDto, organizerId: string) {
    this.validateFormFields(dto.registrationFields);
    this.validateSchedule(dto);
    const hackathon = await this.prisma.hackathon.create({
      data: {
        ...dto,
        tagline: dto.tagline?.trim() || null,
        portraitBannerUrl: dto.portraitBannerUrl?.trim() || null,
        registrationFields: this.resolveRegistrationFields(dto.registrationFields),
        submissionConfig: dto.submissionConfig === null ? Prisma.DbNull : dto.submissionConfig as unknown as Prisma.InputJsonValue | undefined,
        organizerId,
        status: dto.status ?? HackathonStatus.upcoming,
      },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
      },
    });

    await this.auditLog.log({
      userId: organizerId,
      action: 'HACKATHON_CREATE',
      entity: 'hackathon',
      entityId: hackathon.id,
      details: { title: hackathon.title },
    });

    return hackathon;
  }

  async update(id: string, dto: UpdateHackathonDto) {
    this.validateFormFields(dto.registrationFields);
    const { registrationFields: incomingFields, ...rest } = dto;
    const current = await this.ensureExists(id);
    this.validateSchedule({
      startDate: dto.startDate ?? current.startDate,
      endDate: dto.endDate ?? current.endDate,
      registerStartAt: dto.registerStartAt !== undefined ? dto.registerStartAt : current.registerStartAt,
      registerDeadline: dto.registerDeadline !== undefined ? dto.registerDeadline : current.registerDeadline,
      submissionDeadline: dto.submissionDeadline ?? current.submissionDeadline,
    });
    const hackathon = await this.prisma.hackathon.update({
      where: { id },
      data: {
        ...rest,
        submissionConfig: dto.submissionConfig === null ? Prisma.DbNull : dto.submissionConfig as unknown as Prisma.InputJsonValue | undefined,
        ...(dto.tagline !== undefined ? { tagline: dto.tagline?.trim() || null } : {}),
        ...(dto.portraitBannerUrl !== undefined
          ? { portraitBannerUrl: dto.portraitBannerUrl?.trim() || null }
          : {}),
        ...(incomingFields !== undefined
          ? { registrationFields: this.resolveRegistrationFields(incomingFields) }
          : {}),
      },
      select: {
        ...this.baseSelect,
        organizer: { select: this.organizerSelect },
      },
    });

    // P1-2: 活动被取消 / 重新开放报名时, 旧的审核结论必须作废。
    // 报名不设人工审核, 重置后直接为 approved。
    const statusChanged = dto.status !== undefined && dto.status !== current.status;
    if (statusChanged && (dto.status === HackathonStatus.cancelled || current.status === HackathonStatus.cancelled)) {
      await this.prisma.hackathonRegistration.updateMany({
        where: { hackathonId: id, deletedAt: null },
        data: {
          reviewStatus: ReviewStatus.approved,
          reviewNote: null,
          reviewedAt: new Date(),
          reviewedById: null,
        },
      });
    }

    // 字段级 diff：原先 details 只有 {"title": …}，事后无法还原「谁改了什么」
    // （实测演出站那 4 次 PATCH 看不出是否动过邀请开关）。只记真正变化的字段。
    const changedFields: Record<string, { from: unknown; to: unknown }> = {};
    const diffSource: Record<string, unknown> = {
      ...rest,
      ...(dto.tagline !== undefined ? { tagline: dto.tagline?.trim() || null } : {}),
      ...(dto.portraitBannerUrl !== undefined ? { portraitBannerUrl: dto.portraitBannerUrl?.trim() || null } : {}),
      ...(incomingFields !== undefined ? { registrationFields: this.resolveRegistrationFields(incomingFields) } : {}),
    };
    const currentRecord = current as unknown as Record<string, unknown>;
    for (const [key, next] of Object.entries(diffSource)) {
      if (next === undefined) continue;
      const prev = currentRecord[key];
      const normalizedPrev = prev instanceof Date ? prev.toISOString() : prev;
      const normalizedNext = next instanceof Date ? next.toISOString() : next;
      if (JSON.stringify(normalizedPrev) === JSON.stringify(normalizedNext)) continue;
      changedFields[key] = { from: normalizedPrev ?? null, to: normalizedNext ?? null };
    }

    await this.auditLog.log({
      action: 'HACKATHON_UPDATE',
      entity: 'hackathon',
      entityId: hackathon.id,
      details: {
        title: hackathon.title,
        changed: changedFields,
        changedKeys: Object.keys(changedFields),
      },
    });

    return hackathon;
  }

  async delete(id: string) {
    await this.ensureExists(id);
    // 报名记录是活动的数据保全凭证: 即使用户已取消报名(status=cancelled), 记录仍留在库里,
    // 带着当时的 answers 与 formSnapshot。外键 onDelete: Cascade 会把报名行连同这些快照
    // 一起级联清空, 所以只要存在任何报名记录(不论状态)就拒绝删除 ——
    // 宁可让活动删不掉, 也不丢报名数据。需要下架请走取消活动(status=cancelled)。
    const [registrations, submissions] = await Promise.all([
      this.prisma.hackathonRegistration.count({ where: { hackathonId: id } }),
      this.prisma.submission.count({ where: { hackathonId: id } }),
    ]);
    if (registrations + submissions > 0) {
      const blockers: string[] = [];
      if (registrations > 0) blockers.push(`${registrations} 条报名记录(含已取消)`);
      if (submissions > 0) blockers.push(`${submissions} 个作品`);
      throw new BadRequestException(
        `已有${blockers.join('、')}的黑客松不能删除; 如需下架请改为取消活动(cancelled)`,
      );
    }
    await this.prisma.hackathon.delete({ where: { id } });

    await this.auditLog.log({
      action: 'HACKATHON_DELETE',
      entity: 'hackathon',
      entityId: id,
    });

    return { message: 'Hackathon deleted' };
  }

  async register(
    userId: string, hackathonId: string, answers: Record<string, unknown> = {}, inviteToken?: string,
  ) {
    const { registration, afterCommit } = await this.commitRegistration(userId, hackathonId, answers, inviteToken);
    for (const effect of afterCommit) await effect();
    // 报名此前完全没有审计记录
    await this.auditLog.log({
      userId,
      action: 'HACKATHON_REGISTRATION_CREATE',
      entity: 'hackathon_registration',
      entityId: (registration as { id?: string }).id,
      details: {
        hackathonId,
        usedInviteToken: Boolean(inviteToken?.trim()),
        inviteNotice: (registration as { inviteNotice?: string | null }).inviteNotice ?? null,
      },
    });
    return registration;
  }

  private async commitRegistration(
    userId: string, hackathonId: string, answers: Record<string, unknown>, inviteToken?: string,
  ) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(async (db) => {
          // An insert takes a shared FK lock on the user. Lock exclusively first so
          // concurrent registrations for different events never both upgrade it.
          await db.$queryRaw`SELECT id FROM hackathons WHERE id = ${hackathonId} FOR UPDATE`;
          await db.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
          const afterCommit: Array<() => Promise<void>> = [];
          const registration = await this.registerInTransaction(
            userId, hackathonId, answers, inviteToken, db, afterCommit,
          );
          return { registration, afterCommit };
        });
      } catch (error) {
        // P2034 guarantees rollback. Never replay an ambiguous commit or any post-commit effect.
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034') throw error;
        if (attempt >= 2) throw new ConflictException('报名请求冲突，请稍后重试');
        await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
      }
    }
  }

  private async registerInTransaction(
    userId: string,
    hackathonId: string,
    answers: Record<string, unknown> = {},
    inviteToken: string | undefined,
    db: Prisma.TransactionClient,
    afterCommit: Array<() => Promise<void>>,
  ) {
    const hackathon = await this.ensureExists(hackathonId);

    if (hackathon.published === false) {
      throw new ForbiddenException('该活动已下架，暂不接受报名');
    }
    if (hackathon.registrationMode === RegistrationMode.external) {
      throw new ForbiddenException('该黑客松使用外部报名');
    }
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new ForbiddenException('该黑客松已取消');
    }
    // 评审中/已结束不再接受报名 —— 只拦 cancelled 会让评审中的活动继续进人。
    // 前端 ParticipantHub 另有入口守卫, 这里是最终防线(直接调 API 也能拦住)。
    if (hackathon.status === HackathonStatus.judging) {
      throw new ForbiddenException('该黑客松正在评审中，报名已关闭');
    }
    if (hackathon.status === HackathonStatus.finished) {
      throw new ForbiddenException('该黑客松已结束，报名已关闭');
    }

    if (hackathon.registerStartAt && new Date(hackathon.registerStartAt).getTime() > Date.now()) {
      throw new ForbiddenException('报名尚未开始');
    }
    const registrationDeadline = hackathon.registerDeadline ?? hackathon.endDate;
    if (registrationDeadline && new Date(registrationDeadline).getTime() <= Date.now()) {
      throw new ForbiddenException('报名已截止');
    }

    const fields = (hackathon.registrationFields ?? []) as unknown as HackathonFormFieldDto[];
    this.validateAnswers(fields, answers, { hackathonId, userId });
    const contactFields = fields.filter((field) => registrationContactKind(field) && typeof answers[field.id] === 'string' && (answers[field.id] as string).trim());
    if (contactFields.length) {
      // The activity row is locked by register(): concurrent accounts cannot pass this check together.
      const others = await db.hackathonRegistration.findMany({
        where: { hackathonId, userId: { not: userId }, status: { not: 'cancelled' }, deletedAt: null },
        select: { answers: true },
      });
      for (const field of contactFields) {
        const contact = normalizeRegistrationContact(answers[field.id] as string);
        if (others.some((row) => contactFields.some((otherField) => {
          const value = (row.answers as Record<string, unknown> | null)?.[otherField.id];
          return typeof value === 'string' && normalizeRegistrationContact(value) === contact;
        }))) throw new ConflictException('该联系方式已报名，请使用原账号查看报名信息');
      }
    }
    const snapshot = fields as unknown as Prisma.InputJsonValue;
    const existing = await db.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });

    // 推荐码校验不再被「有没有报名记录」卡住（原先已报名用户带码提交会被静默跳过）。
    // 首次报名仍按原契约 400 拦下无效码；已有报名记录时不阻断整单，改为在响应里给提示。
    const trimmedToken = inviteToken?.trim() || undefined;
    let invalidTokenReason: string | null = null;
    if (trimmedToken) {
      const invitation = await db.hackathonInvitation.findUnique({
        where: { token: trimmedToken },
      });
      if (!hackathon.allowInvitations || !invitation ||
          invitation.hackathonId !== hackathonId || invitation.status !== 'pending' ||
          invitation.inviterId === userId) {
        invalidTokenReason = '推荐码无效或已停用';
      } else {
        const invitee = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
        if ((invitation.inviteeUserId && invitation.inviteeUserId !== userId) ||
            (invitation.inviteeEmail && invitation.inviteeEmail.toLowerCase() !== invitee?.email.toLowerCase())) {
          invalidTokenReason = '该推荐码已绑定其他报名人';
        }
      }
      if (invalidTokenReason && !existing) {
        throw new BadRequestException(`${invalidTokenReason}，请核对后重试`);
      }
    }

    // 归因口径：看「有没有已归因记录」，不是「有没有报名记录」。
    // 取消后重报、先直接报名再带码报名，都应该能正常归因。
    const attribute = async (): Promise<AttributionOutcome> =>
      invalidTokenReason
        ? 'invalid_token'
        : this.acceptMatchingInvitationsLocked(userId, hackathonId, hackathon.title, trimmedToken, db, afterCommit);
    const inviteNoticeFor = (outcome: AttributionOutcome): string | null => {
      if (outcome === 'invalid_token') return `${invalidTokenReason}，本次报名未关联邀请人`;
      if (!trimmedToken) return null;
      if (outcome === 'already_attributed') return '你已关联过邀请人，本次未重复关联';
      if (outcome === 'no_match' || outcome === 'disabled') return '未找到可关联的邀请记录，本次未关联邀请人';
      return null;
    };

    // 内容比较对键序和 uploadedBy 盖章不敏感; 未变重试直接返回, 不触碰对象存储。
    // P1-2: "取消后原样重报"也必须重置审核状态 —— 否则取消前已经 approved 的
    // 报名会直接沿用旧审核结论, 白嫖候补名额。
    const changed =
      !existing ||
      existing.status === 'cancelled' ||
      this.stableStringify(existing.answers ?? {}) !== this.stableStringify(answers) ||
      this.stableStringify(existing.formSnapshot ?? []) !== this.stableStringify(fields);

    // 幂等: 内容未变直接返回, 避免并发双击/重试覆盖管理员的审核结果,
    // 也不因对象存储故障阻断纯幂等重试。
    // 但归因仍要跑: 已报名用户事后带码提交, 之前会被静默丢掉归因。
    if (existing && existing.status !== 'cancelled' && !changed) {
      const outcome = await attribute();
      return { ...existing, inviteNotice: inviteNoticeFor(outcome) };
    }

    await this.verifyAnswerFiles(fields, answers, hackathonId, userId);

    // 报名即通过: 黑客松报名不需要人工审核, 报名后直接进入「提交作品」阶段。
    // 内容变化才重置审核状态; 取消后重报同样直接通过。
    const data = {
      // Editing answers should not erase a check-in or count as a new registration.
      status: existing?.status === 'checked_in' ? 'checked_in' as const : 'registered' as const,
      ...(existing?.status === 'cancelled' ? { lastRejoinedAt: new Date(), checkedInAt: null } : {}),
      answers: answers as Prisma.InputJsonValue,
      formSnapshot: snapshot,
      ...(changed
        ? { reviewStatus: ReviewStatus.approved, reviewNote: null, reviewedAt: new Date(), reviewedById: null }
        : {}),
      deletedAt: null,
    };
    let registration;
    if (existing) {
      registration = await db.hackathonRegistration.update({
        where: { hackathonId_userId: { hackathonId, userId } },
        data,
      });
    } else {
      try {
        registration = await db.hackathonRegistration.create({
          data: { hackathonId, userId, ...data },
        });
      } catch (error) {
        // 并发首次报名撞唯一键: 返回已存在记录而不是 500。
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          const raced = await db.hackathonRegistration.findUnique({
            where: { hackathonId_userId: { hackathonId, userId } },
          });
          if (raced) {
            // 并发对手事务已经写过这条报名, 归因也由它完成, 这里不再重复尝试。
            return { ...raced, inviteNotice: null };
          }
        }
        throw error;
      }
    }

    // 标记该用户为黑客松报名用户（幂等 UPDATE，与是否重报/审核状态无关）
    await db.user.updateMany({ where: { id: userId, isHackathonParticipant: false }, data: { isHackathonParticipant: true } });
    const outcome = await attribute();
    return { ...registration, inviteNotice: inviteNoticeFor(outcome) };
  }

  async cancelRegistration(userId: string, hackathonId: string) {
    const hackathon = await this.ensureExists(hackathonId);
    const afterCommit: Array<() => Promise<void>> = [];

    const registration = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.hackathonRegistration.findUnique({
        where: { hackathonId_userId: { hackathonId, userId } },
      });

      if (!existing || existing.status === 'cancelled') {
        throw new BadRequestException('尚未报名该黑客松');
      }

      const lockedSubmission = await tx.submission.findFirst({
        where: {
          hackathonId,
          userId,
          deletedAt: null,
          status: {
            in: [
              SubmissionStatus.submitted,
              SubmissionStatus.under_review,
              SubmissionStatus.winner,
            ],
          },
        },
        select: { id: true },
      });
      if (lockedSubmission) {
        throw new BadRequestException('已有提交或评审中的作品，无法取消报名');
      }

      const cancelled = await tx.hackathonRegistration.update({
        where: { hackathonId_userId: { hackathonId, userId } },
        data: { status: 'cancelled' },
      });

      // D1-A：取消报名即回收邀请积分 —— 否则邀请人账上的分对应的是一次已失效的报名。
      // 账务走软删（deletedAt），余额同步扣减；重新报名时 award 会「复活」同一行。
      const rewarded = await tx.hackathonInvitation.findFirst({
        where: {
          hackathonId,
          inviteeUserId: userId,
          status: 'accepted',
          rewardPointsAwarded: { gt: 0 },
        },
        select: { id: true, inviterId: true, rewardPointsAwarded: true },
      });
      if (rewarded) {
        const revoked = this.points
          ? await this.points.revoke(rewarded.inviterId, 'hackathon_invite', rewarded.id, tx)
          : null;
        if (revoked) {
          await tx.hackathonInvitation.update({
            where: { id: rewarded.id },
            data: { rewardPointsAwarded: 0, rewardedAt: null },
          });
          afterCommit.push(async () => {
            await this.auditLog.log({
              userId,
              action: 'HACKATHON_INVITE_REWARD_REVOKE',
              entity: 'hackathon_invitation',
              entityId: rewarded.id,
              details: {
                hackathonId,
                inviterId: rewarded.inviterId,
                inviteeUserId: userId,
                points: rewarded.rewardPointsAwarded,
              },
            });
            try {
              await this.notifications?.create({
                userId: rewarded.inviterId,
                type: 'hackathon',
                title: '邀请积分已回收',
                body: `你邀请的用户已取消「${hackathon.title}」的报名，对应的 ${rewarded.rewardPointsAwarded} 积分已回收。`,
                linkUrl: `/hackathons/${hackathonId}`,
              });
            } catch (err) {
              this.logger.warn(`发送积分回收通知失败: ${(err as Error).message}`);
            }
          });
        }
      }

      return cancelled;
    });

    for (const effect of afterCommit) await effect();
    await this.auditLog.log({
      userId,
      action: 'HACKATHON_REGISTRATION_CANCEL',
      entity: 'hackathon_registration',
      entityId: registration.id,
      details: { hackathonId },
    });
    return registration;
  }

  /**
   * 管理员对单条报名执行操作：签到 / 代取消。
   *
   * 签到此前全仓没有写入路径（界面上的「已签到」徽章永远出现不了）；
   * 代取消让主办方能处理「用户联系不上但需要释放名额」的情况。两者都写审计。
   */
  async updateRegistrationByAdmin(
    hackathonId: string,
    registrationId: string,
    action: 'check_in' | 'cancel',
    adminId: string,
  ) {
    await this.ensureExists(hackathonId);
    const existing = await this.prisma.hackathonRegistration.findFirst({
      where: { id: registrationId, hackathonId, deletedAt: null },
    });
    if (!existing) throw new NotFoundException('报名记录不存在');

    if (action === 'check_in') {
      if (existing.status === 'cancelled') {
        throw new BadRequestException('该报名已取消，无法签到');
      }
      if (existing.status === 'checked_in') {
        return existing;
      }
      const updated = await this.prisma.hackathonRegistration.update({
        where: { id: registrationId },
        data: { status: 'checked_in', checkedInAt: new Date() },
      });
      await this.auditLog.log({
        userId: adminId,
        action: 'HACKATHON_REGISTRATION_CHECK_IN',
        entity: 'hackathon_registration',
        entityId: registrationId,
        details: { hackathonId, userId: existing.userId },
      });
      return updated;
    }

    if (existing.status === 'cancelled') {
      throw new BadRequestException('该报名已取消');
    }
    const lockedSubmission = await this.prisma.submission.findFirst({
      where: {
        hackathonId,
        userId: existing.userId,
        deletedAt: null,
        status: {
          in: [SubmissionStatus.submitted, SubmissionStatus.under_review, SubmissionStatus.winner],
        },
      },
      select: { id: true },
    });
    if (lockedSubmission) {
      throw new BadRequestException('该报名人已有提交或评审中的作品，无法代取消');
    }
    const updated = await this.prisma.hackathonRegistration.update({
      where: { id: registrationId },
      data: { status: 'cancelled', checkedInAt: null },
    });
    await this.auditLog.log({
      userId: adminId,
      action: 'HACKATHON_REGISTRATION_ADMIN_CANCEL',
      entity: 'hackathon_registration',
      entityId: registrationId,
      details: { hackathonId, userId: existing.userId, previousStatus: existing.status },
    });
    return updated;
  }

  async getMyRegistration(userId: string, hackathonId: string) {
    await this.ensureExists(hackathonId);
    return this.prisma.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });
  }

  private async registrationWhere(hackathonId: string, query: ListRegistrationsDto) {
    // answers JSON 搜索:Prisma 的 string_contains 不带 path 时在 MySQL 上
    // 静默匹配不到任何行(生产实测:搜报名昵称/赛道值 total=0),而字段 id 由
    // 各活动的表单配置动态决定、无法枚举 path —— 改用 JSON 文本 LIKE 先取
    // 候选 id,再并入统一查询。通配符 %/_ 转义,避免关键词注入成通配符。
    let answersMatchedIds: string[] | null = null;
    if (query.search) {
      const escaped = query.search.replace(/[\\%_]/g, (m) => `\\${m}`);
      const rows = await this.prisma.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT id FROM hackathon_registrations
         WHERE hackathon_id = ? AND deleted_at IS NULL
           AND CAST(answers AS CHAR) LIKE ? ESCAPE '\\\\'`,
        hackathonId,
        `%${escaped}%`,
      );
      answersMatchedIds = rows.map((row) => row.id);
    }

    const where: Prisma.HackathonRegistrationWhereInput = {
      hackathonId,
      deletedAt: null,
      ...(query.status
        ? { status: query.status === 'active' ? { in: ['registered', 'checked_in'] } : query.status }
        : {}),
      ...(query.search
        ? {
            OR: [
              { user: { name: { contains: query.search } } },
              { user: { email: { contains: query.search } } },
              // 报名昵称等自定义答案存在 answers JSON 里, 一并搜索(Round5 B12: 搜「QA验收学员」miss)
              { id: { in: answersMatchedIds ?? [] } },
            ],
          }
        : {}),
    };
    return where;
  }

  async listRegistrations(hackathonId: string, query: ListRegistrationsDto) {
    await this.ensureExists(hackathonId);
    const page = query.page ?? 1;
    const limit = Math.min(100, query.limit ?? 20);

    const where = await this.registrationWhere(hackathonId, query);
    const [items, total] = await Promise.all([
      this.prisma.hackathonRegistration.findMany({
        where,
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: [{ registeredAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.hackathonRegistration.count({ where }),
    ]);

    // 报名人是谁邀请来的：取本活动已接受的邀请记录, 按受邀人回填邀请人
    const inviteeIds = items.map((item) => item.userId);
    const acceptedInvitations = inviteeIds.length
      ? ((await this.prisma.hackathonInvitation.findMany({
          where: { hackathonId, status: 'accepted', inviteeUserId: { in: inviteeIds } },
          select: { inviteeUserId: true, inviter: { select: { id: true, name: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })) ?? [])
      : [];
    const inviterByInvitee = new Map<string, { id: string; name: string }>();
    for (const invitation of acceptedInvitations) {
      if (invitation.inviteeUserId && !inviterByInvitee.has(invitation.inviteeUserId)) {
        inviterByInvitee.set(invitation.inviteeUserId, invitation.inviter);
      }
    }

    return {
      items: items.map((item) => ({ ...item, invitedBy: inviterByInvitee.get(item.userId) ?? null })),
      total,
      page,
      limit,
    };
  }

  /**
   * 报名统计概览 —— 后台「报名人员」面板用。
   *
   * 为什么需要单独端点: listRegistrations 是分页接口(默认 limit=20), 前端拿到的
   * items.length 只是「当前页条数」。报名超过 20 人时, 后台标题显示的数字会停在
   * 20, 与前台「N 人已报名」对不上, 管理员会误判报名数据丢失。
   *
   * 口径说明(与前台保持一致):
   * - active = registered 或 checked_in，与前台人数一致；全部统计排除软删除记录
   * - cancelled = 用户主动取消报名的记录, 仍留在库里(带 answers / formSnapshot)
   * - total = active + cancelled
   */
  async getRegistrationSummary(hackathonId: string) {
    await this.ensureExists(hackathonId);
    const [total, active, cancelled] = await Promise.all([
      this.prisma.hackathonRegistration.count({ where: { hackathonId, deletedAt: null } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, deletedAt: null, status: { in: ['registered', 'checked_in'] } } }),
      this.prisma.hackathonRegistration.count({ where: { hackathonId, deletedAt: null, status: 'cancelled' } }),
    ]);
    return { total, active, cancelled };
  }

  async getAnnouncements(hackathonId: string, isAdmin = false) {
    const event = await this.ensureExists(hackathonId);
    if (!event.published && !isAdmin) throw new NotFoundException('赛事不存在');
    return this.prisma.announcement.findMany({
      where: { hackathonId },
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAnnouncement(
    hackathonId: string,
    dto: CreateAnnouncementDto,
    userId: string,
  ) {
    await this.ensureExists(hackathonId);
    const announcement = await this.prisma.announcement.create({
      data: {
        hackathonId,
        title: dto.title,
        content: dto.content,
        isPinned: dto.isPinned ?? false,
      },
    });

    await this.auditLog.log({
      userId,
      action: 'HACKATHON_ANNOUNCEMENT_CREATE',
      entity: 'announcement',
      entityId: announcement.id,
      details: { hackathonId, title: announcement.title },
    });

    return announcement;
  }

  async updateAnnouncement(hackathonId: string, id: string, dto: CreateAnnouncementDto, userId: string) {
    const announcement = await this.prisma.announcement.update({
      where: { id, hackathonId },
      data: { title: dto.title, content: dto.content, isPinned: dto.isPinned },
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('该赛事没有此公告');
      }
      throw error;
    });
    await this.auditLog.log({
      userId, action: 'HACKATHON_ANNOUNCEMENT_UPDATE', entity: 'announcement',
      entityId: id, details: { hackathonId, title: announcement.title },
    });
    return announcement;
  }

  async getMySubmissions(userId: string, hackathonId: string) {
    await this.ensureExists(hackathonId);
    const rows = await this.prisma.submission.findMany({
      where: {
        hackathonId,
        deletedAt: null,
        userId,
      },
      include: {
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((s) => this.serializeSubmissionScore(s));
  }

  private assertParticipantSubmissionStatus(status?: SubmissionStatus) {
    if (
      status !== undefined &&
      status !== SubmissionStatus.draft &&
      status !== SubmissionStatus.submitted
    ) {
      throw new ForbiddenException('选手仅可将作品设为草稿或提交状态');
    }
  }

  async createSubmission(
    userId: string,
    hackathonId: string,
    dto: CreateSubmissionDto,
  ) {
    const hackathon = await this.ensureSubmissionOpen(hackathonId);
    await this.ensureActiveRegistration(userId, hackathonId);
    this.assertParticipantSubmissionStatus(dto.status);

    this.validateSubmissionConfig(hackathon.submissionConfig, dto);
    const isSubmitted = dto.status === SubmissionStatus.submitted;
    if (isSubmitted) this.validateSubmissionPayload(dto);
    const verifiedAttachments = await this.verifyAttachments(dto.attachments, hackathonId, userId);

    const created = await this.prisma.submission.create({
      data: {
        hackathonId,
        userId,
        title: dto.title,
        description: dto.description,
        demoUrl: dto.demoUrl,
        repoUrl: dto.repoUrl,
        videoUrl: dto.videoUrl,
        materialsUrl: dto.materialsUrl,
        materialsAccessCode: dto.materialsAccessCode,
        attachments: (verifiedAttachments ?? []) as unknown as Prisma.InputJsonValue,
        status: dto.status ?? SubmissionStatus.draft,
        submittedAt: isSubmitted ? new Date() : undefined,
      },
      include: {
        user: { select: this.userSelect },
      },
    });
    return this.serializeSubmissionScore(created);
  }

  async updateSubmission(
    userId: string,
    hackathonId: string,
    submissionId: string,
    dto: UpdateSubmissionDto,
  ) {
    const hackathon = await this.ensureSubmissionOpen(hackathonId);
    await this.ensureActiveRegistration(userId, hackathonId);
    this.assertParticipantSubmissionStatus(dto.status);

    const submission = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        hackathonId,
        deletedAt: null,
        userId,
      },
    });

    if (!submission) {
      throw new NotFoundException('Submission not found');
    }

    if (
      submission.status !== SubmissionStatus.draft &&
      submission.status !== SubmissionStatus.submitted
    ) {
      throw new ForbiddenException('作品已进入评审或已有结果，无法修改');
    }

    const isNowSubmitted = (dto.status ?? submission.status) === SubmissionStatus.submitted;
    const wasSubmitted = submission.status === SubmissionStatus.submitted;
    const merged = {
      title: dto.title ?? submission.title,
      description: dto.description ?? submission.description,
      demoUrl: dto.demoUrl !== undefined ? dto.demoUrl : submission.demoUrl,
      repoUrl: dto.repoUrl !== undefined ? dto.repoUrl : submission.repoUrl,
      videoUrl: dto.videoUrl !== undefined ? dto.videoUrl : submission.videoUrl,
      materialsUrl: dto.materialsUrl !== undefined ? dto.materialsUrl : submission.materialsUrl,
      materialsAccessCode: dto.materialsAccessCode !== undefined ? dto.materialsAccessCode : submission.materialsAccessCode,
      attachments: dto.attachments ?? (submission.attachments as unknown as UploadedFileMetaDto[] | null) ?? [],
      status: dto.status ?? submission.status,
    };
    this.validateSubmissionConfig(hackathon.submissionConfig, merged);
    if (isNowSubmitted) this.validateSubmissionPayload(merged);
    if (dto.attachments) {
      const verified = await this.verifyAttachments(dto.attachments, hackathonId, userId);
      merged.attachments = verified ?? [];
    }

    const updated = await this.prisma.submission.update({
      where: { id: submissionId, status: submission.status, updatedAt: submission.updatedAt },
      data: {
        ...merged,
        attachments: merged.attachments as unknown as Prisma.InputJsonValue,
        submittedAt: isNowSubmitted ? (wasSubmitted ? submission.submittedAt : new Date()) : null,
      },
      include: {
        user: { select: this.userSelect },
      },
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new ConflictException('作品已被更新或进入评审，请刷新后重试');
      }
      throw error;
    });
    return this.serializeSubmissionScore(updated);
  }

  private submissionWhere(hackathonId: string, query: ListSubmissionsDto): Prisma.SubmissionWhereInput {
    const search = query.search?.trim();
    const match = search && { contains: search.replace(/[\\%_]/g, char => '\\' + char) };
    return {
      hackathonId, deletedAt: null,
      ...(query.status && { status: query.status }),
      ...(match && { OR: [{ title: match }, { user: { name: match } }, { user: { email: match } }] }),
    };
  }

  async listSubmissions(hackathonId: string, query: ListSubmissionsDto) {
    await this.ensureExists(hackathonId);
    const { page = 1, limit = 20 } = query;
    const where = this.submissionWhere(hackathonId, query);
    const [rows, total] = await Promise.all([
      this.prisma.submission.findMany({
        where, orderBy: submissionOrder, skip: (page - 1) * limit, take: limit,
        include: {
          user: { select: { ...this.userSelect, email: true } },
          scoredBy: { select: this.userSelect },
        },
      }),
      this.prisma.submission.count({ where }),
    ]);
    return { items: rows.map(row => this.serializeSubmissionScore(row)), total, page, limit };
  }

  async exportSubmissionsCsv(hackathonId: string, query: ListSubmissionsDto) {
    await this.ensureExists(hackathonId);
    const rows = await this.prisma.submission.findMany({
      where: this.submissionWhere(hackathonId, query), orderBy: submissionOrder,
      select: {
        id: true, title: true, user: { select: { name: true, email: true } },
        status: true, score: true, feedback: true, scoredBy: { select: { name: true } },
        demoUrl: true, repoUrl: true, videoUrl: true, materialsUrl: true, submittedAt: true,
      },
    });
    return csvDocument(
      ['作品ID', '作品名称', '作者', '邮箱', '状态', '评分', '评语', '评审人',
        '演示地址', '代码仓库', '演示视频', '材料链接', '提交时间（北京时间）'],
      rows.map(row => [
        row.id, row.title, row.user?.name, row.user?.email, SUBMISSION_LABELS[row.status],
        row.score, row.feedback, row.scoredBy?.name, row.demoUrl, row.repoUrl, row.videoUrl,
        row.materialsUrl, row.submittedAt?.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false }),
      ]),
    );
  }

  async getAllSubmissions(hackathonId: string) {
    await this.ensureExists(hackathonId);
    const rows = await this.prisma.submission.findMany({
      where: { hackathonId, deletedAt: null },
      include: {
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    });
    return rows.map((s) => this.serializeSubmissionScore(s));
  }

  /**
   * 评审作品(P1-3): 只有该活动的评委 / admin 可以评审。
   * 评审结果为 winner 时按产品规则签发「黑客松证书」(带名次)。
   */
  async judgeSubmission(
    hackathonId: string,
    submissionId: string,
    dto: JudgeSubmissionDto,
    judgeUserId?: string,
    judgeRole?: string,
  ) {
    await this.ensureExists(hackathonId);
    // P0-01: 先取作品(含 userId), 供"自评自封 winner"判定使用。
    const submission = await this.prisma.submission.findFirst({
      where: { id: submissionId, hackathonId, deletedAt: null },
    });
    // 权限判定仍排在 not-found 之前: 非评委一律 403, 不泄露作品是否存在。
    await this.assertCanJudge(hackathonId, judgeUserId, judgeRole, submission);
    if (!submission) throw new NotFoundException('Submission not found');

    const judged = await this.prisma.submission.update({
      where: { id: submissionId },
      data: {
        score: dto.score,
        feedback: dto.feedback,
        status: dto.status ?? SubmissionStatus.under_review,
        scoredById: judgeUserId,
        scoredAt: new Date(),
      },
      include: {
        user: { select: this.userSelect },
        scoredBy: { select: this.userSelect },
      },
    });
    await this.auditLog.log({
      userId: judgeUserId,
      action: 'HACKATHON_SUBMISSION_JUDGE',
      entity: 'submission',
      entityId: submissionId,
      details: { hackathonId, score: dto.score, status: judged.status },
    });

    // 获奖 → 签发黑客松证书(证书幂等键 = user + type + hackathon)
    if (judged.status === SubmissionStatus.winner) {
      await this.issueHackathonCertificates(hackathonId, submission, judged);
    }

    return this.serializeSubmissionScore(judged);
  }

  /**
   * 评审权限: admin 或该活动的评委(Judge 表按 userId 关联)。
   * 拿不到评审人身份时一律拒绝(fail-closed)。
   *
   * P0-01: 额外拦截"自评自封 winner"—— 既是参赛者又是评委的人, 不能评审
   * (含改判)自己的作品。submission 传入作品归属信息(userId)。
   */
  private async assertCanJudge(
    hackathonId: string,
    judgeUserId?: string,
    judgeRole?: string,
    submission?: { userId?: string | null } | null,
  ) {
    if (!judgeUserId) {
      throw new ForbiddenException('缺少评审人身份, 无法评审作品');
    }
    if (judgeRole !== UserRole.admin) {
      const judge = await this.prisma.judge.findFirst({
        where: { hackathonId, userId: judgeUserId },
        select: { id: true },
      });
      if (!judge) {
        throw new ForbiddenException('你不是该黑客松的评委, 无法评审作品');
      }
    }
    // 自评自封拦截(admin 同样适用: 既是参赛者又是评审者即存在利益冲突)
    await this.assertNotSelfReview(submission, judgeUserId);
  }

  /**
   * P0-01: 参赛者本人不得评审自己的作品。
   * 命中即 403, 阻断"自评 → winner → 自动签发获奖证书"的完整链路。
   */
  private async assertNotSelfReview(
    submission: { userId?: string | null } | null | undefined,
    judgeUserId: string,
  ) {
    if (!submission) return;
    if (submission.userId && submission.userId === judgeUserId) {
      throw new ForbiddenException('不能评审自己的作品');
    }
  }

  /**
   * 获奖作品 → 给作品作者本人签发「黑客松证书」。
   * 证书幂等: 同一 (userId, hackathon) 只会有一张。
   */
  private async issueHackathonCertificates(
    hackathonId: string,
    submission: { userId?: string | null },
    judged: { score?: unknown },
  ) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id: hackathonId },
      select: { id: true, title: true },
    });
    if (!hackathon || !submission.userId) return;

    const recipients = [submission.userId];

    for (const userId of recipients) {
      const existingCertificate = this.prisma.certificate?.findUnique
        ? await this.prisma.certificate.findUnique({
            where: {
              userId_type_refId: {
                userId,
                type: 'hackathon',
                refId: hackathonId,
              },
            },
            select: { id: true, revokedAt: true },
          })
        : null;
      const hadActiveCertificate = Boolean(existingCertificate && !existingCertificate.revokedAt);

      const certificate = await this.certificatesService.issueCertificate({
        userId,
        type: 'hackathon',
        refId: hackathonId,
        title: `${hackathon.title} · 获奖证书`,
        description: `恭喜您在黑客松「${hackathon.title}」中获奖`,
        metadata: {
          hackathonId,
          score: judged.score == null ? null : Number(judged.score),
          status: SubmissionStatus.winner,
        },
      });
      if (!certificate || certificate.revokedAt || hadActiveCertificate) continue;
      await this.notifications.create({
        userId,
        type: 'hackathon',
        title: '黑客松获奖证书已签发',
        body: `恭喜您在「${hackathon.title}」中获奖，证书现已可查看。`,
        linkUrl: `/dashboard/certificates/${certificate.id}`,
      });
    }
  }

  /**
   * Prisma Decimal → JSON 会序列化成字符串 ("88"), 但 JudgeSubmissionDto 声明 score: number。
   * 统一在出口转成 number, 保持 OpenAPI 契约。
   */
  private serializeSubmissionScore<T extends { score?: unknown }>(submission: T) {
    return { ...submission, score: submission.score == null ? null : Number(submission.score) };
  }

  async getRegistrationAttachmentUrl(
    user: { userId: string; role: string },
    hackathonId: string,
    registrationId: string,
    fieldId: string,
  ) {
    const registration = await this.prisma.hackathonRegistration.findFirst({
      where: { id: registrationId, hackathonId },
    });
    if (!registration) throw new NotFoundException('Registration not found');
    if (user.role !== 'admin' && registration.userId !== user.userId) {
      throw new ForbiddenException('无权下载该附件');
    }
    const downloadUrl = await this.uploads.getRegistrationAttachmentUrl(user, registration, fieldId);
    return { downloadUrl };
  }

  async getSubmissionAttachmentUrl(
    user: { userId: string; role: string },
    hackathonId: string,
    submissionId: string,
    index: number,
  ) {
    const submission = await this.prisma.submission.findFirst({
      where: {
        id: submissionId,
        hackathonId,
        deletedAt: null,
        ...(user.role === 'admin' ? {} : { userId: user.userId }),
      },
    });
    if (!submission) throw new NotFoundException('Submission not found');
    const downloadUrl = await this.uploads.getSubmissionAttachmentUrl(user, submission, index);
    return { downloadUrl };
  }

  /** 报名问题必须存在：主办方没配置时落一张最简单的默认报名表 */
  private resolveRegistrationFields(fields?: HackathonFormFieldDto[] | null) {
    const list = Array.isArray(fields) ? fields : [];
    const resolved = list.length > 0 ? list : DEFAULT_REGISTRATION_FIELDS;
    return resolved as unknown as Prisma.InputJsonValue;
  }

  private validateFormFields(fields?: HackathonFormFieldDto[]) {
    if (!fields) return;
    if (new Set(fields.map((field) => field.id)).size !== fields.length) {
      throw new BadRequestException('报名表字段 id 不能重复');
    }
    for (const field of fields) {
      if (field.type === 'file') throw new BadRequestException('报名不支持上传附件，请使用链接字段');
      if (!field.id.trim() || !field.label.trim()) {
        throw new BadRequestException('报名表字段 id 和 label 不能为空');
      }
      if (field.type === 'select' || field.type === 'multiselect') {
        const options = field.options?.map(option => option.trim());
        if (!options?.length || options.includes('')) throw new BadRequestException(`${field.label} 必须配置非空选项`);
        if (new Set(options).size !== options.length) throw new BadRequestException(`${field.label} 选项不能重复`);
      }
    }
  }

  /** 键序无关 + 忽略 uploadedBy 盖章的结构化比较, 用于报名幂等判断。 */
  private stableStringify(value: unknown): string {
    return JSON.stringify(value, (_key, v) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const { uploadedBy: _ignored, ...rest } = v as Record<string, unknown>;
        return Object.fromEntries(
          Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)),
        );
      }
      return v;
    }) ?? 'null';
  }

  private validateAnswers(
    fields: HackathonFormFieldDto[],
    answers: Record<string, unknown>,
    owner: { hackathonId: string; userId: string },
  ) {
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) {
      throw new BadRequestException('answers 必须是对象');
    }
    const fieldIds = new Set(fields.map((field) => field.id));
    if (Object.keys(answers).some((key) => !fieldIds.has(key))) {
      throw new BadRequestException('answers 包含未定义字段');
    }

    for (const field of fields) {
      const value = answers[field.id];
      const missing = value === undefined || value === null || value === '' ||
        (Array.isArray(value) && value.length === 0);
      if (field.type === 'file') {
        if (!missing) throw new BadRequestException('报名不支持上传附件，请使用链接字段');
        continue;
      }
      if (missing) {
        if (field.required) throw new BadRequestException(`${field.label} 为必填项`);
        continue;
      }

      const contactError = registrationContactError(field, value);
      if (contactError) throw new BadRequestException(contactError);
      switch (field.type) {
        case 'text':
        case 'textarea': {
          if (typeof value !== 'string') throw new BadRequestException(`${field.label} 必须是文本`);
          this.validateLength(value, field.maxLength ?? 10000, field.label);
          break;
        }
        case 'select':
          if (typeof value !== 'string' || !field.options?.includes(value)) {
            throw new BadRequestException(`${field.label} 选项无效`);
          }
          break;
        case 'multiselect':
          if (
            !Array.isArray(value) ||
            value.length > (field.options?.length ?? 0) ||
            new Set(value).size !== value.length ||
            value.some((item) => typeof item !== 'string' || !field.options?.includes(item))
          ) {
            throw new BadRequestException(`${field.label} 选项无效`);
          }
          break;
        case 'number':
          if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new BadRequestException(`${field.label} 必须是有效数字`);
          }
          break;
        case 'url':
          if (typeof value !== 'string') throw new BadRequestException(`${field.label} 必须是 URL`);
          this.validateLength(value, field.maxLength ?? 2048, field.label);
          this.validateHttpUrl(value, field.label);
          break;
      }
    }
  }

  private validateLength(value: string, maxLength: number, label: string) {
    if (value.length > maxLength) {
      throw new BadRequestException(`${label} 不能超过 ${maxLength} 个字符`);
    }
  }

  private validateHttpUrl(value: string, label: string) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error();
    } catch {
      throw new BadRequestException(`${label} 必须是安全的 http/https URL`);
    }
  }

  private validateFileMeta(
    value: unknown,
    label: string,
    owner?: { hackathonId: string; userId: string; scope: 'hackathon-application-file' | 'submission-attachment' },
  ): asserts value is UploadedFileMetaDto {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException(`${label} 文件元数据无效`);
    }
    const file = value as Record<string, unknown>;
    if (
      typeof file.key !== 'string' || !file.key.trim() || file.key.length > 1024 ||
      typeof file.name !== 'string' || !file.name.trim() || file.name.length > 255 ||
      typeof file.mimeType !== 'string' || !file.mimeType.trim() || file.mimeType.length > 255 ||
      typeof file.size !== 'number' || !Number.isSafeInteger(file.size) ||
      file.size <= 0 || file.size > 100 * 1024 * 1024
    ) {
      throw new BadRequestException(`${label} 文件元数据无效`);
    }
    if (
      file.key.startsWith('/') || file.key.includes('\\') || /[?#\u0000-\u001f]/.test(file.key) ||
      file.key.split('/').includes('..')
    ) {
      throw new BadRequestException(`${label} 文件 key 无效`);
    }
    if (owner) {
      const scope = UPLOAD_SCOPES[owner.scope];
      if (
        !file.key.startsWith(`${scope.keyPrefix}/${owner.hackathonId}/${owner.userId}/`) ||
        file.size > scope.maxSizeMB * 1024 * 1024 ||
        !scope.allowedMime.includes(file.mimeType as any)
      ) {
        throw new BadRequestException(`${label} 文件归属或类型无效`);
      }
    }
  }

  /** 校验附件元数据 shape + 归属, 再与对象存储中的真实对象核对并盖 uploadedBy 章。 */
  private async verifyAttachments(
    attachments: UploadedFileMetaDto[] | undefined,
    hackathonId: string,
    userId: string,
  ) {
    if (!attachments) return undefined;
    if (attachments.length > 10) throw new BadRequestException('附件不能超过 10 个');
    for (const [index, file] of attachments.entries()) {
      this.validateFileMeta(file, `附件 ${index + 1}`, {
        hackathonId,
        userId,
        scope: 'submission-attachment',
      });
    }
    if (new Set(attachments.map((file) => file.key)).size !== attachments.length) {
      throw new BadRequestException('附件 key 不能重复');
    }
    return Promise.all(
      attachments.map((file) =>
        this.uploads.verifyPrivateAttachment('submission-attachment', hackathonId, userId, file),
      ),
    );
  }

  /** 报名表 file 题答案: shape 校验 + 对象存储核对 + 盖 uploadedBy 章 (写回 answers)。 */
  private async verifyAnswerFiles(
    fields: HackathonFormFieldDto[],
    answers: Record<string, unknown>,
    hackathonId: string,
    userId: string,
  ) {
    for (const field of fields) {
      if (field.type !== 'file') continue;
      const value = answers[field.id];
      if (value === undefined || value === null || value === '') continue;
      answers[field.id] = await this.uploads.verifyPrivateAttachment(
        'hackathon-application-file',
        hackathonId,
        userId,
        value as UploadedFileMetaDto,
      );
    }
  }

  private validateSubmissionConfig(
    raw: Prisma.JsonValue | null,
    payload: { status?: SubmissionStatus; demoUrl?: string | null; repoUrl?: string | null;
      videoUrl?: string | null; materialsUrl?: string | null; attachments?: unknown[] | null },
  ) {
    const config = raw as { enabled?: boolean; fields?: Record<string, { enabled?: boolean; required?: boolean }> } | null;
    const submitted = payload.status === SubmissionStatus.submitted;
    if (config?.enabled === false) {
      throw new ForbiddenException('该活动已关闭作品提交');
    }
    if (!submitted) return;
    const labels = { demoUrl: '演示链接', repoUrl: '代码仓库', videoUrl: '视频链接', attachments: '网盘材料' };
    for (const key of Object.keys(labels) as Array<keyof typeof labels>) {
      const field = config?.fields?.[key];
      if (!field?.enabled || !field.required) continue;
      if (key === 'attachments' && payload.materialsUrl?.trim()) continue;
      const value = payload[key];
      if (Array.isArray(value) ? value.length === 0 : !value?.trim()) {
        throw new BadRequestException(`请填写${labels[key]}`);
      }
    }
  }

  private validateSubmissionPayload(payload: {
    title: string;
    description: string;
    demoUrl?: string | null;
    repoUrl?: string | null;
    videoUrl?: string | null;
    materialsUrl?: string | null;
    attachments?: UploadedFileMetaDto[];
  }) {
    if (!payload.title?.trim() || !payload.description?.trim()) {
      throw new BadRequestException('提交作品前必须填写标题和描述');
    }
    this.validateLength(payload.title, 200, '作品标题');
    this.validateLength(payload.description, 20000, '作品描述');
    for (const [label, value] of [
      ['Demo 链接', payload.demoUrl],
      ['代码仓库链接', payload.repoUrl],
      ['视频链接', payload.videoUrl],
      ['网盘材料', payload.materialsUrl],
    ] as const) {
      if (value) {
        this.validateLength(value, 1000, label);
        this.validateHttpUrl(value, label);
      }
    }
    if (!payload.attachments) return;
    if (payload.attachments.length > 10) throw new BadRequestException('附件不能超过 10 个');
    payload.attachments.forEach((file, index) => this.validateFileMeta(file, `附件 ${index + 1}`));
  }

  private async ensureExists(id: string) {
    const hackathon = await this.prisma.hackathon.findUnique({ where: { id } });
    if (!hackathon) throw new NotFoundException('Hackathon not found');
    return hackathon;
  }

  private async ensureSubmissionOpen(id: string) {
    const hackathon = await this.ensureExists(id);
    const now = new Date();
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new BadRequestException('该黑客松已取消');
    }
    if (hackathon.status === HackathonStatus.judging || hackathon.status === HackathonStatus.finished) {
      throw new BadRequestException('该黑客松已进入评审或结束，作品不可修改');
    }
    // 参赛与报名分开: 报名成功后即可准备并提交作品, 只受截止时间约束
    if (now > hackathon.endDate) {
      throw new BadRequestException('提交已截止');
    }
    if (hackathon.submissionDeadline && now > hackathon.submissionDeadline) {
      throw new BadRequestException('提交已截止');
    }
    return hackathon;
  }

  private async ensureActiveRegistration(userId: string, hackathonId: string) {
    const registration = await this.prisma.hackathonRegistration.findUnique({
      where: { hackathonId_userId: { hackathonId, userId } },
    });
    if (
      !registration ||
      registration.status === 'cancelled' ||
      registration.deletedAt
    ) {
      throw new ForbiddenException('完成报名后才能参赛');
    }
  }

  // ==================== P1 修复(2026-07-24): Judges ====================

  async listJudges(hackathonId: string) {
    return this.prisma.judge.findMany({
      where: { hackathonId },
      orderBy: { orderIndex: 'asc' },
    });
  }

  async addJudge(hackathonId: string, body: {
    name: string;
    userId?: string;
    title?: string;
    avatarUrl?: string;
    bio?: string;
    orderIndex?: number;
    role?: 'judge' | 'advisor' | 'host';
  }) {
    if (!body.name?.trim()) {
      throw new BadRequestException('judge.name 不能为空');
    }
    // judges.userId 是「谁能评审」的唯一依据(assertCanJudge 按 userId 查评委),
    // 之前没有写入通道 → 评委建了也评审不了。这里补上 + 校验账号真实存在。
    const userId = body.userId?.trim() || undefined;
    if (userId) await this.assertJudgeUserExists(userId);
    return this.prisma.judge.create({
      data: {
        hackathonId,
        userId: userId ?? null,
        name: body.name.trim(),
        title: body.title,
        avatarUrl: body.avatarUrl,
        bio: body.bio,
        orderIndex: body.orderIndex ?? 0,
        role: body.role ?? 'judge',
      },
    });
  }

  async updateJudge(hackathonId: string, judgeId: string, body: any) {
    // 归属校验: judgeId 必须属于该 hackathon, 防止跨黑客松 IDOR (纵深防御)
    const judge = await this.prisma.judge.findFirst({ where: { id: judgeId, hackathonId } });
    if (!judge) throw new NotFoundException('Judge not found');
    // 显式映射: 只写 judges 表真实存在的列, 避免 Prisma "Unknown argument" → 500
    const data: Prisma.JudgeUpdateInput = {};
    if (body.name !== undefined) {
      const name = String(body.name).trim();
      if (!name) throw new BadRequestException('judge.name 不能为空');
      data.name = name;
    }
    if (body.title !== undefined) data.title = body.title;
    if (body.avatarUrl !== undefined) data.avatarUrl = body.avatarUrl;
    if (body.bio !== undefined) data.bio = body.bio;
    if (body.orderIndex !== undefined) data.orderIndex = body.orderIndex;
    if (body.role !== undefined) data.role = body.role;
    if (body.userId !== undefined) {
      const userId = String(body.userId ?? '').trim() || null;
      if (userId) await this.assertJudgeUserExists(userId);
      data.userId = userId;
    }
    return this.prisma.judge.update({
      where: { id: judgeId },
      data,
    });
  }

  /** 评委账号必须真实存在, 否则该评委永远无法通过 assertCanJudge 评审作品 */
  private async assertJudgeUserExists(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) {
      throw new BadRequestException(`评委账号不存在: ${userId}`);
    }
  }

  async removeJudge(hackathonId: string, judgeId: string) {
    const judge = await this.prisma.judge.findFirst({ where: { id: judgeId, hackathonId } });
    if (!judge) throw new NotFoundException('Judge not found');
    await this.prisma.judge.delete({ where: { id: judgeId } });
    return { message: 'Judge deleted' };
  }

  // ==================== P1 修复(2026-07-24): Sponsors ====================

  async listSponsors(hackathonId: string) {
    return this.prisma.sponsor.findMany({
      where: { hackathonId },
      orderBy: [{ tier: 'asc' }, { orderIndex: 'asc' }],
    });
  }

  async addSponsor(hackathonId: string, body: {
    name: string;
    logoUrl?: string;
    websiteUrl?: string;
    tier?: 'platinum' | 'gold' | 'silver' | 'bronze';
    orderIndex?: number;
  }) {
    if (!body.name?.trim()) {
      throw new BadRequestException('sponsor.name 不能为空');
    }
    return this.prisma.sponsor.create({
      data: {
        hackathonId,
        name: body.name.trim(),
        logoUrl: body.logoUrl,
        websiteUrl: body.websiteUrl,
        tier: body.tier ?? 'silver',
        orderIndex: body.orderIndex ?? 0,
      },
    });
  }

  async updateSponsor(hackathonId: string, sponsorId: string, body: any) {
    // 归属校验: sponsorId 必须属于该 hackathon
    const sponsor = await this.prisma.sponsor.findFirst({ where: { id: sponsorId, hackathonId } });
    if (!sponsor) throw new NotFoundException('Sponsor not found');
    return this.prisma.sponsor.update({
      where: { id: sponsorId },
      data: body,
    });
  }

  async removeSponsor(hackathonId: string, sponsorId: string) {
    const sponsor = await this.prisma.sponsor.findFirst({ where: { id: sponsorId, hackathonId } });
    if (!sponsor) throw new NotFoundException('Sponsor not found');
    await this.prisma.sponsor.delete({ where: { id: sponsorId } });
    return { message: 'Sponsor deleted' };
  }

  // ==================== 黑客松人员邀请 ====================

  private readonly invitationInclude = {
    inviter: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
    inviteeUser: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
  };

  private readonly inviterOnlyInclude = {
    inviter: {
      select: { id: true, name: true, email: true, avatarUrl: true },
    },
  };

  private sanitizeInvitation<T extends Record<string, any>>(
    invitation: T,
    includeInviteeUser: boolean,
  ): Omit<T, 'inviteeUser' | 'inviteeUserId'> & {
    inviteeUser?: {
      id: string;
      name: string | null;
      email: string;
      avatarUrl: string | null;
    } | null;
    inviteeUserId?: string | null;
    inviteeKey?: string | null;
  } {
    if (includeInviteeUser || !invitation) return invitation;
    const { inviteeUser: _inviteeUser, inviteeUserId: _inviteeUserId, ...rest } = invitation;
    return { ...rest, inviteeKey: _inviteeUserId ? createHash('sha256').update(`${invitation.hackathonId}:${_inviteeUserId}`).digest('hex') : null };
  }

  async createInvitation(
    userId: string,
    hackathonId: string,
    dto: CreateHackathonInvitationDto = {},
    isAdmin = false,
  ) {
    const hackathon = await this.prisma.hackathon.findUnique({
      where: { id: hackathonId },
      select: { id: true, title: true, status: true, allowInvitations: true, registrationMode: true },
    });
    if (!hackathon) throw new NotFoundException('黑客松不存在');
    if (hackathon.status === HackathonStatus.cancelled) {
      throw new BadRequestException('该黑客松已取消，无法发起邀请');
    }
    if (hackathon.registrationMode === RegistrationMode.external) {
      throw new ForbiddenException('外部报名活动不支持推荐码和邀请奖励');
    }
    if (!hackathon.allowInvitations) {
      throw new ForbiddenException('该黑客松未开启人员邀请功能');
    }

    const include = isAdmin ? this.invitationInclude : this.inviterOnlyInclude;
    const existingLink = await this.prisma.hackathonInvitation.findFirst({
      where: { hackathonId, inviterId: userId, inviteeEmail: null, status: 'pending' },
      include,
    });
    if (existingLink) return this.sanitizeInvitation(existingLink, isAdmin);

    const link = await this.prisma.hackathonInvitation.create({
      data: {
        hackathonId,
        inviterId: userId,
        message: dto.message?.trim() || null,
        token: randomBytes(16).toString('base64url'),
        status: 'pending',
      },
      include,
    });
    await this.auditLog.log({
      userId,
      action: 'HACKATHON_INVITATION_CREATE',
      entity: 'hackathon_invitation',
      entityId: link.id,
      details: { hackathonId },
    });
    return this.sanitizeInvitation(link, isAdmin);
  }

  async listInvitations(
    hackathonId: string,
    userId: string,
    isAdmin: boolean,
    scope?: string,
  ) {
    await this.ensureExists(hackathonId);
    const includeInviteeUser = isAdmin && scope === 'all';
    const rows = await this.prisma.hackathonInvitation.findMany({
      where: {
        hackathonId,
        status: { not: 'revoked' },
        ...(includeInviteeUser ? {} : { inviterId: userId }),
      },
      orderBy: { createdAt: 'desc' },
      include: includeInviteeUser ? this.invitationInclude : this.inviterOnlyInclude,
    });
    return rows.map((inv) => this.sanitizeInvitation(inv, includeInviteeUser));
  }

  /**
   * 邀请统计概览 —— 后台「人员邀请」面板用。
   *
   * 关键口径: 「通用分享链接」被受邀者接受时, 系统会为每位受邀者**新建一条**
   * status='accepted' 的记录(通用链接本身保持可复用), 所以:
   * - 邀请记录条数 ≠ 邀请人数
   * - 真正「邀请成功的人数」= accepted 且 inviteeUserId 非空的去重用户数
   * 面板只显示条数会让管理员误判, 这里把两种口径都算清楚。
   */
  async getInvitationSummary(
    hackathonId: string,
    userId: string,
    isAdmin: boolean,
    scope?: string,
  ) {
    await this.ensureExists(hackathonId);
    const includeInviteeUser = isAdmin && scope === 'all';
    // 与 listInvitations 同一套可见性: 管理员看全部, 选手只看自己发起的
    const baseWhere: Prisma.HackathonInvitationWhereInput = {
      hackathonId,
      ...(includeInviteeUser ? {} : { inviterId: userId }),
    };

    const [total, accepted, pending, revoked, shareLinks, rewarded, awardedRows, inviteeRows] =
      await Promise.all([
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: { not: 'revoked' } } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'accepted' } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'pending' } }),
        this.prisma.hackathonInvitation.count({ where: { ...baseWhere, status: 'revoked' } }),
        // 通用分享链接: 没有指定邮箱的 pending 记录
        this.prisma.hackathonInvitation.count({
          where: { ...baseWhere, status: 'pending', inviteeEmail: null },
        }),
        this.prisma.hackathonInvitation.count({
          where: { ...baseWhere, rewardPointsAwarded: { gt: 0 } },
        }),
        this.prisma.hackathonInvitation.findMany({
          where: { ...baseWhere, rewardPointsAwarded: { gt: 0 } },
          select: { rewardPointsAwarded: true },
        }),
        this.prisma.hackathonInvitation.findMany({
          where: { ...baseWhere, status: 'accepted', inviteeUserId: { not: null } },
          select: { inviteeUserId: true },
        }),
      ]);

    const uniqueInvitees = new Set(inviteeRows.map((row) => row.inviteeUserId)).size;
    const awardedPoints = awardedRows.reduce((sum, row) => sum + (row.rewardPointsAwarded ?? 0), 0);

    return {
      total,
      accepted,
      pending,
      revoked,
      shareLinks,
      rewarded,
      awardedPoints,
      // 真正通过邀请报名成功的去重人数
      invitees: uniqueInvitees,
    };
  }

  async getInvitationStatistics(hackathonId: string) {
    await this.ensureExists(hackathonId);
    const [invitations, registrations] = await Promise.all([
      this.prisma.hackathonInvitation.findMany({
        where: { hackathonId, status: 'accepted', inviteeUserId: { not: null } },
        include: { inviter: { select: { id: true, name: true, email: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.hackathonRegistration.findMany({
        where: { hackathonId, deletedAt: null },
        include: { user: { select: { name: true, email: true } } },
      }),
    ]);
    const registrationByUser = new Map(registrations.map((row) => [row.userId, row]));
    const seen = new Set<string>();
    type StatisticsRow = {
      inviter: { id: string; name: string; email: string };
      registeredCount: number; cancelledCount: number;
      rewardedCount: number; awardedPoints: number;
      registrations: { userId: string; name: string; email: string; status: string;
        registeredAt: Date }[];
    };
    const groups = new Map<string, StatisticsRow>();
    for (const invitation of invitations) {
      const userId = invitation.inviteeUserId!;
      let group = groups.get(invitation.inviterId);
      if (!group) {
        group = { inviter: invitation.inviter, registeredCount: 0, cancelledCount: 0,
          rewardedCount: 0, awardedPoints: 0, registrations: [] };
        groups.set(invitation.inviterId, group);
      }
      // 积分是已发生的账务记录，取消报名仍保留历史发放额。
      if (invitation.rewardPointsAwarded > 0) {
        group.rewardedCount++;
        group.awardedPoints += invitation.rewardPointsAwarded;
      }
      if (seen.has(userId) || invitation.inviterId === userId) continue;
      seen.add(userId);
      const registration = registrationByUser.get(userId);
      if (!registration) continue;
      if (registration.status === 'cancelled') group.cancelledCount++;
      else group.registeredCount++;
      group.registrations.push({
        userId, name: registration.user.name, email: registration.user.email,
        status: registration.status,
        registeredAt: registration.registeredAt,
      });
    }
    return [...groups.values()].sort((a, b) =>
      b.registeredCount - a.registeredCount || a.inviter.id.localeCompare(b.inviter.id));
  }

  async revokeInvitation(
    hackathonId: string,
    invitationId: string,
    userId: string,
    isAdmin: boolean,
  ) {
    return this.prisma.$transaction(async (db) => {
      await db.$queryRaw`SELECT id FROM hackathons WHERE id = ${hackathonId} FOR UPDATE`;
      const invitation = await db.hackathonInvitation.findFirst({
        where: { id: invitationId, hackathonId },
      });
      if (!invitation) {
        throw new NotFoundException('邀请记录不存在');
      }
      if (!isAdmin && invitation.inviterId !== userId) {
        throw new ForbiddenException('无权撤销该邀请');
      }
      if (invitation.status === 'accepted') {
        throw new BadRequestException('已接受的邀请用于报名归因，无法撤销');
      }
      const updated = await db.hackathonInvitation.update({
        where: { id: invitationId },
        data: { status: 'revoked' },
        include: isAdmin ? this.invitationInclude : this.inviterOnlyInclude,
      });
      await this.auditLog.log({
        userId,
        action: 'HACKATHON_INVITATION_REVOKE',
        entity: 'hackathon_invitation',
        entityId: invitationId,
        details: { hackathonId, inviterId: invitation.inviterId, byAdmin: isAdmin },
      });
      return this.sanitizeInvitation(updated, isAdmin);
    });
  }

  async getInvitationByToken(token: string) {
    const invitation = await this.prisma.hackathonInvitation.findUnique({
      where: { token },
      include: {
        hackathon: {
          select: {
            id: true,
            title: true,
            tagline: true,
            status: true,
            startDate: true,
            endDate: true,
            location: true,
            bannerUrl: true,
            portraitBannerUrl: true,
            allowInvitations: true,
            published: true,
            inviteRewardEnabled: true,
            inviteRewardPoints: true,
            inviteRewardText: true,
          },
        },
        inviter: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });
    if (!invitation || invitation.status === 'revoked' || !invitation.hackathon.allowInvitations ||
        invitation.hackathon.published === false) {
      throw new NotFoundException('邀请链接无效或已关闭邀请');
    }
    return {
      id: invitation.id,
      token: invitation.token,
      status: invitation.status,
      message: invitation.message,
      inviteeName: invitation.inviteeName,
      createdAt: invitation.createdAt,
      // 状态口径与列表/详情统一：数据库里存的是「上次手动设置的值」，
      // 活动过期后没人去改就会一直停在 active/upcoming（实测邀请预览与详情页显示不一致）。
      hackathon: {
        ...invitation.hackathon,
        status: this.effectiveStatus(invitation.hackathon, new Date()),
      },
      inviter: invitation.inviter,
    };
  }

  /**
   * 我收到的邀请。
   *
   * 口径变更（原先永远返回空）：创建邀请的 DTO 只能填附言，生成的都是「受邀人字段为 NULL」
   * 的通用链接，所以按 `status='pending' AND (inviteeUserId=我 OR inviteeEmail=我)` 查永远是 []。
   * 现在改成「与我相关」：
   * - 已接受：我通过邀请报名的活动（acceptMatchingInvitationsLocked 会写 inviteeUserId=我），
   *   接受后不再从列表消失；
   * - 待接受：显式指定了我（账号或邮箱）的邀请，将来支持指定受邀人时直接可用。
   */
  async listMyReceivedInvitations(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!user) return [];

    const email = user.email.toLowerCase();
    const now = new Date();
    const invitations = await this.prisma.hackathonInvitation.findMany({
      where: {
        inviterId: { not: userId },
        hackathon: { status: { not: HackathonStatus.cancelled }, allowInvitations: true, published: true },
        OR: [
          { status: 'accepted', inviteeUserId: userId },
          { status: 'pending', OR: [{ inviteeUserId: userId }, { inviteeEmail: email }] },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        hackathon: {
          select: {
            id: true,
            title: true,
            tagline: true,
            status: true,
            startDate: true,
            endDate: true,
            location: true,
            bannerUrl: true,
            portraitBannerUrl: true,
          },
        },
        inviter: {
          select: { id: true, name: true, avatarUrl: true },
        },
      },
    });

    // 状态口径与列表/详情统一
    return invitations.map((invitation) => ({
      ...invitation,
      hackathon: {
        ...invitation.hackathon,
        status: this.effectiveStatus(invitation.hackathon, now),
      },
    }));
  }

  /**
   * 我报名的黑客松 —— 「我的学习」页与个人中心的「我的黑客松」区块用。
   *
   * 口径说明:
   * - 只返回有效报名。取消报名落库写的是 `status='cancelled'`
   *   (cancelRegistration 里 tx.hackathonRegistration.update data:{status:'cancelled'}),
   *   软删 `deletedAt` 是另一条路径留下的, 两者都要排除。
   * - 排序按报名时间倒序(与「我收到的邀请」一致), 前端不再二次排序。
   * - hackathon.status 过一遍 effectiveStatus(), 与列表页/详情页口径保持一致。
   */
  async listMyRegistrations(userId: string) {
    const registrations = await this.prisma.hackathonRegistration.findMany({
      where: {
        userId,
        status: { not: 'cancelled' },
        deletedAt: null,
      },
      orderBy: { registeredAt: 'desc' },
      include: {
        hackathon: {
          select: {
            id: true,
            title: true,
            tagline: true,
            status: true,
            channel: true,
            startDate: true,
            endDate: true,
            location: true,
            bannerUrl: true,
            portraitBannerUrl: true,
            registrationFields: true,
            eventFormat: true,
            submissionConfig: true,
            submissionDeadline: true,
            submissions: { where: { userId, deletedAt: null }, select: { status: true } },
          },
        },
      },
    });

    const now = new Date();
    return registrations.map((registration) => {
      const { submissions, ...event } = registration.hackathon;
      const submissionState = submissions.some(item => item.status !== 'draft')
        ? 'submitted' : submissions.length ? 'draft' : 'none';
      return {
        submissionState,
        id: registration.id,
        hackathonId: registration.hackathonId,
        status: registration.status,
        registeredAt: registration.registeredAt,
        checkedInAt: registration.checkedInAt,
        answers: registration.answers,
        formSnapshot: registration.formSnapshot,
        reviewStatus: registration.reviewStatus,
        reviewNote: registration.reviewNote,
        reviewedAt: registration.reviewedAt,
        hackathon: {
          ...event,
          status: this.effectiveStatus(registration.hackathon, now),
        },
      };
    });
  }

  /**
   * 导出报名名单 CSV。
   * 列 = 基础信息 + 每个报名字段的答案; 邀请人一列标明是谁分享带来的报名。
   * 带 UTF-8 BOM, Excel / WPS 直接打开中文不乱码。
   */
  /**
   * 报名名单 CSV。
   *
   * 改进（原先永远全量、状态列是英文原值、没有签到时间、联系方式混在答案列里）：
   * - 支持按当前筛选（状态 / 关键词）导出，与后台列表看到的保持一致；
   * - 状态列中文化；
   * - 补签到时间与审核状态；
   * - 联系方式类题目单独成列（registrationContactKind 识别），不再埋在答案列。
   */
  async exportRegistrationsCsv(hackathonId: string, query: ListRegistrationsDto = {}) {
    const hackathon = await this.ensureExists(hackathonId);
    const fields = (hackathon.registrationFields ?? []) as unknown as HackathonFormFieldDto[];

    const where = await this.registrationWhere(hackathonId, query);
    const registrations = await this.prisma.hackathonRegistration.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: [{ registeredAt: 'desc' }, { id: 'asc' }],
    });

    const fieldById = new Map(fields.map((field) => [field.id, field]));
    for (const registration of registrations) {
      const saved = registration.formSnapshot;
      const snapshot = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved.fields : saved;
      if (!Array.isArray(snapshot)) continue;
      for (const field of snapshot as unknown as HackathonFormFieldDto[]) {
        if (field?.id && !fieldById.has(field.id)) fieldById.set(field.id, field);
      }
    }
    const exportFields = [...fieldById.values()];
    const inviteeIds = registrations.map((item) => item.userId);
    const acceptedInvitations = inviteeIds.length
      ? ((await this.prisma.hackathonInvitation.findMany({
          where: { hackathonId, status: 'accepted', inviteeUserId: { in: inviteeIds } },
          select: { inviteeUserId: true, inviter: { select: { id: true, name: true } } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        })) ?? [])
      : [];
    const inviterByInvitee = new Map<string, { id: string; name: string }>();
    for (const invitation of acceptedInvitations) {
      if (invitation.inviteeUserId && !inviterByInvitee.has(invitation.inviteeUserId)) {
        inviterByInvitee.set(invitation.inviteeUserId, invitation.inviter);
      }
    }

    // 联系方式类题目单独成列，其余答案仍按题目顺序跟在后面
    const contactFields = exportFields.filter((field) => registrationContactKind(field));
    const answerFields = exportFields.filter((field) => !registrationContactKind(field));

    // 表头重名会让 Excel 里分不清哪列是账号、哪列是表单答案
    // （实测「测试黑客松」导出里出现两个「姓名」列）。系统列改成「账号姓名/账号邮箱」，
    // 表单列若仍与已有表头重名则补「（表单）」。
    const header: string[] = [
      '报名人ID',
      '账号姓名',
      '账号邮箱',
      '报名状态',
      '签到时间',
      '邀请人ID',
      '邀请人',
      '报名时间',
    ];
    const seenHeaders = new Set(header);
    const uniqueHeader = (label: string) => {
      let candidate = label;
      let suffix = 2;
      while (seenHeaders.has(candidate)) {
        candidate = `${label}（表单${suffix > 2 ? suffix : ''}）`;
        suffix += 1;
      }
      seenHeaders.add(candidate);
      return candidate;
    };
    const contactHeaders = contactFields.map((field) => uniqueHeader(`联系方式（${field.label || field.id}）`));
    const answerHeaders = answerFields.map((field) => uniqueHeader(field.label || field.id));

    header.push(...contactHeaders, ...answerHeaders);
    const rows = registrations.map((registration) => {
      const answers = Array.isArray(registration.answers)
        ? Object.fromEntries(registration.answers.flatMap(item =>
            item && typeof item === 'object' && !Array.isArray(item) && typeof item.fieldId === 'string'
              ? [[item.fieldId, item.value]] : []))
        : (registration.answers ?? {}) as Record<string, unknown>;
      return [
        registration.userId,
        registration.user?.name ?? '',
        registration.user?.email ?? '',
        REGISTRATION_STATUS_LABELS[registration.status] ?? registration.status,
        registration.checkedInAt ? new Date(registration.checkedInAt).toLocaleString('zh-CN') : '',
        inviterByInvitee.get(registration.userId)?.id ?? '',
        inviterByInvitee.get(registration.userId)?.name ?? '直接报名',
        new Date(registration.registeredAt).toLocaleString('zh-CN'),
        ...contactFields.map((field) => formatAnswerCell(answers[field.id])),
        ...answerFields.map((field) => formatAnswerCell(answers[field.id])),
      ];
    });

    return csvDocument(header, rows);
  }

  private async acceptMatchingInvitationsLocked(
    userId: string,
    hackathonId: string,
    hackathonTitle: string,
    inviteToken: string | undefined,
    db: Prisma.TransactionClient,
    afterCommit: Array<() => Promise<void>>,
  ): Promise<AttributionOutcome> {
    if (!db.hackathonInvitation?.findMany || !db.user?.findUnique) {
      return 'disabled';
    }

    try {
      const hackathonConfig = await db.hackathon.findUnique({
        where: { id: hackathonId },
        select: {
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: true,
          inviteRewardMaxCount: true,
        },
      });
      if (!hackathonConfig?.allowInvitations) return 'disabled';

      const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true, email: true },
      });
      if (!user) return 'no_match';

      const priorAttribution = await db.hackathonInvitation.findFirst({
        where: { hackathonId, inviteeUserId: userId, status: 'accepted' },
      });
      if (priorAttribution) return 'already_attributed';

      const userEmail = user.email.toLowerCase();
      const orClauses: Prisma.HackathonInvitationWhereInput[] = [
        { inviteeUserId: userId },
        { inviteeEmail: userEmail },
      ];
      if (inviteToken?.trim()) {
        orClauses.push({ token: inviteToken.trim() });
      }

      const matches = await db.hackathonInvitation.findMany({
        where: {
          hackathonId,
          status: 'pending',
          inviterId: { not: userId },
          OR: orClauses,
        },
      });
      if (!matches.length) return 'no_match';

      const acceptedRecordByInviter = new Map<string, string>();
      const acceptedAt = new Date();

      const eligibleMatches = matches.filter((inv) =>
        (inv.inviteeUserId == null || inv.inviteeUserId === userId) &&
        (inv.inviteeEmail == null || inv.inviteeEmail.toLowerCase() === userEmail));
      const selected = eligibleMatches.find((inv) => inv.token === inviteToken?.trim())
        ?? eligibleMatches.sort((a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime() ||
          a.id.localeCompare(b.id))[0];
      for (const inv of selected ? [selected] : []) {
        if (inv.inviteeUserId != null && inv.inviteeUserId !== userId) {
          continue;
        }
        if (inv.inviteeEmail != null) {
          if (inv.inviteeEmail.toLowerCase() !== userEmail) {
            continue;
          }
          const updated = await db.hackathonInvitation.update({
            where: { id: inv.id },
            data: {
              status: 'accepted',
              acceptedAt,
              inviteeUserId: userId,
            },
          });
          if (!acceptedRecordByInviter.has(inv.inviterId)) {
            acceptedRecordByInviter.set(inv.inviterId, updated?.id ?? inv.id);
          }
        } else {
          // 通用分享链接保持可复用，为每位通过链接报名成功的受邀者写入一条已接受记录
          const existingAccepted = await db.hackathonInvitation.findFirst({
            where: {
              hackathonId,
              inviterId: inv.inviterId,
              inviteeUserId: userId,
              status: 'accepted',
            },
          });
          if (!existingAccepted) {
            const created = await db.hackathonInvitation.create({
              data: {
                hackathonId,
                inviterId: inv.inviterId,
                inviteeEmail: userEmail,
                inviteeName: user.name,
                inviteeUserId: userId,
                token: randomBytes(16).toString('base64url'),
                message: inv.message,
                status: 'accepted',
                acceptedAt,
              },
            });
            if (!acceptedRecordByInviter.has(inv.inviterId)) {
              acceptedRecordByInviter.set(inv.inviterId, created.id);
            }
          }
        }
      }

      for (const [inviterId, recordId] of acceptedRecordByInviter.entries()) {
        let awardedPoints = 0;
        if (hackathonConfig.inviteRewardEnabled && (hackathonConfig.inviteRewardPoints ?? 0) > 0) {
          const alreadyRewarded = await db.hackathonInvitation.findFirst({
            where: { hackathonId, inviterId, inviteeUserId: userId, rewardPointsAwarded: { gt: 0 } },
          });
          const maxCount = hackathonConfig.inviteRewardMaxCount ?? 0;
          const rewardedCount = !alreadyRewarded && maxCount > 0
            ? await db.hackathonInvitation.count({
                where: { hackathonId, inviterId, rewardPointsAwarded: { gt: 0 } },
              })
            : 0;
          if (!alreadyRewarded && (maxCount <= 0 || rewardedCount < maxCount)) {
            if (!this.points) throw new Error('邀请积分服务不可用');
            const transaction = await this.points.award(
              inviterId, hackathonConfig.inviteRewardPoints,
              `邀请好友报名黑客松「${hackathonTitle}」`, 'hackathon_invite', recordId, db,
            );
            if (transaction) {
              awardedPoints = hackathonConfig.inviteRewardPoints;
              await db.hackathonInvitation.update({
                where: { id: recordId },
                data: { rewardPointsAwarded: awardedPoints, rewardedAt: acceptedAt },
              });
            }
          }
        }
        afterCommit.push(async () => {
          try {
            await this.notifications?.create({
              userId: inviterId,
              type: 'hackathon',
              title: '黑客松邀请已被接受',
              body: `${user.name} 已通过你的邀请报名「${hackathonTitle}」${awardedPoints > 0 ? `，已为你发放 +${awardedPoints} 积分奖励！` : ''}`,
              linkUrl: `/hackathons/${hackathonId}`,
            });
          } catch (err) {
            this.logger.warn(`发送邀请接受通知失败: ${(err as Error).message}`);
          }
        });
      }

      return acceptedRecordByInviter.size > 0 ? 'attributed' : 'no_match';
    } catch (err) {
      throw err;
    }
  }
}
