import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditLogService } from '../audit/audit-log.service';
import { PrismaService } from '../prisma/prisma.service';
import { S3StorageService } from './storage/s3-storage.service';
import { UploadsService } from './uploads.service';

const mockPrisma: any = {
  user: { update: jest.fn() },
  hackathon: { findUnique: jest.fn(), update: jest.fn() },
  hackathonRegistration: { findUnique: jest.fn() },
};
const mockStorage: any = {
  headObject: jest.fn(),
  deleteObject: jest.fn(),
  presignUpload: jest.fn(),
  presignDownload: jest.fn(),
  getPublicUrlBase: jest.fn().mockReturnValue('https://assets.example.test/ai-academy'),
};
const mockAuditLog: any = { log: jest.fn().mockResolvedValue({ id: 'audit-1' }) };

describe('UploadsService', () => {
  let service: UploadsService;
  const user = { userId: 'user-1', role: 'student' };
  const key = 'users/avatars/user-1/123-avatar.png';

  beforeEach(async () => {
    jest.clearAllMocks();
    mockPrisma.user.update.mockResolvedValue({ id: 'user-1' });
    mockStorage.deleteObject.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UploadsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: S3StorageService, useValue: mockStorage },
        { provide: AuditLogService, useValue: mockAuditLog },
      ],
    }).compile();
    service = module.get(UploadsService);
  });

  it.each([
    ['hackathon-content-image', 'hackathons/content'],
    ['editor-image', 'editor/content'],
  ] as const)('restricts %s to admins and never changes posters', async (scope, prefix) => {
    const admin = {userId:'admin', role:'admin'};
    const dto = { scope, filename:'image.png', mimeType:'image/png', size:128 };
    await expect(service.sign(dto, user)).rejects.toThrow(ForbiddenException);
    await expect(service.sign({...dto, refId:'h1'}, admin)).rejects.toThrow(BadRequestException);
    await expect(service.sign({...dto, mimeType:'image/svg+xml'}, admin)).rejects.toThrow(BadRequestException);
    mockStorage.headObject.mockResolvedValueOnce({size:128, contentType:'image/png'});
    const result = await service.complete({scope, key:prefix+'/admin/test.png'},admin);
    expect(result.publicUrl).toContain('/'+prefix+'/admin/test.png');
    expect(result.writtenBack).toBe(false);
    expect(mockPrisma.hackathon.update).not.toHaveBeenCalled();
  });

  it('uses actual object metadata and accepts an allowed upload', async () => {
    mockStorage.headObject.mockResolvedValue({ key, size: 1024, contentType: 'image/png; charset=binary' });

    const result = await service.complete({ scope: 'user-avatar', key, refId: 'user-1' }, user);

    expect(result.writtenBack).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { avatarUrl: 'https://assets.example.test/ai-academy/users/avatars/user-1/123-avatar.png' },
    });
    expect(mockStorage.deleteObject).not.toHaveBeenCalled();
  });

  it('rejects and removes an object whose actual size exceeds the scope limit', async () => {
    mockStorage.headObject.mockResolvedValue({ key, size: 2 * 1024 * 1024 + 1, contentType: 'image/png' });

    await expect(service.complete({ scope: 'user-avatar', key }, user)).rejects.toThrow(BadRequestException);
    expect(mockStorage.deleteObject).toHaveBeenCalledWith(key, true);
    expect(mockAuditLog.log).not.toHaveBeenCalled();
  });

  it('rejects and removes an object whose actual content type is not allowed', async () => {
    mockStorage.headObject.mockResolvedValue({ key, size: 1024, contentType: 'application/octet-stream' });

    await expect(service.complete({ scope: 'user-avatar', key }, user)).rejects.toThrow('实际文件类型');
    expect(mockStorage.deleteObject).toHaveBeenCalledWith(key, true);
  });

  it('rejects empty uploaded objects', async () => {
    mockStorage.headObject.mockResolvedValue({ key, size: 0, contentType: 'image/png' });

    await expect(service.complete({ scope: 'user-avatar', key }, user)).rejects.toThrow('上传文件为空');
    expect(mockStorage.deleteObject).toHaveBeenCalledWith(key, true);
  });

  it('does not issue public sponsor-logo upload URLs for SVG files', async () => {
    await expect(
      service.sign(
        {
          scope: 'hackathon-sponsor-logo',
          filename: 'logo.svg',
          mimeType: 'image/svg+xml',
          size: 1024,
        },
        { userId: 'admin-1', role: 'admin' },
      ),
    ).rejects.toThrow('不接受 image/svg+xml');
  });

  it.each(['student', 'admin'])('rejects registration attachment writes for %s', async (role) => {
    await expect(service.sign({
      scope: 'hackathon-application-file', filename: 'cv.pdf', mimeType: 'application/pdf', size: 1024, refId: 'h-1',
    }, { ...user, role })).rejects.toThrow('报名不支持上传附件');
    await expect(service.complete({
      scope: 'hackathon-application-file', key: 'unused', refId: 'h-1',
    }, { ...user, role })).rejects.toThrow('报名不支持上传附件');
    expect(mockStorage.presignUpload).not.toHaveBeenCalled();
    expect(mockStorage.headObject).not.toHaveBeenCalled();
  });

  it('registration attachment download: owner and admin allowed, other users rejected', async () => {
    const pkey = 'hackathons/applications/files/h-1/user-1/123-abcd.pdf';
    mockStorage.presignDownload.mockResolvedValue('https://signed/get');
    const registration = {
      id: 'r-1', hackathonId: 'h-1', userId: 'user-1',
      answers: { f1: { key: pkey, name: 'cv.pdf', size: 1, mimeType: 'application/pdf' } },
    };

    await expect(
      service.getRegistrationAttachmentUrl({ userId: 'user-2', role: 'student' }, registration, 'f1'),
    ).rejects.toThrow('无权读取');

    await expect(
      service.getRegistrationAttachmentUrl(user, registration, 'missing'),
    ).rejects.toThrow('不存在');

    const url = await service.getRegistrationAttachmentUrl(user, registration, 'f1');
    expect(url).toBe('https://signed/get');
    expect(mockStorage.presignDownload).toHaveBeenCalledWith(pkey, expect.any(Number));
  });

  it('submission attachment download: owner allowed, key must match hackathon+owner', async () => {
    const pkey = 'hackathons/submissions/attachments/h-1/user-1/123-abcd.zip';
    mockStorage.presignDownload.mockResolvedValue('https://signed/get');
    const submission = {
      id: 's-1', hackathonId: 'h-1', userId: 'user-1',
      attachments: [{ key: pkey, name: 'demo.zip', size: 1, mimeType: 'application/zip' }],
    };

    const url = await service.getSubmissionAttachmentUrl(user, submission, 0);
    expect(url).toBe('https://signed/get');

    await expect(
      service.getSubmissionAttachmentUrl({ userId: 'user-2', role: 'student' }, submission, 0),
    ).rejects.toThrow('无权读取');

    const tampered = { ...submission, attachments: [{ key: 'hackathons/submissions/attachments/h-9/user-1/123-x.zip', name: 'x', size: 1, mimeType: 'application/zip' }] };
    await expect(
      service.getSubmissionAttachmentUrl(user, tampered, 0),
    ).rejects.toThrow('不匹配');
  });

  it('uploadedBy 兜底: 实际上传者不是作品 owner 时仍可下载其上传的附件', async () => {
    const pkey = 'hackathons/submissions/attachments/h-1/user-1/123-abcd.zip';
    mockStorage.presignDownload.mockResolvedValue('https://signed/get');
    // user-1 是实际上传者, 作品归属 user-2 (个人制下转让/代传场景)
    const submission = {
      id: 's-1', hackathonId: 'h-1', userId: 'user-2',
      attachments: [{
        key: pkey, name: 'demo.zip', size: 1, mimeType: 'application/zip',
        uploadedBy: 'user-1',
      }],
    };

    const url = await service.getSubmissionAttachmentUrl({ userId: 'user-1', role: 'student' }, submission, 0);
    expect(url).toBe('https://signed/get');
    expect(mockStorage.presignDownload).toHaveBeenCalledWith(pkey, expect.any(Number));

    // 其他无关用户仍被拒绝
    await expect(
      service.getSubmissionAttachmentUrl({ userId: 'user-3', role: 'student' }, submission, 0),
    ).rejects.toThrow('无权读取');
  });

  it('verifyPrivateAttachment: 大小/类型必须与对象存储一致并盖 uploadedBy 章', async () => {
    const pkey = 'hackathons/applications/files/h-1/user-1/123-cv.pdf';
    mockStorage.headObject.mockResolvedValue({ key: pkey, size: 2048, contentType: 'application/pdf' });

    const ok = await service.verifyPrivateAttachment('hackathon-application-file', 'h-1', 'user-1', {
      key: pkey, name: 'cv.pdf', size: 2048, mimeType: 'application/pdf',
    });
    expect(ok.uploadedBy).toBe('user-1');

    await expect(
      service.verifyPrivateAttachment('hackathon-application-file', 'h-1', 'user-1', {
        key: pkey, name: 'cv.pdf', size: 999999, mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('大小');

    await expect(
      service.verifyPrivateAttachment('hackathon-application-file', 'h-1', 'user-1', {
        key: pkey, name: 'cv.pdf', size: 2048, mimeType: 'image/png',
      }),
    ).rejects.toThrow('类型');

    mockStorage.headObject.mockResolvedValue(null);
    await expect(
      service.verifyPrivateAttachment('hackathon-application-file', 'h-1', 'user-1', {
        key: pkey, name: 'cv.pdf', size: 2048, mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('不存在');

    await expect(
      service.verifyPrivateAttachment('hackathon-application-file', 'h-1', 'user-2', {
        key: pkey, name: 'cv.pdf', size: 2048, mimeType: 'application/pdf',
      }),
    ).rejects.toThrow('不匹配');
  });

  it('hackathon-portrait-banner: admin sign checks hackathon and complete writes back portraitBannerUrl', async () => {
    const admin = { userId: 'admin-1', role: 'admin' };
    const pkey = 'hackathons/posters-portrait/admin-1/123-poster.png';
    mockPrisma.hackathon.findUnique.mockResolvedValue({ id: 'h-1' });
    mockStorage.presignUpload.mockResolvedValue({ uploadUrl: 'https://signed/put', key: pkey, expiresIn: 600 });

    const signed = await service.sign(
      { scope: 'hackathon-portrait-banner', filename: 'poster.png', mimeType: 'image/png', size: 1024, refId: 'h-1' },
      admin,
    );
    expect(signed.scope).toBe('hackathon-portrait-banner');
    expect(mockStorage.presignUpload.mock.calls[0][0]).toContain('hackathons/posters-portrait/admin-1/');

    mockStorage.headObject.mockResolvedValue({ key: pkey, size: 1024, contentType: 'image/png' });
    mockPrisma.hackathon.update.mockResolvedValue({ id: 'h-1', portraitBannerUrl: `https://assets.example.test/ai-academy/${pkey}` });

    const completed = await service.complete(
      { scope: 'hackathon-portrait-banner', key: pkey, refId: 'h-1' },
      admin,
    );
    expect(completed.writtenBack).toBe(true);
    expect(mockPrisma.hackathon.update).toHaveBeenCalledWith({
      where: { id: 'h-1' },
      data: { portraitBannerUrl: `https://assets.example.test/ai-academy/${pkey}` },
    });
  });

  it.each(['submission-attachment', 'submission-video'] as const)('rejects new writes for retired %s', async (scope) => {
    await expect(service.sign({
      scope, filename: 'demo.zip', mimeType: 'application/zip', size: 1024, refId: 'h-1',
    }, user)).rejects.toThrow('作品材料请填写网盘分享链接或视频地址');
    await expect(service.complete({
      scope, key: 'unused', refId: 'h-1',
    }, user)).rejects.toThrow('作品材料请填写网盘分享链接或视频地址');
    expect(mockStorage.presignUpload).not.toHaveBeenCalled();
  });

  it('complete converts Prisma P2025 during writeback into NotFoundException (P1-8)', async () => {
    const admin = { userId: 'admin-1', role: 'admin' };
    const pkey = 'hackathons/banners/admin-1/123-banner.png';
    mockStorage.headObject.mockResolvedValueOnce({ key: pkey, size: 1024, contentType: 'image/png' });
    mockPrisma.hackathon.update.mockRejectedValueOnce(
      Object.assign(Object.create(Prisma.PrismaClientKnownRequestError.prototype), {
        code: 'P2025',
      }),
    );

    await expect(
      service.complete({ scope: 'hackathon-banner', key: pkey, refId: 'missing-h' }, admin),
    ).rejects.toThrow(NotFoundException);
    expect(mockAuditLog.log).not.toHaveBeenCalled();
  });
});
