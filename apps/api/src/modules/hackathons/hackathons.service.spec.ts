import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HackathonsService } from './hackathons.service';
import { CreateSubmissionDto, UpdateSubmissionDto, ListSubmissionsDto } from './hackathons.dto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { HackathonChannel, HackathonStatus, Prisma, ReviewStatus, SubmissionStatus, UserRole } from '@prisma/client';
import { NotificationService } from '../notification/notification.service';
import { UploadsService } from '../uploads/uploads.service';
import { PointsService } from '../points/points.service';
import { CertificatesService } from '../certificates/certificates.service';

// Mock PrismaService. hackathons.service hits many tables; we lazy-add the
// ones we use as we go. For $transaction, we mirror orders.spec:
// run the callback against the same mockPrisma so conditional paths can run.
const mockPrisma: any = {
  hackathon: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  hackathonRegistration: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  submission: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  announcement: {
    update: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  judge: {
    findFirst: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
    updateMany: jest.fn(),
  },
  certificate: {
    findUnique: jest.fn(),
  },
  hackathonInvitation: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $queryRawUnsafe: jest.fn(),
};
mockPrisma.$queryRaw = jest.fn().mockResolvedValue([]);
mockPrisma.$transaction = jest.fn(async (cb: (tx: any) => any) => cb(mockPrisma));

const mockAuditLog: any = {
  log: jest.fn().mockResolvedValue({ id: 'audit-1' }),
};

const mockNotifications: any = { create: jest.fn() };
const mockPoints: any = { award: jest.fn(), revoke: jest.fn() };
const mockCertificates: any = {
  issueCertificate: jest.fn(),
};
const mockUploads: any = {
  getRegistrationAttachmentUrl: jest.fn(),
  getSubmissionAttachmentUrl: jest.fn(),
  verifyPrivateAttachment: jest.fn(async (_scope: string, _h: string, userId: string, meta: any) => ({
    ...meta,
    uploadedBy: userId,
  })),
};

describe('HackathonsService', () => {
  let service: HackathonsService;

  it('limits announcement edits to the requested hackathon and keeps Markdown', async () => {
    service = await buildService();
    const data = { title: '更正', content: '## 赛程\n![图](/images/test.png)', isPinned: true };
    mockPrisma.announcement.update.mockResolvedValueOnce({ id: 'a1', ...data });
    await service.updateAnnouncement('h1', 'a1', data, 'admin');
    expect(mockPrisma.announcement.update).toHaveBeenCalledWith({ where: {id: 'a1', hackathonId:'h1'}, data });
  });

  it('hides unpublished announcements from non-admin readers', async () => {
    service = await buildService();
    mockPrisma.hackathon.findUnique.mockResolvedValue({published: false});
    await expect(service.getAnnouncements('h1')).rejects.toThrow(NotFoundException);
    mockPrisma.announcement.findMany.mockResolvedValueOnce([]);
    await expect(service.getAnnouncements('h1', true)).resolves.toEqual([]);
  });


  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.hackathon.findUnique.mockReset();
    mockPrisma.hackathon.findMany.mockReset();
    mockPrisma.hackathon.create.mockReset();
    mockPrisma.hackathon.update.mockReset();
    mockPrisma.hackathon.delete.mockReset();
    mockPrisma.hackathonRegistration.findUnique.mockReset();
    mockPrisma.hackathonRegistration.findFirst.mockReset();
    mockPrisma.hackathonRegistration.findMany.mockReset();
    mockPrisma.hackathonRegistration.count.mockReset();
    mockPrisma.hackathonRegistration.create.mockReset();
    mockPrisma.hackathonRegistration.update.mockReset();
    mockPrisma.hackathonRegistration.updateMany.mockReset();
    mockPrisma.submission.findMany.mockReset();
    mockPrisma.submission.findFirst.mockReset();
    mockPrisma.submission.count.mockReset();
    mockPrisma.submission.create.mockReset();
    mockPrisma.submission.update.mockReset();
    mockPrisma.announcement.findMany.mockReset();
    mockPrisma.announcement.create.mockReset();
    mockPrisma.user.findUnique.mockReset();
    mockPrisma.certificate.findUnique.mockReset();
    mockPrisma.certificate.findUnique.mockResolvedValue(null);
    mockPrisma.hackathonInvitation.findFirst.mockReset();
    mockPrisma.hackathonInvitation.findMany.mockReset();
    mockPrisma.hackathonInvitation.findUnique.mockReset();
    mockPrisma.hackathonInvitation.count.mockReset();
    mockPrisma.hackathonInvitation.create.mockReset();
    mockPrisma.hackathonInvitation.update.mockReset();
    mockAuditLog.log.mockClear();
    mockNotifications.create.mockReset();
    mockNotifications.create.mockResolvedValue({ id: 'n1' });
    mockPoints.award.mockReset();
    mockPoints.award.mockResolvedValue({ id: 'pt-1' });
    mockUploads.getRegistrationAttachmentUrl.mockReset();
    mockUploads.getSubmissionAttachmentUrl.mockReset();
    mockUploads.verifyPrivateAttachment.mockReset();
    mockUploads.verifyPrivateAttachment.mockImplementation(
      async (_scope: string, _h: string, userId: string, meta: any) => ({ ...meta, uploadedBy: userId }),
    );
    mockPrisma.judge.findFirst.mockReset();
    mockPrisma.judge.findFirst.mockResolvedValue({ id: 'judge-1' });
    mockCertificates.issueCertificate.mockReset();
    mockCertificates.issueCertificate.mockResolvedValue({ id: 'cert-1', revokedAt: null });
    mockPrisma.$queryRawUnsafe.mockReset();
    mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
  });

  async function buildService(): Promise<HackathonsService> {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        HackathonsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditLogService, useValue: mockAuditLog },
        { provide: NotificationService, useValue: mockNotifications },
        { provide: UploadsService, useValue: mockUploads },
        { provide: PointsService, useValue: mockPoints },
        { provide: CertificatesService, useValue: mockCertificates },
      ],
    }).compile();
    return module.get<HackathonsService>(HackathonsService);
  }

  describe('后台检索与下载', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
    });

    it('管理员能检索第 100 场之后的活动，公开列表不使用后台分页', async () => {
      mockPrisma.hackathon.findMany.mockResolvedValue([]);
      await service.findAll({ adminPage: 6, search: '创新', includeUnpublished: true });
      expect(mockPrisma.hackathon.findMany).toHaveBeenCalledWith(expect.objectContaining({
        skip: 100, take: 21, where: { OR: expect.arrayContaining([{ title: { contains: '创新' } }]) },
      }));
      await service.findAll({ adminPage: 6 });
      expect(mockPrisma.hackathon.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
        take: 100, where: expect.objectContaining({ published: true }),
      }));
    });

    it('作品导出沿用列表条件且跨页，保护危险单元格，不带提取码和附件', async () => {
      const query = { search: ' 小陈 ', status: SubmissionStatus.winner, page: 2, limit: 20 };
      mockPrisma.submission.count.mockResolvedValue(23);
      mockPrisma.submission.findMany.mockResolvedValue([{
        id: 's1', title: '  =1+1', user: { name: '小陈', email: 'chen@example.test' },
        feedback: '引号"与,逗号', score: 0, status: 'winner', materialsAccessCode: 'secret-code',
        attachments: [{ key: 'private-key' }], submittedAt: new Date('2026-01-01T04:00:00Z'),
      }]);
      const page = await service.listSubmissions('h1', query);
      expect(page).toMatchObject({ total: 23, page: 2, items: [{ score: 0 }] });
      const csv = await service.exportSubmissionsCsv('h1', query);
      const [[list], [download]] = mockPrisma.submission.findMany.mock.calls;
      expect(list).toMatchObject({ skip: 20, take: 20, where: {
        hackathonId: 'h1', deletedAt: null, status: 'winner',
        OR: [{title:{contains:'小陈'}},{user:{name:{contains:'小陈'}}},{user:{email:{contains:'小陈'}}}],
      } });
      expect(download.where).toEqual(list.where);
      expect(download.orderBy).toEqual(list.orderBy);
      expect(download).not.toHaveProperty('take');
      expect(download).not.toHaveProperty('skip');
      expect(download.select).not.toHaveProperty('materialsAccessCode');
      expect(download.select).not.toHaveProperty('attachments');
      expect(csv).toContain('"\'  =1+1"');
      expect(csv).toContain('"获奖","0","引号""与,逗号"');
      expect(csv).toContain('12:00:00');
      expect(csv).not.toMatch(/secret-code|private-key/);
    });

    it('拒绝无效作品条件和超限分页', async () => {
      const dto = plainToInstance(ListSubmissionsDto, { page: '0', limit: '101', status: 'active' });
      expect((await validate(dto)).map(e => e.property).sort()).toEqual(['limit', 'page', 'status']);
    });

    it('历史对象快照和数组答案可下载，报名筛选条件与列表相同', async () => {
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([{
        userId: 'u', status: 'checked_in', registeredAt: new Date(),
        formSnapshot: { fields: [{ id: 'old', label: '原赛道', type: 'text' }] },
        answers: [{ fieldId: 'old', value: '硬件组' }],
      }]);
      const query = { status: 'active' as const, search: '硬件组' };
      await service.listRegistrations('h1', query);
      const csv = await service.exportRegistrationsCsv('h1', query);
      const calls = mockPrisma.hackathonRegistration.findMany.mock.calls;
      expect(calls[0][0].where).toEqual(calls[1][0].where);
      expect(csv).toContain('原赛道');
      expect(csv).toContain('硬件组');
    });

    it('不能保存重复或空白选项', async () => {
      for (const options of [['A', ' A'], [' ']]) {
        await expect(service.update('h1', { registrationFields: [
          { id: 'group', label: '赛道', type: 'select', required: false, options },
        ] })).rejects.toThrow(/选项/);
      }
    });
  });

  describe('findAll', () => {
    it('应根据日期修正未及时推进的 upcoming/active 状态并正确筛选', async () => {
      service = await buildService();
      const now = Date.now();
      const base = {
        title: 'Hackathon',
        registrations: [],
      };
      mockPrisma.hackathon.findMany.mockResolvedValue([
        {
          ...base,
          id: 'future',
          status: HackathonStatus.active,
          startDate: new Date(now + 86_400_000),
          endDate: new Date(now + 172_800_000),
        },
        {
          ...base,
          id: 'running',
          status: HackathonStatus.upcoming,
          startDate: new Date(now - 86_400_000),
          endDate: new Date(now + 86_400_000),
        },
        {
          ...base,
          id: 'ended',
          status: HackathonStatus.active,
          startDate: new Date(now - 172_800_000),
          endDate: new Date(now - 86_400_000),
        },
      ]);

      const result = await service.findAll({ status: HackathonStatus.active });

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: 'running', status: HackathonStatus.active });
      // 公开口径：默认只出「已发布 + 未取消」，过滤下推到 SQL 而不是靠前端筛
      expect(mockPrisma.hackathon.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { published: true, status: { not: HackathonStatus.cancelled } },
        }),
      );
    });

    it('includeUnpublished=true（后台）不加发布/取消过滤', async () => {
      service = await buildService();
      mockPrisma.hackathon.findMany.mockResolvedValue([]);

      await service.findAll({ includeUnpublished: true });

      expect(mockPrisma.hackathon.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  describe('findOne', () => {
    it('已下架活动对外一律 404', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        published: false,
        startDate: new Date(Date.now() - 1000),
        endDate: new Date(Date.now() + 86_400_000),
      });

      await expect(service.findOne('h1')).rejects.toThrow(NotFoundException);
    });

    it('后台传 includeUnpublished 时已下架活动可见', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        published: false,
        startDate: new Date(Date.now() - 1000),
        endDate: new Date(Date.now() + 86_400_000),
      });

      await expect(service.findOne('h1', undefined, true)).resolves.toMatchObject({
        id: 'h1',
        published: false,
      });
    });
  });

  // ============================================================
  // create
  // ============================================================
  describe('create', () => {
    it('允许报名截止时间在活动开始之后、结束之前（活动期间可持续报名）', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({ id: 'h1' });

      await expect(
        service.create(
          {
            title: 'AI Hack 2026',
            description: 'desc',
            startDate: '2026-08-01T00:00:00.000Z',
            endDate: '2026-08-15T00:00:00.000Z',
            registerDeadline: '2026-08-10T00:00:00.000Z',
          } as any,
          'organizer-1',
        ),
      ).resolves.toMatchObject({ id: 'h1' });
    });

    it('报名截止时间晚于活动结束时间应报 400', async () => {
      service = await buildService();

      await expect(
        service.create(
          {
            title: 'AI Hack 2026',
            description: 'desc',
            startDate: '2026-08-01T00:00:00.000Z',
            endDate: '2026-08-15T00:00:00.000Z',
            registerDeadline: '2026-08-16T00:00:00.000Z',
          } as any,
          'organizer-1',
        ),
      ).rejects.toThrow('报名截止时间不能晚于活动结束时间');
      expect(mockPrisma.hackathon.create).not.toHaveBeenCalled();
    });

    it('应创建黑客松 + 默认 upcoming status', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.upcoming,
      });

      const result = await service.create(
        {
          title: 'AI Hack 2026',
          description: 'desc',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
        } as any,
        'organizer-1',
      );

      expect(result).toMatchObject({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.upcoming,
      });
      expect(mockPrisma.hackathon.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            title: 'AI Hack 2026',
            organizerId: 'organizer-1',
            status: HackathonStatus.upcoming,
          }),
        }),
      );
      // 审计日志
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'HACKATHON_CREATE',
          entity: 'hackathon',
          entityId: 'h1',
        }),
      );
    });

    it('应支持传入 channel=partner，未传入时不写该字段（由数据库默认 open）', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({ id: 'h2', title: 'Partner Hack' });

      await service.create(
        {
          title: 'Partner Hack',
          description: 'desc',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
          channel: HackathonChannel.partner,
        } as any,
        'organizer-1',
      );

      expect(mockPrisma.hackathon.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ channel: HackathonChannel.partner }),
        }),
      );

      mockPrisma.hackathon.create.mockClear();
      await service.create(
        {
          title: 'Open Hack',
          description: 'desc',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
        } as any,
        'organizer-1',
      );
      const callData = mockPrisma.hackathon.create.mock.calls[0][0].data;
      expect(callData).not.toHaveProperty('channel');
    });

    it('应持久化并修剪 tagline 与 portraitBannerUrl，空白或未提供时存为 null', async () => {
      service = await buildService();
      mockPrisma.hackathon.create.mockResolvedValue({
        id: 'h2',
        title: 'Poster Hack',
        tagline: '48 小时创造 AI Agent',
        portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
      });

      const result = await service.create(
        {
          title: 'Poster Hack',
          tagline: '  48 小时创造 AI Agent  ',
          description: 'desc',
          portraitBannerUrl: '  /images/hackathons/poster-agent-portrait.png  ',
          startDate: '2026-08-01T00:00:00.000Z',
          endDate: '2026-08-15T00:00:00.000Z',
        } as any,
        'organizer-1',
      );

      expect(result).toMatchObject({
        tagline: '48 小时创造 AI Agent',
        portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
      });
      expect(mockPrisma.hackathon.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: '48 小时创造 AI Agent',
            portraitBannerUrl: '/images/hackathons/poster-agent-portrait.png',
          }),
        }),
      );
    });
  });

  // ============================================================
  // update
  // ============================================================
  describe('update', () => {
    it('应支持更新并在传入空字符串或 null 时将 tagline 与 portraitBannerUrl 清空为 null', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
      });
      mockPrisma.hackathon.update
        .mockResolvedValueOnce({
          id: 'h1',
          tagline: '新标语',
          portraitBannerUrl: 'https://cdn.example.com/portrait.png',
        })
        .mockResolvedValueOnce({
          id: 'h1',
          tagline: null,
          portraitBannerUrl: null,
        });

      const updated = await service.update('h1', {
        tagline: '  新标语  ',
        portraitBannerUrl: '  https://cdn.example.com/portrait.png  ',
      });
      expect(updated).toMatchObject({
        tagline: '新标语',
        portraitBannerUrl: 'https://cdn.example.com/portrait.png',
      });
      expect(mockPrisma.hackathon.update).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: '新标语',
            portraitBannerUrl: 'https://cdn.example.com/portrait.png',
          }),
        }),
      );

      const cleared = await service.update('h1', {
        tagline: '',
        portraitBannerUrl: null,
      });
      expect(cleared).toMatchObject({
        tagline: null,
        portraitBannerUrl: null,
      });
      expect(mockPrisma.hackathon.update).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({
            tagline: null,
            portraitBannerUrl: null,
          }),
        }),
      );
    });

    // P1-2: 活动被取消时, 所有报名的审核结论必须作废
    it('活动状态变为 cancelled 时应重置所有报名的审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.active,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.cancelled });
      mockPrisma.hackathonRegistration.updateMany.mockResolvedValue({ count: 3 });

      await service.update('h1', { status: HackathonStatus.cancelled });

      expect(mockPrisma.hackathonRegistration.updateMany).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', deletedAt: null },
        data: {
          reviewStatus: ReviewStatus.approved,
          reviewNote: null,
          reviewedAt: expect.any(Date),
          reviewedById: null,
        },
      });
    });

    it('活动重新开放报名(从 cancelled 恢复)时同样重置审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.cancelled,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.active });
      mockPrisma.hackathonRegistration.updateMany.mockResolvedValue({ count: 2 });

      await service.update('h1', { status: HackathonStatus.active });

      expect(mockPrisma.hackathonRegistration.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ reviewStatus: ReviewStatus.approved }),
        }),
      );
    });

    it('与取消/重开无关的状态变更不重置审核状态', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack 2026',
        status: HackathonStatus.active,
        startDate: new Date('2026-08-01T00:00:00.000Z'),
        endDate: new Date('2026-08-15T00:00:00.000Z'),
        registerDeadline: null,
        submissionDeadline: null,
      });
      mockPrisma.hackathon.update.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });

      await service.update('h1', { status: HackathonStatus.judging });

      expect(mockPrisma.hackathonRegistration.updateMany).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // delete — 报名数据保全守卫
  // ============================================================
  describe('delete', () => {
    it('报名记录即使已取消也应阻断删除(外键 Cascade 会连同答案快照一起清空)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(1);
      mockPrisma.submission.count.mockResolvedValue(0);

      await expect(service.delete('h1')).rejects.toThrow(/报名记录/);
      expect(mockPrisma.hackathon.delete).not.toHaveBeenCalled();
      // 关键: 查询不能带 status 过滤, 否则已取消的报名会被漏掉
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1' },
      });
    });

    it('没有任何报名/作品时应允许删除', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);
      mockPrisma.submission.count.mockResolvedValue(0);
      mockPrisma.hackathon.delete.mockResolvedValue({ id: 'h1' });

      await service.delete('h1');

      expect(mockPrisma.hackathon.delete).toHaveBeenCalledWith({ where: { id: 'h1' } });
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'HACKATHON_DELETE', entityId: 'h1' }),
      );
    });

    it('存在作品时应拒绝删除', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);
      mockPrisma.submission.count.mockResolvedValue(1);

      await expect(service.delete('h1')).rejects.toThrow(/不能删除/);
      expect(mockPrisma.hackathon.delete).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // register — 状态机核心
  // ============================================================
  describe('register', () => {
    const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    it('首次报名应 create + 返 registration', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'r1',
        hackathonId: 'h1',
        userId: 'u1',
        status: 'registered',
      });

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r1', status: 'registered' });
      expect(mockPrisma.hackathonRegistration.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          hackathonId: 'h1',
          userId: 'u1',
          status: 'registered',
          reviewStatus: ReviewStatus.approved,
          answers: {},
        }),
      });
    });

    it('报名成功后应把用户幂等标记为黑客松报名用户', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'r1',
        hackathonId: 'h1',
        userId: 'u1',
        status: 'registered',
      });

      await service.register('u1', 'h1');

      // 幂等 UPDATE: 仅当标记仍为 false 时才置 1
      expect(mockPrisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 'u1', isHackathonParticipant: false },
        data: { isHackathonParticipant: true },
      });
    });

    it('重复报名 (status=registered) 应幂等返现有记录, 不重复 create', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      const existing = { id: 'r-existing', status: 'registered' };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1');

      // 没带推荐码时 inviteNotice 为 null（register 现在固定多带这个提示字段）
      expect(result).toMatchObject(existing);
      expect(result.inviteNotice).toBeNull();
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('已取消再报名恢复有效，记录重报时间并清除上次签到', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r-old',
        status: 'cancelled',
        answers: {},
        formSnapshot: [],
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
      });

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r-old', status: 'registered' });
      const updateArg = mockPrisma.hackathonRegistration.update.mock.calls[0][0];
      expect(updateArg.data.status).toBe('registered');
      // 报名不设人工审核: 重报后直接 approved
      expect(updateArg.data.reviewStatus).toBe(ReviewStatus.approved);
      expect(updateArg.data.reviewedAt).toBeInstanceOf(Date);
      expect(updateArg.data.reviewedById).toBeNull();
      expect(updateArg.data.lastRejoinedAt).toBeInstanceOf(Date);
      expect(updateArg.data.checkedInAt).toBeNull();
      expect(updateArg.data.registeredAt).toBeUndefined();
      expect(updateArg.data.deletedAt).toBeNull();
    });

    it('内容变化的重报应重置审核状态为 approved', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: [
          { id: 'f1', label: '介绍', type: 'text', required: true },
        ],
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
        answers: { f1: '旧答案' },
        formSnapshot: [{ id: 'f1', label: '介绍', type: 'text', required: true }],
        reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r-old',
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      const result = await service.register('u1', 'h1', { f1: '新答案' });

      expect(result).toMatchObject({ reviewStatus: ReviewStatus.approved });
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            reviewStatus: ReviewStatus.approved,
            reviewNote: null,
            reviewedAt: expect.any(Date),
            reviewedById: null,
          }),
        }),
      );
    });

    it('签到后更新报名资料保留签到状态，不记作取消后重报', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, registerDeadline: null, registrationFields: [],
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'checked', status: 'checked_in', answers: { old: '旧值' }, formSnapshot: [],
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'checked', status: 'checked_in' });
      await service.register('u1', 'h1');
      const { data } = mockPrisma.hackathonRegistration.update.mock.calls[0][0];
      expect(data.status).toBe('checked_in');
      expect(data).not.toHaveProperty('checkedInAt');
      expect(data).not.toHaveProperty('lastRejoinedAt');
    });

    it('内容未变的并发重报不应覆盖审核结论 (返回原记录, 不触发 update)', async () => {
      service = await buildService();
      const answers = { f1: '同一份答案' };
      const snapshot = [{ id: 'f1', label: '介绍', type: 'text', required: true }];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const existing = {
        id: 'r-reviewed',
        status: 'registered',
        answers,
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1', answers);

      expect(result).toMatchObject(existing);
      expect(result.inviteNotice).toBeNull();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('键序不同的相同答案应视为未变, 不重置审核', async () => {
      service = await buildService();
      const snapshot = [
        { id: 'f1', label: 'A', type: 'text', required: true },
        { id: 'f2', label: 'B', type: 'text', required: true },
      ];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const existing = {
        id: 'r-ordered',
        status: 'registered',
        answers: { f1: '1', f2: '2' },
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);

      const result = await service.register('u1', 'h1', { f2: '2', f1: '1' });

      expect(result).toMatchObject(existing);
      expect(result.inviteNotice).toBeNull();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('停用的必填文件题不再阻止报名，后台不能再保存文件题', async () => {
      service = await buildService();
      const fields = [{ id: 'resume', label: '简历', type: 'file', required: true }];
      expect(() => (service as any).validateAnswers(fields, {}, { hackathonId: 'h1', userId: 'u1' })).not.toThrow();
      expect(() => (service as any).validateFormFields(fields)).toThrow();
    });

    it('拒绝通过报名答案重新提交历史附件', async () => {
      service = await buildService();
      const snapshot = [{ id: 'f_cv', label: '简历', type: 'file', required: true }];
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
        registrationFields: snapshot,
      });
      const file = { key: 'hackathons/applications/files/h1/u1/x.pdf', name: 'x.pdf', size: 1, mimeType: 'application/pdf' };
      const existing = {
        id: 'r-stamped',
        status: 'registered',
        answers: { f_cv: { ...file, uploadedBy: 'u1' } },
        formSnapshot: snapshot,
        reviewStatus: ReviewStatus.approved,
      };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      mockUploads.verifyPrivateAttachment.mockImplementation(() => {
        throw new Error('storage unavailable');
      });

      await expect(service.register('u1', 'h1', { f_cv: file })).rejects.toThrow('报名不支持上传附件');
      expect(mockUploads.verifyPrivateAttachment).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('同一用户跨场次报名先锁用户，写冲突回滚后只审计成功的报名', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.upcoming });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create
        .mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('deadlock', { code: 'P2034', clientVersion: 'test' }))
        .mockResolvedValueOnce({ id: 'r1', userId: 'u1', status: 'registered' });
      await expect(service.register('u1', 'h1')).resolves.toMatchObject({ id: 'r1' });
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(2);
      const locks = mockPrisma.$queryRaw.mock.calls;
      expect(locks[1][0].join('?')).toMatch(/FROM users WHERE id = .* FOR UPDATE/);
      expect(locks[1][1]).toBe('u1');
      expect(mockPrisma.$queryRaw.mock.invocationCallOrder[1])
        .toBeLessThan(mockPrisma.hackathonRegistration.create.mock.invocationCallOrder[0]);
      expect(mockAuditLog.log).toHaveBeenCalledTimes(1);
    });

    it('持续写冲突最多执行三次，其他事务错误不重试', async () => {
      service = await buildService();
      const deadlock = new Prisma.PrismaClientKnownRequestError('deadlock', { code: 'P2034', clientVersion: 'test' });
      for (let i = 0; i < 3; i++) mockPrisma.$transaction.mockRejectedValueOnce(deadlock);
      await expect(service.register('u1', 'h1')).rejects.toThrow('报名请求冲突');
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(3);
      mockPrisma.$transaction.mockRejectedValueOnce(new Error('unknown commit'));
      await expect(service.register('u1', 'h1')).rejects.toThrow('unknown commit');
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(4);
      expect(mockAuditLog.log).not.toHaveBeenCalled();
    });

    it('并发首次报名撞 P2002 时返回已存在记录', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        registerDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'r-raced', status: 'registered' });
      mockPrisma.hackathonRegistration.create.mockRejectedValue(
        Object.assign(Object.create(Prisma.PrismaClientKnownRequestError.prototype), { code: 'P2002' }),
      );

      const result = await service.register('u1', 'h1');

      expect(result).toMatchObject({ id: 'r-raced' });
    });

    it('已取消的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.cancelled,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('已下架 (published=false) 的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.active,
        registerDeadline: null,
        published: false,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('评审中 (judging) 的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('已结束 (finished) 的 hackathon 应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.finished,
        registerDeadline: null,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('registerDeadline 已过应抛 ForbiddenException (报名已截止)', async () => {
      service = await buildService();
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.active,
        registerDeadline: pastDate,
      });

      await expect(service.register('u1', 'h1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('registerDeadline 未到应放行 (active 状态可报)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.active,
        registerDeadline: futureDate,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({ id: 'r1' });

      await expect(service.register('u1', 'h1')).resolves.toMatchObject({ id: 'r1' });
    });

    it('hackathon 不存在应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(null);

      await expect(service.register('u1', 'h-bad')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ============================================================
  // cancelRegistration
  // ============================================================
  describe('cancelRegistration', () => {
    it('已报名应成功取消 (status: registered → cancelled)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.hackathonRegistration.update.mockResolvedValue({
        id: 'r1',
        status: 'cancelled',
      });

      const result = await service.cancelRegistration('u1', 'h1');

      expect(result).toMatchObject({ status: 'cancelled' });
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'cancelled' },
        }),
      );
    });

    it('未报名应抛 BadRequestException (尚未报名)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('已 cancelled 状态再取消应抛 BadRequestException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'cancelled',
      });

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('已有 submitted/under_review/winner 作品时应阻止取消报名', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        status: SubmissionStatus.submitted,
      });

      await expect(service.cancelRegistration('u1', 'h1')).rejects.toThrow(
        BadRequestException,
      );
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
    });

    it('仅存在 draft 作品时应正常取消报名', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        id: 'r1',
        status: 'registered',
      });
      mockPrisma.submission.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'r1', status: 'cancelled' });

      await expect(service.cancelRegistration('u1', 'h1')).resolves.toMatchObject({ status: 'cancelled' });
      expect(mockPrisma.submission.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            hackathonId: 'h1',
            userId: 'u1',
            deletedAt: null,
          }),
        }),
      );
      expect(mockPrisma.hackathonRegistration.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: 'cancelled' },
        }),
      );
    });
  });

  // ============================================================
  // reviewRegistration
  // ============================================================
  describe('listRegistrations', () => {
    it('搜索时先按 answers JSON 文本取候选 id,再并入 OR 查询(string_contains 在 MySQL 无 path 不生效)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.$queryRawUnsafe.mockResolvedValue([{ id: 'r1' }]);
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([{ id: 'r1' }]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(1);

      const result = await service.listRegistrations('h1', { search: 'QA验收学员' });

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.stringContaining('hackathon_registrations'),
        'h1',
        '%QA验收学员%',
      );
      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { user: { name: { contains: 'QA验收学员' } } },
              { user: { email: { contains: 'QA验收学员' } } },
              { id: { in: ['r1'] } },
            ]),
          }),
        }),
      );
      expect(result).toMatchObject({ total: 1, page: 1, limit: 20 });
    });

    it('报名列表回填邀请人：被邀请的显示邀请人，直接报名为 null', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([
        { id: 'r1', userId: 'u1' },
        { id: 'r2', userId: 'u2' },
      ]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(2);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        { inviteeUserId: 'u1', inviter: { id: 'u9', name: '邀请人甲' } },
      ]);

      const result = await service.listRegistrations('h1', {});

      expect(mockPrisma.hackathonInvitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ hackathonId: 'h1', status: 'accepted' }),
        }),
      );
      expect(result.items[0]).toMatchObject({ userId: 'u1', invitedBy: { id: 'u9', name: '邀请人甲' } });
      expect(result.items[1]).toMatchObject({ userId: 'u2', invitedBy: null });
    });

    it('导出 CSV：带 BOM、表头含邀请人与报名字段答案', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hack',
        registrationFields: [
          { id: 'name', label: '姓名', type: 'text', required: true },
          { id: 'idea', label: '项目想法', type: 'textarea', required: false },
        ],
      });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([
        {
          id: 'r1',
          userId: 'u1',
          status: 'registered',
          reviewStatus: 'approved',
          reviewNote: 'ok',
          registeredAt: new Date('2026-12-01T00:00:00Z'),
          answers: { name: '张三', idea: '做个工具', old: '历史答案' },
          formSnapshot: [{ id: 'old', label: '历史题目', type: 'text' }],
          user: { id: 'u1', name: '张三', email: 'zhang@example.com' },
        },
      ]);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        { inviteeUserId: 'u1', inviter: { id: 'u9', name: '李四' } },
      ]);

      const csv = await service.exportRegistrationsCsv('h1');

      expect(csv.startsWith('﻿')).toBe(true);
      const [header, row] = csv.replace('﻿', '').split('\r\n');
      expect(header).toContain('报名人ID');
      expect(header).toContain('邀请人ID');
      expect(header).toContain('历史题目');
      expect(row).toContain('历史答案');
      expect(row).toContain('"u1"');
      expect(row).toContain('"u9"');
      expect(header).toContain('邀请人');
      expect(header).toContain('项目想法');
      expect(row).toContain('张三');
      expect(row).toContain('李四');
      expect(row).toContain('做个工具');
    });

    it('搜索关键词中的 LIKE 通配符(% _)应转义,避免注入成通配符', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.listRegistrations('h1', { search: '100%_匹配' });

      expect(mockPrisma.$queryRawUnsafe).toHaveBeenCalledWith(
        expect.any(String),
        'h1',
        '%100\\%\\_匹配%',
      );
    });

    it('无搜索词时不触发 answers 查询,按默认分页过滤', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([]);
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.listRegistrations('h1', {});

      expect(mockPrisma.$queryRawUnsafe).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { hackathonId: 'h1', deletedAt: null },
        }),
      );
    });
  });

  // ============================================================
  // listMyRegistrations —— 「我的黑客松」
  // ============================================================
  describe('listMyRegistrations', () => {
    it.each([
      [[], 'none'],
      [[{ status: 'draft' }], 'draft'],
      [[{ status: 'draft' }, { status: 'winner' }], 'submitted'],
    ] as const)('只读本人未删除作品，并只输出进度 %j', async (submissions, expected) => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([{
        hackathon: { status: 'active', startDate: new Date(), endDate: new Date(), submissions },
      }]);
      const [record] = await service.listMyRegistrations('user-5');
      expect(mockPrisma.hackathonRegistration.findMany.mock.calls[0][0].include.hackathon.select.submissions)
        .toEqual({ where: { userId: 'user-5', deletedAt: null }, select: { status: true } });
      expect(record.submissionState).toBe(expected);
      expect(record.hackathon).not.toHaveProperty('submissions');
    });

    it('我报名的黑客松按报名时间倒序返回且排除已取消的报名', async () => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([
        {
          id: 'r1',
          hackathonId: 'h1',
          status: 'registered',
          registeredAt: new Date('2026-10-01T00:00:00Z'),
          checkedInAt: null,
          answers: { team: 'A 队' },
          formSnapshot: null,
          reviewStatus: 'approved',
          reviewNote: null,
          reviewedAt: null,
          hackathon: {
            id: 'h1',
            title: 'RAG 黑客松',
            tagline: null,
            status: 'judging',
            channel: 'partner',
            startDate: new Date('2026-10-01T00:00:00Z'),
            endDate: new Date('2026-10-03T00:00:00Z'),
            location: '上海',
            bannerUrl: null,
            portraitBannerUrl: null,
            registrationFields: [],
            submissions: [],
          },
        },
      ]);

      const result = await service.listMyRegistrations('u-1');

      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: 'u-1',
            status: { not: 'cancelled' },
            deletedAt: null,
          }),
          orderBy: { registeredAt: 'desc' },
          include: expect.objectContaining({
            hackathon: expect.objectContaining({
              select: expect.objectContaining({
                id: true,
                title: true,
                status: true,
                channel: true,
                startDate: true,
                endDate: true,
              }),
            }),
          }),
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: 'r1',
        hackathonId: 'h1',
        status: 'registered',
        reviewStatus: 'approved',
        answers: { team: 'A 队' },
      });
      // judging 归一成 finished, 与列表页/详情页口径一致
      expect(result[0].hackathon.status).toBe('finished');
    });

    it('活动已过结束时间时状态归一为 finished(不因库里状态陈旧而显示进行中)', async () => {
      service = await buildService();
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([
        {
          id: 'r2',
          hackathonId: 'h2',
          status: 'registered',
          registeredAt: new Date('2025-10-01T00:00:00Z'),
          checkedInAt: null,
          answers: null,
          formSnapshot: null,
          reviewStatus: 'pending',
          reviewNote: null,
          reviewedAt: null,
          hackathon: {
            id: 'h2',
            title: '旧黑客松',
            tagline: null,
            status: 'active',
            channel: 'open',
            startDate: new Date('2025-10-01T00:00:00Z'),
            endDate: new Date('2025-10-03T00:00:00Z'),
            location: null,
            bannerUrl: null,
            portraitBannerUrl: null,
            registrationFields: [],
            submissions: [],
          },
        },
      ]);

      const result = await service.listMyRegistrations('u-1');

      expect(result[0].hackathon.status).toBe('finished');
    });
  });

  // ============================================================
  // judgeSubmission
  // ============================================================
  describe('judgeSubmission', () => {
    it('应更新 score / feedback / status', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        status: SubmissionStatus.submitted,
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 88,
        feedback: 'good',
        status: SubmissionStatus.under_review,
      });

      const result = await service.judgeSubmission('h1', 's1', {
        score: 88,
        feedback: 'good',
      }, 'judge-1', UserRole.instructor);

      expect(result).toMatchObject({ score: 88, status: SubmissionStatus.under_review });
      expect(mockPrisma.submission.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 's1' },
          data: expect.objectContaining({
            score: 88,
            feedback: 'good',
            status: SubmissionStatus.under_review,
          }),
        }),
      );
    });

    it('score 序列化: Prisma Decimal(字符串形式) 出口转 number', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1' });
      // 模拟 Prisma Decimal 的 JSON 形态 (DB Decimal(5,2) → "88.50")
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: '88.50',
        feedback: 'good',
        status: SubmissionStatus.under_review,
      });

      const result = await service.judgeSubmission('h1', 's1', { score: 88 }, 'judge-1', UserRole.instructor);

      expect(typeof result.score).toBe('number');
      expect(result.score).toBe(88.5);
    });

    it('submission 不存在应抛 NotFoundException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's-bad', { score: 50 }, 'judge-1', UserRole.instructor),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    // P1-3: 评审链路补上权限校验(评委 / admin)
    it('非该活动评委应被拒绝(Forbidden)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });
      mockPrisma.judge.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }, 'random-user', UserRole.student),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('拿不到评审人身份时应拒绝(fail-closed)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('admin 无需是评委也可评审', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1', hackathonId: 'h1' });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1', score: 90, status: SubmissionStatus.under_review });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 90 }, 'admin-1', UserRole.admin),
      ).resolves.toMatchObject({ score: 90 });
      expect(mockPrisma.judge.findFirst).not.toHaveBeenCalled();
    });

    // P1-3: 评审结果触发黑客松证书签发
    it('评审为 winner 时应签发黑客松证书并通知获奖人', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 95,
        status: SubmissionStatus.winner,
      });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 95, status: SubmissionStatus.winner },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u1',
          type: 'hackathon',
          refId: 'h1',
        }),
      );
      expect(mockNotifications.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', type: 'hackathon' }),
      );
    });

    it('未获奖(under_review)不发证书', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({ id: 's1', hackathonId: 'h1', userId: 'u1' });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1', score: 40, status: SubmissionStatus.under_review });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 40, status: SubmissionStatus.under_review },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
    });

    it('已存在有效获奖证书时，重新评审 winner 调分不重复发送获奖通知 (P1-5)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'AI Hackathon', status: HackathonStatus.judging });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 98,
        status: SubmissionStatus.winner,
      });
      mockPrisma.certificate.findUnique.mockResolvedValue({
        id: 'cert-1',
        revokedAt: null,
      });
      mockCertificates.issueCertificate.mockResolvedValue({
        id: 'cert-1',
        revokedAt: null,
      });

      await service.judgeSubmission(
        'h1',
        's1',
        { score: 98, feedback: 'updated score', status: SubmissionStatus.winner },
        'judge-1',
        UserRole.instructor,
      );

      expect(mockCertificates.issueCertificate).toHaveBeenCalledTimes(1);
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // P0-01: 自评自封 winner —— 既是参赛者又是评委, 不能评审自己的作品
  // ============================================================
  describe('judgeSubmission — P0-01 自评自封拦截', () => {
    const judging = () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hackathon',
        status: HackathonStatus.judging,
      });
      // 该用户是本活动评委(角色判定通过), 但同时是参赛者
      mockPrisma.judge.findFirst.mockResolvedValue({ id: 'judge-1' });
    };

    it('评审人就是作品作者时: 403, 不写库, 不发证书', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'judge-1', // ← 评审人 = 作者
      });

      await expect(
        service.judgeSubmission(
          'h1',
          's1',
          { score: 100, status: SubmissionStatus.winner },
          'judge-1',
          UserRole.instructor,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });

    it('admin 同时是参赛者时同样不能自评(利益冲突)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'AI Hackathon',
        status: HackathonStatus.judging,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'admin-1',
      });

      await expect(
        service.judgeSubmission(
          'h1',
          's1',
          { score: 100, status: SubmissionStatus.winner },
          'admin-1',
          UserRole.admin,
        ),
      ).rejects.toThrow(ForbiddenException);

      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
      expect(mockCertificates.issueCertificate).not.toHaveBeenCalled();
    });

    it('非参赛者的评委仍可正常评审(不误伤)', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1',
        hackathonId: 'h1',
        userId: 'u1',
      });
      mockPrisma.submission.update.mockResolvedValue({
        id: 's1',
        score: 88,
        status: SubmissionStatus.under_review,
      });

      await expect(
        service.judgeSubmission('h1', 's1', { score: 88 }, 'judge-1', UserRole.instructor),
      ).resolves.toMatchObject({ score: 88 });
      expect(mockPrisma.submission.update).toHaveBeenCalled();
    });

    it('作品不存在时仍按 404 收口(不因新增的作品查询而提前泄露)', async () => {
      service = await buildService();
      judging();
      mockPrisma.submission.findFirst.mockResolvedValue(null);

      await expect(
        service.judgeSubmission('h1', 's-missing', { score: 50 }, 'judge-1', UserRole.instructor),
      ).rejects.toThrow(NotFoundException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // ============================================================
  describe('submissions (P0-2)', () => {
    const openHackathon = () => ({
      id: 'h1',
      status: HackathonStatus.active,
      startDate: new Date(Date.now() - 86_400_000),
      endDate: new Date(Date.now() + 86_400_000),
      submissionDeadline: null,
    });

    it('DTO 仅允许 draft 与 submitted，拒绝 winner/under_review/rejected', async () => {
      for (const forbiddenStatus of [
        SubmissionStatus.winner,
        SubmissionStatus.under_review,
        SubmissionStatus.rejected,
      ]) {
        const createDto = plainToInstance(CreateSubmissionDto, {
          title: 'My App',
          description: 'Desc',
          status: forbiddenStatus,
        });
        const updateDto = plainToInstance(UpdateSubmissionDto, {
          status: forbiddenStatus,
        });
        expect((await validate(createDto)).length).toBeGreaterThan(0);
        expect((await validate(updateDto)).length).toBeGreaterThan(0);
      }

      const validCreate = plainToInstance(CreateSubmissionDto, {
        title: 'My App',
        description: 'Desc',
        status: SubmissionStatus.submitted,
      });
      const validUpdate = plainToInstance(UpdateSubmissionDto, {
        status: SubmissionStatus.draft,
      });
      expect(await validate(validCreate)).toHaveLength(0);
      expect(await validate(validUpdate)).toHaveLength(0);
    });

    it('createSubmission 直接传入 winner/under_review/rejected 时应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      await expect(
        service.createSubmission('u1', 'h1', {
          title: 'Cheat',
          description: 'Desc',
          status: SubmissionStatus.winner,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.create).not.toHaveBeenCalled();
    });

    it('活动未开始时也允许创建作品（参赛与报名分离，只受截止时间约束）', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        status: HackathonStatus.upcoming,
        startDate: new Date(Date.now() + 86_400_000),
        endDate: new Date(Date.now() + 172_800_000),
        submissionDeadline: null,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.pending,
      });
      mockPrisma.submission.create.mockResolvedValue({ id: 's1', status: SubmissionStatus.draft });

      await expect(
        service.createSubmission('u1', 'h1', { title: 'Early', description: 'Desc' }),
      ).resolves.toMatchObject({ id: 's1' });
      expect(mockPrisma.submission.create).toHaveBeenCalled();
    });

    it('updateSubmission 拒绝已取消报名', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'cancelled',
        reviewStatus: ReviewStatus.pending,
      });

      await expect(
        service.updateSubmission('u1', 'h1', 's1', { title: 'Updated' }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.findFirst).not.toHaveBeenCalled();
    });

    it('updateSubmission 对已进入评审或已有结果的作品应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      for (const lockedStatus of [
        SubmissionStatus.under_review,
        SubmissionStatus.winner,
        SubmissionStatus.rejected,
      ]) {
        mockPrisma.submission.findFirst.mockResolvedValueOnce({
          id: 's1',
          hackathonId: 'h1',
          userId: 'u1',
          title: 'T',
          description: 'D',
          status: lockedStatus,
        });
        await expect(
          service.updateSubmission('u1', 'h1', 's1', { title: 'Tamper' }),
        ).rejects.toThrow('作品已进入评审或已有结果，无法修改');
      }
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });

    it('updateSubmission 直接传入 winner 状态时应抛 ForbiddenException', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue(openHackathon());
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered',
        reviewStatus: ReviewStatus.approved,
      });

      await expect(
        service.updateSubmission('u1', 'h1', 's1', { status: SubmissionStatus.winner }),
      ).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // invitations
  // ============================================================
  describe('invitations', () => {
    it('外部报名活动即使开启过邀请也不能生成推荐码', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'external-event',
        title: '外部报名',
        status: HackathonStatus.upcoming,
        registrationMode: 'external',
        allowInvitations: true,
      });

      await expect(service.createInvitation('u1', 'external-event')).rejects.toThrow(ForbiddenException);
      expect(mockPrisma.hackathonInvitation.create).not.toHaveBeenCalled();
    });

    it('未开启人员邀请的黑客松拒绝生成邀请', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h-closed-invite',
        title: '仅公开活动',
        status: HackathonStatus.upcoming,
        allowInvitations: false,
      });

      await expect(service.createInvitation('u1', 'h-closed-invite', {})).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('未指定邮箱时生成可复用分享链接，重复调用返回同一链接', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1',
        title: 'RAG 黑客松',
        status: HackathonStatus.upcoming,
        allowInvitations: true,
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        name: 'Alice',
        email: 'alice@example.com',
      });
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValueOnce(null);
      mockPrisma.hackathonInvitation.create.mockResolvedValueOnce({
        id: 'inv-link',
        hackathonId: 'h1',
        inviterId: 'u1',
        inviteeEmail: null,
        token: 'tok-1',
        status: 'pending',
      });

      const first = await service.createInvitation('u1', 'h1', {});
      expect(first.token).toBe('tok-1');

      mockPrisma.hackathonInvitation.findFirst.mockResolvedValueOnce(first);
      const second = await service.createInvitation('u1', 'h1', {});
      expect(second.id).toBe('inv-link');
      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalledTimes(1);
    });

    it('撤销邀请：仅创建者或管理员可撤销', async () => {
      service = await buildService();
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({
        id: 'inv-1',
        hackathonId: 'h1',
        inviterId: 'u1',
        status: 'pending',
      });

      await expect(
        service.revokeInvitation('h1', 'inv-1', 'u2', false),
      ).rejects.toThrow(ForbiddenException);

      mockPrisma.hackathonInvitation.update.mockResolvedValue({
        id: 'inv-1',
        status: 'revoked',
      });
      const revoked = await service.revokeInvitation('h1', 'inv-1', 'u1', false);
      expect(revoked.status).toBe('revoked');
    });

    it('报名成功后自动接受邀请并按活动配置发放积分奖励（遵守人数上限）', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique
        .mockResolvedValueOnce({
          id: 'h1',
          title: 'RAG 黑客松',
          status: HackathonStatus.upcoming,
          registrationMode: 'internal',
          registrationFields: [],
          registerDeadline: null,
          allowInvitations: true,
        })
        .mockResolvedValueOnce({
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: 50,
          inviteRewardMaxCount: 5,
        });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'reg-1',
        hackathonId: 'h1',
        userId: 'u2',
        status: 'registered',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
      });
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        {
          id: 'inv-email',
          hackathonId: 'h1',
          inviterId: 'u1',
          inviteeEmail: 'bob@example.com',
          message: '快来',
          status: 'pending',
        },
        {
          id: 'inv-link',
          hackathonId: 'h1',
          inviterId: 'u3',
          inviteeEmail: null,
          message: null,
          status: 'pending',
        },
      ]);
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.count.mockResolvedValueOnce(1).mockResolvedValueOnce(5);
      mockPrisma.hackathonInvitation.update.mockResolvedValue({ id: 'inv-email', status: 'accepted' });
      mockPrisma.hackathonInvitation.create.mockResolvedValue({ id: 'inv-link-accepted', status: 'accepted' });

      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue({
        id: 'inv-email', hackathonId: 'h1', inviterId: 'u1', status: 'pending', token: 'share-tok',
      });
      await service.register('u2', 'h1', {}, 'share-tok');

      expect(mockPrisma.hackathonInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'inv-email' },
          data: expect.objectContaining({ status: 'accepted', inviteeUserId: 'u2' }),
        }),
      );
      expect(mockPrisma.hackathonInvitation.create).not.toHaveBeenCalled();
      // 一次报名只归因给一个邀请人。
      expect(mockPoints.award).toHaveBeenCalledTimes(1);
      expect(mockPoints.award).toHaveBeenCalledWith(
        'u1',
        50,
        '邀请好友报名黑客松「RAG 黑客松」',
        'hackathon_invite',
        'inv-email',
        mockPrisma,
      );
      expect(mockNotifications.create).toHaveBeenCalledTimes(1);
    });

    it('普通用户查询历史邀请时隐藏受邀用户对象和 ID，管理员可查看', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
      mockPrisma.hackathonInvitation.findMany.mockResolvedValueOnce([
        {
          id: 'inv-1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: 'u2',
          inviteeUser: { id: 'u2', name: 'Bob', email: 'bob@example.com', avatarUrl: 'a.png' },
          token: 'tok-bob',
          status: 'pending',
          createdAt: new Date(),
        },
      ]);
      const nonAdminList = await service.listInvitations('h1', 'u1', false);
      expect(nonAdminList[0]).not.toHaveProperty('inviteeUser');
      expect(nonAdminList[0]).not.toHaveProperty('inviteeUserId');
      expect(nonAdminList[0].inviteeEmail).toBe('bob@example.com');

      mockPrisma.hackathonInvitation.findMany.mockResolvedValueOnce([
        {
          id: 'inv-1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: 'u2',
          inviteeUser: { id: 'u2', name: 'Bob', email: 'bob@example.com', avatarUrl: 'a.png' },
          token: 'tok-bob',
          status: 'pending',
          createdAt: new Date(),
        },
      ]);
      const adminList = await service.listInvitations('h1', 'admin-1', true, 'all');
      expect(adminList[0].inviteeUser).toEqual({
        id: 'u2',
        name: 'Bob',
        email: 'bob@example.com',
        avatarUrl: 'a.png',
      });
    });

    it('通过 token 报名时若邀请已绑定不同邮箱，不得劫持接受他人邀请 (P1-3)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique
        .mockResolvedValueOnce({
          id: 'h1',
          title: 'RAG 黑客松',
          status: HackathonStatus.upcoming,
          registrationMode: 'internal',
          registrationFields: [],
          registerDeadline: null,
          allowInvitations: true,
        })
        .mockResolvedValueOnce({
          allowInvitations: true,
          inviteRewardEnabled: true,
          inviteRewardPoints: 50,
          inviteRewardMaxCount: 5,
        });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({
        id: 'reg-eve',
        hackathonId: 'h1',
        userId: 'u-eve',
        status: 'registered',
      });
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'u-eve',
        name: 'Eve',
        email: 'eve@example.com',
      });
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
        {
          id: 'inv-for-bob',
          hackathonId: 'h1',
          inviterId: 'u1',
          inviteeEmail: 'bob@example.com',
          inviteeUserId: null,
          token: 'tok-bob',
          status: 'pending',
        },
      ]);

      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue({
        id: 'inv-for-bob', hackathonId: 'h1', inviterId: 'u1', status: 'pending', inviteeEmail: 'bob@example.com',
      });
      await expect(service.register('u-eve', 'h1', {}, 'tok-bob')).rejects.toThrow('该推荐码已绑定其他报名人');
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();

      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
      expect(mockPoints.award).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });
  });

  // ============================================================
  // 报名统计 / 邀请统计 —— 前后台口径一致性回归
  //
  // 这两个方法是新加的统计端点的落地实现, 它们存在的唯一理由是:
  //   ① getRegistrationSummary —— 后台「报名审核 (N)」的 N 不能取自分页列表的
  //      items.length(默认 limit=20 / 后台 PAGE_SIZE=50)。报名超过一页时,
  //      后台会停在 20/50 而前台显示真实人数 → 管理员误判报名数据丢失。
  //      active 必须与前台 hackathon._count.registrations 同条件(status='registered')。
  //   ② getInvitationSummary —— 邀请记录条数 ≠ 邀请人数(通用分享链接被接受时,
  //      会给每位受邀者新建一条 accepted 记录)。invitees 才是真正的
  //      「邀请成功人数」= 已接受且 inviteeUserId 非空的**去重用户数**。
  // ============================================================
  describe('getRegistrationSummary — 报名统计口径(缺陷①的回归)', () => {
    it('active/cancelled/total 分组计数正确: 已取消的记录仍计入 total 但不计入 active', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });

      // 数据集: 3 条有效报名 + 2 条已取消(记录仍在库里, 带 answers/formSnapshot)
      const counts: Record<string, number> = {
        total: 5,
        registered: 2,
        checked_in: 1,
        cancelled: 2,
      };
      mockPrisma.hackathonRegistration.count.mockImplementation(async ({ where }: any) => {
        if (where.status?.in) return where.status.in.reduce((sum: number, status: string) => sum + (counts[status] ?? 0), 0);
        if (where.status) return counts[where.status] ?? 0;
        return counts.total;
      });

      const summary = await service.getRegistrationSummary('h1');

      expect(summary).toEqual({
        total: 5,
        active: 3,
        cancelled: 2,
      });
      // 核心口径: 用户取消报名只是把 status 改成 cancelled, 记录不删
      // (外键 Cascade 会连带清空 answers/formSnapshot), 所以 total 必须含已取消,
      // active 必须不含 —— 否则「取消」会被当成「数据丢失」。
      expect(summary.total).toBe(summary.active + summary.cancelled);
      expect(summary.active).toBe(3); // active 包含 registered 和 checked_in
      expect(summary.cancelled).toBe(2); // 已取消的记录仍应被统计到
    });

    it('active 的查询条件必须与前台 _count.registrations 一致(含已签到), 统计不能走分页列表', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonRegistration.count.mockResolvedValue(0);

      await service.getRegistrationSummary('h1');

      // 已签到仍是有效报名，统计范围与活动人数及名单一致。
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', deletedAt: null, status: { in: ['registered', 'checked_in'] } },
      });
      expect(mockPrisma.hackathonRegistration.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', deletedAt: null, status: 'cancelled' },
      });
      // 统计必须走 count, 不能复用分页列表(findMany + skip/take)——
      // 那正是「报名超过 20/50 人时后台数字停在当前页条数」的根因。
      expect(mockPrisma.hackathonRegistration.findMany).not.toHaveBeenCalled();
      // count 查询不允许带分页参数(有人用 count + take 来"省事"会静默截断)
      for (const call of mockPrisma.hackathonRegistration.count.mock.calls) {
        expect(call[0]).not.toHaveProperty('take');
        expect(call[0]).not.toHaveProperty('skip');
      }
    });

    it('报名数超过一页(>50)时, 统计仍返回真实总数, 不受后台列表分页影响', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: '大数据黑客松' });

      // 137 条报名: 120 有效 + 17 已取消 —— 远超后台列表的 PAGE_SIZE=50
      mockPrisma.hackathonRegistration.count.mockImplementation(async ({ where }: any) => {
        if (where.status?.in?.includes('registered')) return 120;
        if (where.status === 'cancelled') return 17;
        return 137;
      });

      const summary = await service.getRegistrationSummary('h1');

      expect(summary.total).toBe(137); // 总记录数必须是真实的 137, 不是当前页条数
      expect(summary.active).toBe(120); // 有效报名数必须是真实的 120
      expect(summary.cancelled).toBe(17);
      expect(summary.active + summary.cancelled).toBe(summary.total); // total 恒等于 active + cancelled
    });
  });

  describe('getInvitationSummary — 邀请统计口径(缺陷②的回归)', () => {
    it('invitees 是去重用户数(同一 userId 多条 accepted 只算 1 人), awardedPoints 是求和, 通用链接不计进 invitees', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });

      // 记录集:
      //   inv-1 通用分享链接 (pending, inviteeEmail=null, inviteeUserId=null)
      //   inv-2 受邀者 B 的 accepted 记录 (inviteeUserId=u-b, 已发 50 积分)
      //   inv-3 同一位受邀者 B 的另一条 accepted 记录 (inviteeUserId=u-b, 未发奖) ← 去重陷阱
      //   inv-4 受邀者 C 的 accepted 记录 (inviteeUserId=u-c, 已发 30 积分)
      //   inv-5 已撤销的记录 (revoked)
      mockPrisma.hackathonInvitation.count.mockImplementation(async ({ where }: any) => {
        if (where.inviteeEmail === null) return 1; // shareLinks: 通用链接
        if (where.status?.not === 'revoked') return 4; // total: inv-1..inv-4
        if (where.status === 'accepted') return 3; // inv-2/3/4
        if (where.status === 'pending') return 1; // inv-1
        if (where.status === 'revoked') return 1; // inv-5
        if (where.rewardPointsAwarded?.gt === 0) return 2; // rewarded: inv-2/inv-4
        return 0;
      });
      mockPrisma.hackathonInvitation.findMany.mockImplementation(async ({ where }: any) => {
        if (where.rewardPointsAwarded) {
          return [{ rewardPointsAwarded: 50 }, { rewardPointsAwarded: 30 }];
        }
        // inviteeRows: accepted 且 inviteeUserId 非空 —— 通用链接(inv-1)不在这里
        return [{ inviteeUserId: 'u-b' }, { inviteeUserId: 'u-b' }, { inviteeUserId: 'u-c' }];
      });

      const summary = await service.getInvitationSummary('h1', 'admin-1', true, 'all');

      // 核心口径: 邀请成功人数 = 去重用户数(u-b 有两条 accepted, 只算 1 人) = 2
      expect(summary.invitees).toBe(2); // invitees 必须是去重用户数, 同一 userId 多条 accepted 只算 1 人
      // 记录条数口径与人数口径必须分开, 后台才不会再把「记录数」当「人数」
      expect(summary.accepted).toBe(3); // accepted 是记录条数(3 条), 不是人数
      expect(summary.total).toBe(4); // total 是未撤销的记录条数
      expect(summary.pending).toBe(1); // 通用分享链接本身仍是 pending
      expect(summary.revoked).toBe(1);
      expect(summary.shareLinks).toBe(1); // 通用分享链接记 1 条
      expect(summary.rewarded).toBe(2); // 发过奖励的记录数
      expect(summary.awardedPoints).toBe(80); // awardedPoints 是各条已发积分的求和(50+30)
      expect(summary.total).toBeGreaterThanOrEqual( // 记录条数必然 ≥ 邀请人数(通用链接本身也是一条记录)
        summary.invitees,
      );
    });

    it('invitees 的查询条件排除通用分享链接(只取 accepted 且 inviteeUserId 非空)', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonInvitation.count.mockResolvedValue(0);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([]);

      await service.getInvitationSummary('h1', 'admin-1', true, 'all');

      const inviteeQuery = mockPrisma.hackathonInvitation.findMany.mock.calls.find(
        (call: any) => (call[0] as any)?.where?.inviteeUserId,
      );
      expect(inviteeQuery).toBeTruthy(); // 必须有一条只取 accepted 且 inviteeUserId 非空的查询来算 invitees
      expect((inviteeQuery![0] as any).where).toEqual({
        hackathonId: 'h1',
        status: 'accepted',
        inviteeUserId: { not: null },
      });
      // 通用分享链接的口径: 没有指定邮箱的 pending 记录
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: 'pending', inviteeEmail: null },
      });
    });

    it('管理员 scope=all 统计全部邀请, 普通选手只能统计自己发起的邀请', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: 'RAG 黑客松' });
      mockPrisma.hackathonInvitation.count.mockResolvedValue(0);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([]);

      await service.getInvitationSummary('h1', 'admin-1', true, 'all');
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', status: { not: 'revoked' } },
      });

      mockPrisma.hackathonInvitation.count.mockClear();
      await service.getInvitationSummary('h1', 'u-alice', false);
      // 选手视角必须按 inviterId 收窄, 否则能读到别人发起的邀请数据
      expect(mockPrisma.hackathonInvitation.count).toHaveBeenCalledWith({
        where: { hackathonId: 'h1', inviterId: 'u-alice', status: { not: 'revoked' } },
      });
    });
  });
  it('邀请统计按用户唯一归因，取消报名不计有效人数，保留已发积分', async () => {
    service = await buildService();
    mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1' });
    const inviter = { id: 'a', name: 'Alice', email: 'a@example.com' };
    mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
      { inviterId: 'a', inviter, inviteeUserId: 'u1', rewardPointsAwarded: 50 },
      { inviterId: 'b', inviter: { ...inviter, id: 'b' }, inviteeUserId: 'u1', rewardPointsAwarded: 0 },
      { inviterId: 'a', inviter, inviteeUserId: 'u2', rewardPointsAwarded: 50 },
    ]);
    mockPrisma.hackathonRegistration.findMany.mockResolvedValue([
      { userId: 'u1', user: { name: 'One', email: 'one@example.com' }, status: 'registered', reviewStatus: 'approved' },
      { userId: 'u2', user: { name: 'Two', email: 'two@example.com' }, status: 'cancelled', reviewStatus: 'approved' },
    ]);
    const rows = await service.getInvitationStatistics('h1');
    expect(rows[0]).toMatchObject({ inviter, registeredCount: 1, cancelledCount: 1,
      awardedPoints: 100, rewardedCount: 2 });
    expect(rows[0].registrations).toHaveLength(2);
    expect(rows[1].registeredCount).toBe(0);
  });

  it('邀请归因失败会拒绝整个报名事务，避免报名成功但奖励来源丢失', async () => {
    service = await buildService();
    mockPrisma.hackathon.findUnique.mockResolvedValue({
      id: 'h1', title: '活动', status: HackathonStatus.upcoming,
      registrationMode: 'internal', registrationFields: [], allowInvitations: true,
    });
    mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
    mockPrisma.hackathonRegistration.create.mockResolvedValue({ id: 'r1' });
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', name: 'User', email: 'u@example.com' });
    mockPrisma.hackathonInvitation.findFirst.mockRejectedValue(new Error('database unavailable'));
    mockPrisma.hackathonInvitation.findUnique.mockResolvedValue({
      id: 'i1', hackathonId: 'h1', inviterId: 'u2', status: 'pending',
    });
    await expect(service.register('u1', 'h1', {}, 'token')).rejects.toThrow('database unavailable');
    expect(mockPoints.award).not.toHaveBeenCalled();
  });

  it('邀请积分达到人数上限时不发放，检查前持有数据库活动锁', async () => {
    service = await buildService();
    mockPrisma.hackathon.findUnique.mockResolvedValue({
      id: 'h1', title: '活动', status: HackathonStatus.upcoming,
      registrationMode: 'internal', registrationFields: [], allowInvitations: true,
      inviteRewardEnabled: true, inviteRewardPoints: 50, inviteRewardMaxCount: 1,
    });
    mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
    mockPrisma.hackathonRegistration.create.mockResolvedValue({ id: 'r1' });
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', name: 'User', email: 'u@example.com' });
    mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
    mockPrisma.hackathonInvitation.findMany.mockResolvedValue([
      { id: 'i1', inviterId: 'u2', token: 'token', inviteeEmail: 'u@example.com' },
    ]);
    mockPrisma.hackathonInvitation.update.mockResolvedValue({ id: 'i1' });
    mockPrisma.hackathonInvitation.count.mockResolvedValue(1);
    mockPrisma.hackathonInvitation.findUnique.mockResolvedValue({
      id: 'i1', hackathonId: 'h1', inviterId: 'u2', status: 'pending',
    });
    await service.register('u1', 'h1', {}, 'token');
    expect(mockPoints.award).not.toHaveBeenCalled();
    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(mockPrisma.$queryRaw.mock.calls[0][0].join('?')).toMatch(/FROM hackathons WHERE id = .* FOR UPDATE/);
    expect(mockPrisma.$queryRaw.mock.calls[1][0].join('?')).toMatch(/FROM users WHERE id = .* FOR UPDATE/);
    const lockOrder = mockPrisma.$queryRaw.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(mockPrisma.hackathonInvitation.count.mock.invocationCallOrder[0]);
  });

  it('已接受的邀请无法撤销，保留报名归因与奖励统计', async () => {
    service = await buildService();
    mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({
      id: 'i1', hackathonId: 'h1', inviterId: 'u1', status: 'accepted',
    });
    await expect(service.revokeInvitation('h1', 'i1', 'u1', false))
      .rejects.toThrow('已接受的邀请用于报名归因，无法撤销');
    expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
  });

  describe('活动作品提交配置', () => {
    const config = {
      enabled: true,
      fields: {
        demoUrl: { enabled: true, required: true },
        repoUrl: { enabled: false, required: true },
        videoUrl: { enabled: true, required: false },
        attachments: { enabled: true, required: false },
      },
    };
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, endDate: new Date(Date.now() + 86400000),
        submissionConfig: config,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered', reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.submission.create.mockResolvedValue({ id: 's1', status: 'draft' });
    });

    it('草稿允许缺少配置必填，直接正式提交缺少时不创建记录', async () => {
      await service.createSubmission('u1', 'h1', { title: '作品', description: '说明' });
      mockPrisma.submission.create.mockClear();
      await expect(service.createSubmission('u1', 'h1', {
        title: '作品', description: '说明', status: SubmissionStatus.submitted,
      })).rejects.toThrow('请填写演示链接');
      expect(mockPrisma.submission.create).not.toHaveBeenCalled();
    });

    it('禁用字段不要求填写，完整正式提交只创建一次', async () => {
      await service.createSubmission('u1', 'h1', {
        title: '作品', description: '说明', demoUrl: 'https://example.com',
        status: SubmissionStatus.submitted,
      });
      expect(mockPrisma.submission.create).toHaveBeenCalledTimes(1);
    });

    it('关闭后新建及历史草稿编辑均拒绝，历史作品可读', async () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', endDate: new Date(Date.now() + 86400000),
        submissionConfig: { ...config, enabled: false },
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1', status: SubmissionStatus.draft, title: '旧作品', description: '说明',
      });
      await expect(service.createSubmission('u1', 'h1', { title: '作品', description: '说明' }))
        .rejects.toThrow('该活动已关闭作品提交');
      await expect(service.updateSubmission('u1', 'h1', 's1', { title: '新标题' }))
        .rejects.toThrow('该活动已关闭作品提交');
      mockPrisma.submission.findMany.mockResolvedValue([{ id: 's1', title: '旧作品' }]);
      await expect(service.getMySubmissions('u1', 'h1')).resolves.toHaveLength(1);
    });

    it('清空已提交作品的必填URL触发校验，防止null沿用旧值', async () => {
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1', status: SubmissionStatus.submitted, title: '作品',
        description: '说明', demoUrl: 'https://example.com',
      });
      await expect(service.updateSubmission('u1', 'h1', 's1', { demoUrl: null }))
        .rejects.toThrow('请填写演示链接');
      expect(mockPrisma.submission.update).not.toHaveBeenCalled();
    });
  });

  describe('作品状态一致性回归', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, endDate: new Date(Date.now() + 86400000),
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered', reviewStatus: ReviewStatus.approved,
      });
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1', title: '作品', description: '说明', status: SubmissionStatus.submitted,
        updatedAt: new Date('2026-11-29T00:00:00Z'), submittedAt: new Date(),
        repoUrl: 'https://example.com/old-repo', attachments: [],
      });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1' });
    });

    it.each([HackathonStatus.judging, HackathonStatus.finished])('活动状态%s即使未到截止时间也禁止写作品', async (status) => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status, endDate: new Date(Date.now() + 86400000),
      });
      await expect(service.createSubmission('u1', 'h1', { title: '作品', description: '说明' }))
        .rejects.toThrow('作品不可修改');
      expect(mockPrisma.submission.create).not.toHaveBeenCalled();
    });

    it('退回草稿清提交时间，更新用原状态及更新时间防止覆盖评审', async () => {
      await service.updateSubmission('u1', 'h1', 's1', { status: SubmissionStatus.draft });
      expect(mockPrisma.submission.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 's1', status: SubmissionStatus.submitted, updatedAt: new Date('2026-11-29T00:00:00Z') },
        data: expect.objectContaining({ submittedAt: null }),
      }));
    });

    it('并发更新失败返回冲突，已禁用字段的历史值仍保留', async () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', endDate: new Date(Date.now() + 86400000),
        submissionConfig: { enabled: true, fields: { repoUrl: { enabled: false, required: true } } },
      });
      mockPrisma.submission.update.mockRejectedValue(
        Object.assign(Object.create(Prisma.PrismaClientKnownRequestError.prototype), { code: 'P2025' }),
      );
      await expect(service.updateSubmission('u1', 'h1', 's1', { title: '更新' }))
        .rejects.toThrow('作品已被更新或进入评审');
      expect(mockPrisma.submission.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ repoUrl: 'https://example.com/old-repo' }),
      }));
    });

    it('正式提交要求附件时空数组被拒绝', async () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', endDate: new Date(Date.now() + 86400000),
        submissionConfig: { enabled: true, fields: { attachments: { enabled: true, required: true } } },
      });
      await expect(service.createSubmission('u1', 'h1', {
        title: '作品', description: '说明', status: SubmissionStatus.submitted, attachments: [],
      })).rejects.toThrow('请填写网盘材料');
      expect(mockPrisma.submission.create).not.toHaveBeenCalled();
    });
  });

  describe('网盘作品材料', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, endDate: new Date(Date.now() + 86400000),
        submissionConfig: { enabled: true, fields: { attachments: { enabled: true, required: true } } },
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({
        status: 'registered', reviewStatus: ReviewStatus.approved,
      });
    });

    it('网盘链接满足材料必填并保存提取码，不依赖文件上传', async () => {
      mockPrisma.submission.create.mockResolvedValue({ id: 's1' });
      await service.createSubmission('u1', 'h1', {
        title: '作品', description: '说明', status: SubmissionStatus.submitted,
        materialsUrl: 'https://example.com/share', materialsAccessCode: 'ab12',
      });
      expect(mockPrisma.submission.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          materialsUrl: 'https://example.com/share', materialsAccessCode: 'ab12', attachments: [],
        }),
      }));
    });

    it('草稿允许null清空网盘链接及提取码，旧附件仍满足正式提交材料必填', async () => {
      const attachment = { key: 'hackathons/submissions/files/h1/u1/old.pdf', name: 'old.pdf', size: 100, mimeType: 'application/pdf' };
      mockPrisma.submission.findFirst.mockResolvedValue({
        id: 's1', title: '作品', description: '说明', status: SubmissionStatus.draft,
        materialsUrl: 'https://example.com/share', materialsAccessCode: 'ab12', attachments: [attachment],
      });
      mockPrisma.submission.update.mockResolvedValue({ id: 's1' });
      await service.updateSubmission('u1', 'h1', 's1', {
        materialsUrl: null, materialsAccessCode: null, status: SubmissionStatus.submitted,
      });
      expect(mockPrisma.submission.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({
          materialsUrl: null, materialsAccessCode: null, attachments: [attachment],
        }),
      }));
    });
  });

  describe('报名推荐码前置校验', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.upcoming, registrationFields: [], allowInvitations: true,
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
    });

    it.each([
      null,
      { hackathonId: 'other', inviterId: 'u2', status: 'pending' },
      { hackathonId: 'h1', inviterId: 'u2', status: 'revoked' },
      { hackathonId: 'h1', inviterId: 'u2', status: 'accepted' },
      { hackathonId: 'h1', inviterId: 'u1', status: 'pending' },
    ])('拒绝无效推荐码且不创建报名 %#', async (invitation) => {
      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue(invitation);
      await expect(service.register('u1', 'h1', {}, 'bad-code')).rejects.toThrow('推荐码无效或已停用');
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });

    it('邀请功能关闭时拒绝带码新报名', async () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.upcoming, registrationFields: [], allowInvitations: false,
      });
      await expect(service.register('u1', 'h1', {}, 'code')).rejects.toThrow('推荐码无效或已停用');
    });

    it.each(['registered', 'cancelled'])('已有%s报名带无效码不阻断整单、不改归因，但给出提示', async (status) => {
      const existing = { id: 'r1', status, answers: {}, formSnapshot: [] };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ ...existing, status: 'registered' });
      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue(null);

      const result = await service.register('u1', 'h1', {}, 'bad-code');

      // 归因零副作用：只读一次邀请用于生成提示，不创建 / 不改写任何邀请记录
      expect(mockPrisma.hackathonInvitation.create).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
      expect(result.inviteNotice).toContain('未关联邀请人');
    });
  });

  describe('邀请归因口径（按「是否已归因」而非「是否有报名记录」）', () => {
    const invitation = {
      id: 'i1', hackathonId: 'h1', inviterId: 'u2', token: 'valid', status: 'pending',
      inviteeEmail: null, inviteeUserId: null, message: null, createdAt: new Date('2026-12-01T00:00:00.000Z'),
    };

    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', title: '活动', status: HackathonStatus.active, allowInvitations: true,
        inviteRewardEnabled: false, inviteRewardPoints: 0, inviteRewardMaxCount: 0,
        endDate: new Date(Date.now() + 86_400_000), registrationFields: [],
      });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', name: '用户', email: 'u@example.com' });
      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue(invitation);
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([invitation]);
      mockPrisma.hackathonInvitation.create.mockResolvedValue({ id: 'i-accepted' });
    });

    it('取消后带码重报应能归因（原先被 !existing 卡住，静默丢归因）', async () => {
      const existing = { id: 'r1', status: 'cancelled', answers: {}, formSnapshot: [] };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ ...existing, status: 'registered' });

      const result = await service.register('u1', 'h1', {}, 'valid');

      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ inviteeUserId: 'u1', inviterId: 'u2', status: 'accepted' }),
        }),
      );
      expect(result.inviteNotice).toBeNull();
    });

    it('已报名（内容未变）事后带码提交也应归因，且不改写报名记录', async () => {
      const existing = { id: 'r1', status: 'registered', answers: {}, formSnapshot: [] };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      // findFirst 两次都为空：priorAttribution 无、该邀请人下也没有已接受记录

      const result = await service.register('u1', 'h1', {}, 'valid');

      expect(mockPrisma.hackathonInvitation.create).toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.update).not.toHaveBeenCalled();
      expect(result.inviteNotice).toBeNull();
    });

    it('已归因过再次带码提交不重复归因，并明确提示', async () => {
      const existing = { id: 'r1', status: 'registered', answers: {}, formSnapshot: [] };
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(existing);
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({ id: 'i-accepted' });

      const result = await service.register('u1', 'h1', {}, 'valid');

      expect(mockPrisma.hackathonInvitation.create).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
      expect(result.inviteNotice).toContain('已关联过邀请人');
    });
  });

  describe('取消报名回收邀请积分（D1-A）', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', title: '活动' });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue({ id: 'r1', status: 'registered' });
      mockPrisma.submission.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.update.mockResolvedValue({ id: 'r1', status: 'cancelled' });
    });

    it('取消报名应回收邀请人积分、归零奖励并写审计与通知', async () => {
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({
        id: 'i1', inviterId: 'u2', rewardPointsAwarded: 50,
      });
      mockPoints.revoke.mockResolvedValue({ id: 'tx-1' });

      await service.cancelRegistration('u1', 'h1');

      expect(mockPoints.revoke).toHaveBeenCalledWith('u2', 'hackathon_invite', 'i1', mockPrisma);
      expect(mockPrisma.hackathonInvitation.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'i1' },
          data: expect.objectContaining({ rewardPointsAwarded: 0, rewardedAt: null }),
        }),
      );
      expect(mockAuditLog.log).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'HACKATHON_INVITE_REWARD_REVOKE', entityId: 'i1' }),
      );
      expect(mockNotifications.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u2', title: '邀请积分已回收' }),
      );
    });

    it('没有奖励记录时取消报名不触发回收', async () => {
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);

      await service.cancelRegistration('u1', 'h1');

      expect(mockPoints.revoke).not.toHaveBeenCalled();
      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
    });

    it('积分流水已不在（revoke 返回 null）时不改奖励字段', async () => {
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue({
        id: 'i1', inviterId: 'u2', rewardPointsAwarded: 50,
      });
      mockPoints.revoke.mockResolvedValue(null);

      await service.cancelRegistration('u1', 'h1');

      expect(mockPrisma.hackathonInvitation.update).not.toHaveBeenCalled();
      expect(mockNotifications.create).not.toHaveBeenCalled();
    });
  });

  describe('报名奖励原子提交', () => {
    beforeEach(async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', title: '活动', status: HackathonStatus.active, allowInvitations: true,
        inviteRewardEnabled: true, inviteRewardPoints: 50, inviteRewardMaxCount: 0,
        endDate: new Date(Date.now() + 86400000), registrationFields: [],
      });
      mockPrisma.hackathonRegistration.findUnique.mockResolvedValue(null);
      mockPrisma.hackathonRegistration.create.mockResolvedValue({ id: 'r1' });
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', name: '用户', email: 'u@example.com' });
      const invitation = { id: 'i1', hackathonId: 'h1', inviterId: 'u2',
        token: 'valid', status: 'pending', inviteeEmail: 'u@example.com' };
      mockPrisma.hackathonInvitation.findUnique.mockResolvedValue(invitation);
      mockPrisma.hackathonInvitation.findFirst.mockResolvedValue(null);
      mockPrisma.hackathonInvitation.findMany.mockResolvedValue([invitation]);
      mockPrisma.hackathonInvitation.update.mockResolvedValue({ id: 'i1' });
    });

    it('积分失败会拒绝报名事务且不发送成功通知，重试可正常发奖', async () => {
      mockPoints.award.mockRejectedValueOnce(new Error('points unavailable'));
      await expect(service.register('u1', 'h1', {}, 'valid')).rejects.toThrow('points unavailable');
      expect(mockNotifications.create).not.toHaveBeenCalled();
      const transactionResult = mockPrisma.$transaction.mock.results[0].value;
      await expect(transactionResult).rejects.toThrow('points unavailable');
      await service.register('u1', 'h1', {}, 'valid');
      expect(mockPoints.award).toHaveBeenLastCalledWith(
        'u2', 50, '邀请好友报名黑客松「活动」', 'hackathon_invite', 'i1', mockPrisma,
      );
      expect(mockPrisma.hackathonInvitation.update).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ rewardPointsAwarded: 50 }),
      }));
      expect(mockPrisma.hackathonInvitation.count).not.toHaveBeenCalled();
      expect(mockNotifications.create).toHaveBeenCalledTimes(1);
    });

    it('无报名截止时间时使用活动结束时间拒绝过期报名和发奖', async () => {
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, endDate: new Date(0),
        registerDeadline: null, allowInvitations: true,
      });
      await expect(service.register('u1', 'h1', {}, 'valid')).rejects.toThrow('报名已截止');
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
      expect(mockPoints.award).not.toHaveBeenCalled();
    });

    it('截止时间等于当前时刻也拒绝报名', async () => {
      const now = Date.now();
      jest.spyOn(Date, 'now').mockReturnValueOnce(now);
      mockPrisma.hackathon.findUnique.mockResolvedValue({
        id: 'h1', status: HackathonStatus.active, registerDeadline: new Date(now),
        endDate: new Date(now + 86400000),
      });
      await expect(service.register('u1', 'h1')).rejects.toThrow('报名已截止');
      jest.restoreAllMocks();
    });
  });

  describe('registration report regressions', () => {
    const fields = [{ id: 'contact', label: '联系方式', type: 'text', required: true }];
    it('rejects short contact values, accepts phone and WeChat, and validates email fields', async () => {
      service = await buildService();
      const validate = (answers: Record<string, unknown>) => (service as any).validateAnswers(fields, answers, {});
      expect(() => validate({ contact: '123' })).toThrow('有效手机号或微信号');
      expect(() => validate({ contact: '+86 13800138000' })).not.toThrow();
      expect(() => validate({ contact: 'wechat_123' })).not.toThrow();
      expect(() => (service as any).validateAnswers([{ id: 'email', label: '邮箱', type: 'text', required: true }], { email: 'aaa' }, {})).toThrow('有效的邮箱');
    });
    it('rejects an equivalent phone held by another active registration before writing', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.active, registrationFields: fields });
      mockPrisma.hackathonRegistration.findMany.mockResolvedValue([{ answers: { contact: '13800138000' } }]);
      await expect(service.register('u1', 'h1', { contact: '+86 13800138000' })).rejects.toThrow('该联系方式已报名');
      expect(mockPrisma.hackathonRegistration.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { hackathonId: 'h1', userId: { not: 'u1' }, status: { not: 'cancelled' }, deletedAt: null } }));
      expect(mockPrisma.$queryRaw).toHaveBeenCalled();
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });
    it('blocks API registration before the configured opening time', async () => {
      service = await buildService();
      mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h1', status: HackathonStatus.upcoming, registerStartAt: new Date(Date.now() + 86400000) });
      await expect(service.register('u1', 'h1')).rejects.toThrow('报名尚未开始');
      expect(mockPrisma.hackathonRegistration.create).not.toHaveBeenCalled();
    });
    it('validates registration start independently of event start', async () => {
      service = await buildService();
      const schedule = { startDate: '2030-02-01', endDate: '2030-03-01', registerStartAt: '2030-01-01', registerDeadline: '2030-01-20' };
      expect(() => (service as any).validateSchedule(schedule)).not.toThrow();
      expect(() => (service as any).validateSchedule({ ...schedule, registerStartAt: schedule.registerDeadline })).toThrow('报名开始时间');
    });
    it('provides a stable activity-scoped anonymous invitee key without revealing IDs', async () => {
      service = await buildService();
      const sanitize = (event: string) => (service as any).sanitizeInvitation({ hackathonId: event, inviteeUserId: 'private-user', inviteeUser: { id: 'private-user' } }, false);
      expect(sanitize('h1').inviteeKey).toHaveLength(64);
      expect(sanitize('h1').inviteeKey).toBe(sanitize('h1').inviteeKey);
      expect(sanitize('h1').inviteeKey).not.toBe(sanitize('h2').inviteeKey);
      expect(sanitize('h1')).not.toHaveProperty('inviteeUserId');
      expect(sanitize('h1')).not.toHaveProperty('inviteeUser');
    });
  });

});
