import { BadRequestException, ConflictException, ExecutionContext, UnauthorizedException, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { HackathonAudienceController } from './hackathon-audience.controller';
import { HackathonAudienceService } from './hackathon-audience.service';

const url = process.env.HACKATHON_TEST_DATABASE_URL;
const local = url && new URL(url);
if (local && (local.protocol !== 'mysql:' || local.hostname !== '127.0.0.1' || local.pathname !== '/hackathon_test')) {
  throw new Error('Expected a disposable loopback hackathon_test database');
}

(url ? describe : describe.skip)('Hackathon audience, isolated MySQL 8', () => {
  const db = new PrismaService({ datasourceUrl: url });
  const service = new HackathonAudienceService(db);
  const users = Array.from({ length: 8 }, () => randomUUID());
  const [a, b, c, d, e, disabled, guest, admin] = users;
  const ids = Array.from({ length: 7 }, () => randomUUID());
  const [old, sourceId, targetId, external, hidden, cancelled, empty] = ids;
  const pair = { sourceId, targetId };
  const registrations = [
    [old, a], [old, b], [sourceId, a], [sourceId, b], [sourceId, c], [sourceId, d],
    [sourceId, e], [sourceId, disabled], [targetId, a], [targetId, d],
    [external, guest], [hidden, guest], [cancelled, guest],
  ];

  beforeAll(async () => {
    await db.user.createMany({ data: users.map((id, i) => ({
      id, email: id + '@example.invalid', name: '合成报名人' + i, passwordHash: 'disabled',
      role: id === admin ? 'admin' : 'student', deletedAt: id === disabled ? new Date() : null,
    })) });
    await db.hackathon.createMany({ data: ids.map((id, i) => ({
      id, title: '测试第' + i + '场', description: '合成活动',
      startDate: new Date(Date.UTC(2027, i, 1)), endDate: new Date(Date.UTC(2027, i, 5)),
      published: id !== hidden, registrationMode: id === external ? 'external' : 'internal',
      status: id === cancelled ? 'cancelled' : 'upcoming',
    })) });
    await db.hackathonRegistration.createMany({ data: registrations.map(([hackathonId, userId]) => ({
      hackathonId, userId, answers: { private: '从不返回的合成答案' },
      status: userId === c || (hackathonId === targetId && userId === d) ? 'cancelled'
        : userId === a && hackathonId === sourceId ? 'checked_in' : 'registered',
      lastRejoinedAt: userId === e ? new Date() : null,
    })) });
    await db.hackathonInvitation.createMany({ data: [b, d].map(inviterId => ({
      hackathonId: sourceId, inviterId, inviteeUserId: a, token: randomUUID(), status: 'accepted',
    })) });
    await db.submission.createMany({ data: [
      { userId: a, status: 'winner' as const }, { userId: a, status: 'submitted' as const },
      { userId: b, status: 'submitted' as const }, { userId: d, status: 'draft' as const },
      { userId: e, status: 'submitted' as const, deletedAt: new Date() },
    ].map(s => ({ hackathonId: sourceId, title: '合成作品', description: '示例', ...s })) });
  });
  afterAll(async () => {
    try {
      await db.auditLog.deleteMany({ where: { entityId: { in: ids }, userId: admin } });
      await db.hackathon.deleteMany({ where: { id: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: users } } });
    } finally { await db.$disconnect(); }
  });

  it('deduplicates events, submissions and invitations and excludes disabled accounts and test activities', async () => {
    const all = await service.list({});
    expect(all.summary).toMatchObject({ total: 5, active: 4, cancelled: 1, returning: 2, submitted: 2, winners: 1, invited: 1 });
    expect(all.items.find(u => u.userId === a)?.eventCount).toBe(3);
    expect(all.events.map(h => h.id)).toEqual([empty, targetId, sourceId, old]);
    expect(JSON.stringify(all)).not.toContain('从不返回的合成答案');
    expect((await service.list({ sourceId: empty })).summary).toMatchObject({ total: 0, active: 0 });
    const source = await service.list({ ...pair, segment: 'prospects', limit: 1 });
    expect(source.summary).toEqual({ total: 5, active: 4, cancelled: 1, returning: 2, checkedIn: 1,
      submitted: 2, winners: 1, invited: 1, rejoined: 1, converted: 1, prospects: 2,
      contacted: 0, interested: 0, declined: 0 });
    expect(source.total).toBe(2);
    expect(source.items).toHaveLength(1);
    const next = await service.list({ ...pair, segment: 'prospects', limit: 1, page: 2 });
    expect([source.items[0].userId, next.items[0].userId].sort()).toEqual([b, e].sort());
    const invited = await service.list({ ...pair, channel: 'invited' });
    expect(invited.summary).toMatchObject({ total: 1, active: 1, converted: 1 });
    const submitted = await service.list({ ...pair, segment: 'submitted', followUp: 'pending' });
    expect(submitted.items.map(u => u.userId)).toEqual([b]);
    expect((await service.list({ ...pair, segment: 'unsubmitted' })).total).toBe(2);
    expect((await service.list({ ...pair, search: '合成报名人4' })).items[0].userId).toBe(e);
    expect((await service.list({ ...pair, search: '%' })).total).toBe(0);
    expect((await service.list({ ...pair, page: 40 })).total).toBe(5);
  });

  it('validates the event sequence and refuses follow-up on cancelled or already registered accounts', async () => {
    for (const bad of [{ targetId }, { ...pair, targetId: old }, { sourceId: hidden },
      { sourceId: external }, { sourceId: cancelled }, { limit: 101 }, { search: ['x'] }, { segment: 'bad' }]) {
      await expect(service.list(bad)).rejects.toThrow(BadRequestException);
    }
    for (const userId of [a, c, d, disabled, guest]) {
      await expect(service.followUp(admin, { ...pair, userId, status: 'contacted' })).rejects.toThrow(ConflictException);
    }
  });

  it('records manual follow-up once, excludes opt-outs, and reflects a later registration without sending anything', async () => {
    const track = (userId: string, status: string) => service.followUp(admin, { ...pair, userId, status });
    await track(b, 'contacted');
    await track(b, 'contacted');
    await track(e, 'declined');
    const before = await service.list({ ...pair, segment: 'prospects' });
    expect(before.summary).toMatchObject({ contacted: 1, declined: 1, prospects: 1 });
    expect(before.items.map(u => u.userId)).toEqual([b]);
    await track(b, 'interested');
    await db.hackathonRegistration.create({ data: { userId: b, hackathonId: targetId } });
    const after = await service.list({ ...pair, segment: 'converted', followUp: 'interested' });
    expect(after.items.map(u => u.userId)).toEqual([b]);
    expect(after.items[0].canFollowUp).toBe(false);
    expect(after.summary).toMatchObject({ active: 4, converted: 2, prospects: 0, interested: 1 });
    expect(await db.auditLog.count({ where: { userId: admin, entityId: targetId } })).toBe(3);
    expect(await db.notification.count({ where: { userId: { in: users } } })).toBe(0);
  });

  it('enforces role checks on both routes and forbids caching the list', async () => {
    const module = await Test.createTestingModule({
      controllers: [HackathonAudienceController], providers: [{ provide: HackathonAudienceService, useValue: service }],
    }).overrideGuard(JwtAuthGuard).useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx.switchToHttp().getRequest();
        const userId = req.headers['x-test-user'];
        if (!users.includes(userId)) throw new UnauthorizedException();
        req.user = { userId, role: userId === admin ? 'admin' : 'student' };
        return true;
      },
    }).compile();
    const app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI });
    try {
      await app.listen(0, '127.0.0.1');
      const base = (await app.getUrl()) + '/api/v1/admin/hackathon-audience';
      expect((await fetch(base)).status).toBe(401);
      const headers = { 'x-test-user': a };
      expect((await fetch(base, { headers })).status).toBe(403);
      expect((await fetch(base + '/follow-up', { headers, method: 'PATCH' })).status).toBe(403);
      const result = await fetch(base + '?sourceId=' + sourceId, { headers: { 'x-test-user': admin } });
      expect(result.status).toBe(200);
      expect(result.headers.get('cache-control')).toContain('no-store');
    } finally { await app.close(); }
  });
});
