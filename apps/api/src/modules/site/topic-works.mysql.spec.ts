import { BadRequestException, ConflictException, ExecutionContext, ForbiddenException, NotFoundException, UnauthorizedException, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TopicWorksController } from './topic-works.controller';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TopicsService } from './topics.service';
import { TopicWorksService } from './topic-works.service';

// Opt in only on a disposable loopback database. No production configuration or actual Scion account.
const url = process.env.TOPIC_TEST_DATABASE_URL;
const local = url && new URL(url);
if (local && (local.protocol !== 'mysql:' || local.hostname !== '127.0.0.1' || local.pathname !== '/topic_test')) {
  throw new Error('Expected an isolated loopback topic_test database');
}

(url ? describe : describe.skip)('Topic submissions with real MySQL and a simulated Scion repository', () => {
  const db = new PrismaService({ datasourceUrl: url });
  const key = 't-' + randomUUID();
  const other = key + '-b';
  const [a, b, admin] = [randomUUID(), randomUUID(), randomUUID()];
  const bindings = [key, other].map(k => ({
    name: k, key: k, repository: 'user/example/' + k, createdAtMs: 144, allowWorks: true,
  }));
  const run = jest.fn(async (args: string[]) => {
    if (args[0] === 'repo') return { name: args[2], visibility: 'public', created_at_ms: 144,
      deleted_at_ms: null, archived: false };
    if (!args.includes('ls')) throw new Error('Unexpected Scion write');
    return { repo: args[1], truncated: false,
      issues: [{ number: 9, repo: args[1], title: '已结束讨论', state: 'closed' }] };
  });
  const config = new ConfigService({ SCION_TOPICS_JSON: JSON.stringify(bindings) });
  const topics = new TopicsService(config, { run } as never);
  const works = new TopicWorksService(db, topics);
  const draft = () => ({
    workId: randomUUID(), baseVersion: 0, requestId: randomUUID(), title: '例题', byline: '署名',
    scenes: [{ heading: '先想一想', text: '公开的讲解' }], allowRemix: true, confirmPublic: true,
  });
  const publish = { decision: 'publish', version: 1 };
  const notificationCount = (userId: string) => db.notification.count({ where: { userId } });

  beforeAll(async () => {
    await db.user.createMany({ data: [a, b, admin].map(id => ({
      id, name: '合成用户', email: id + '@example.invalid', passwordHash: 'disabled',
      role: id === admin ? 'admin' : 'student',
    })) });
  });
  afterAll(async () => {
    const ids = [a, b, admin];
    try {
      await db.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.topicHelp.deleteMany({ where: { userId: { in: ids } } });
      await db.topicWorkVersion.deleteMany({ where: { authorId: { in: ids }, sourceWorkId: { not: null } } });
      await db.topicWorkVersion.deleteMany({ where: { authorId: { in: ids } } });
      await db.topicWork.deleteMany({ where: { topicKey: { in: [key, other] } } });
      await db.topicSpace.deleteMany({ where: { key: { in: [key, other] } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    } finally { await db.$disconnect(); }
  });

  it('accepts two authors concurrently on a closed question, isolating same-number topics', async () => {
    const first = { ...draft(), questionNumbers: [9] };
    const second = { ...draft(), questionNumbers: [9] };
    await Promise.all([works.submit(key, a, first), works.submit(key, b, second)]);
    expect(await works.queue(key)).toHaveLength(2);
    expect(await works.publicWorks(key)).toEqual([]);
    await expect(works.review(key, first.workId, a, publish)).rejects.toThrow(ForbiddenException);
    await expect(works.review(other, first.workId, admin, publish)).rejects.toThrow(ConflictException);
    await Promise.all([works.review(key, first.workId, admin, publish),
      works.review(key, first.workId, admin, publish)]);
    expect(await notificationCount(a)).toBe(1);
    expect(await notificationCount(b)).toBe(0);
    const [publicCopy] = await works.publicWorks(key);
    expect(publicCopy.workId).toBe(first.workId);
    expect(publicCopy).not.toHaveProperty('authorId');
    expect(publicCopy).not.toHaveProperty('requestId');
    expect(await works.publicWorks(other)).toEqual([]);
    expect(await works.mine(key, b)).toEqual([expect.objectContaining({ status: 'pending' })]);
    await works.review(key, second.workId, admin, { version: 1, decision: 'return', note: '请补说明' });
    expect((await works.mine(key, b))[0].reviewNote).toBe('请补说明');
    const revision = { ...second, requestId: randomUUID(), baseVersion: 1 };
    await works.submit(key, b, revision);
    await expect(works.review(key, second.workId, admin, publish)).rejects.toThrow(ConflictException);
    await works.review(key, second.workId, admin, { ...publish, version: 2 });
    expect(await works.publicWorks(key)).toHaveLength(2);
    await works.help(key, first.workId, b, { version: 1, helpful: true });
    await works.help(key, first.workId, b, { version: 1, helpful: true });
    expect(await works.helpful(key, b)).toEqual([{ workId: first.workId, version: 1 }]);
    expect(await works.helpful(other, b)).toEqual([]);
    expect(await works.helpful(key, a)).toEqual([]);
    await works.help(key, first.workId, b, { version: 1, helpful: false });
    expect(await db.topicHelp.count({ where: { userId: b } })).toBe(0);
    expect(run.mock.calls.some(([args]) => args.includes('create') || args.includes('close'))).toBe(false);
  });

  it('replays one submission once, rejects stale edits and verifies attribution and publication', async () => {
    const input = draft();
    run.mockClear();
    const responses = await Promise.all([works.submit(key, a, input), works.submit(key, a, input)]);
    expect(responses[0]).toEqual(responses[1]);
    expect(run.mock.calls.every(([args]) => args[0] === 'repo')).toBe(true);
    await expect(works.submit(key, a, { ...input, title: '冲突' })).rejects.toThrow(ConflictException);
    await expect(works.submit(key, a, { ...draft(), chat: '未公开内容' })).rejects.toThrow(BadRequestException);
    await expect(works.submit(key, b, { ...input, baseVersion: 1, requestId: randomUUID() }))
      .rejects.toThrow(ConflictException);
    const remix = { ...draft(), derivedFrom: { topicKey: key, workId: input.workId, version: 1 } };
    await expect(works.submit(key, b, remix)).rejects.toThrow(ForbiddenException);
    await works.review(key, input.workId, admin, publish);
    expect((await works.submit(key, b, remix)).sourceByline).toBe(input.byline);
    await expect(works.submit(other, b, { ...remix, requestId: randomUUID() })).rejects.toThrow(BadRequestException);
    const update = { ...input, baseVersion: 1, requestId: randomUUID() };
    await works.submit(key, a, update);
    await expect(works.submit(key, a, { ...update, requestId: randomUUID() })).rejects.toThrow(ConflictException);
    const count = await notificationCount(a);
    const where = { workId_version: { workId: input.workId, version: 2 } };
    await db.topicWorkVersion.update({ where, data: { scenes: [] } });
    const retry = () => works.review(key, input.workId, admin, { ...publish, version: 2 });
    expect((await retry()).status).toBe('failed');
    expect(await notificationCount(a)).toBe(count);
    expect((await works.publicWorks(key)).find(r => r.workId === input.workId)?.version).toBe(1);
    await expect(works.help(key, input.workId, b, { version: 2, helpful: true })).rejects.toThrow(NotFoundException);
    await db.topicWorkVersion.update({ where, data: { scenes: input.scenes } });
    expect((await retry()).status).toBe('published');
    expect(await notificationCount(a)).toBe(count + 1);
  });

  it('rejects a changed repository identity and mismatched author, scope and version keys', async () => {
    const item = draft();
    await works.submit(key, b, item);
    await expect(works.submit(other, b, item)).rejects.toThrow(ConflictException);
    await expect(works.submit(key, b, { ...draft(), questionNumbers: [128] })).rejects.toThrow(BadRequestException);
    const changed = { ...bindings[0], repository: 'user/other/' + key };
    const alternate = new TopicsService(new ConfigService({ SCION_TOPICS_JSON: JSON.stringify([changed]) }),
      { run } as never);
    const rebound = new TopicWorksService(db, alternate);
    await expect(rebound.publicWorks(key)).rejects.toThrow(ConflictException);
    await expect(rebound.submit(key, b, draft())).rejects.toThrow(ConflictException);
    const first = await works.submit(key, a, { ...draft(), allowRemix: false });
    await works.review(key, first.workId, admin, publish);
    await expect(works.submit(key, b, { ...draft(), derivedFrom: {
      topicKey: key, workId: first.workId, version: first.version,
    } })).rejects.toThrow(ForbiddenException);
  });

  it('uses versioned routes, isolates authors and enforces the real admin guard over HTTP', async () => {
    const module = await Test.createTestingModule({
      controllers: [TopicWorksController],
      providers: [{ provide: TopicWorksService, useValue: works }],
    }).overrideGuard(JwtAuthGuard).useValue({
      canActivate(ctx: ExecutionContext) {
        const req = ctx.switchToHttp().getRequest();
        const userId = req.headers['x-test-user'];
        if (![a, b, admin].includes(userId)) throw new UnauthorizedException();
        req.user = { userId, role: userId === admin ? 'admin' : 'student' };
        return true;
      },
    }).compile();
    const app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI });
    try {
      await app.listen(0, '127.0.0.1');
      const base = (await app.getUrl()) + '/api/v1/site/topics/' + other + '/works';
      const call = (path = '', user = '', data?: object) => fetch(base + path, {
        method: data ? 'POST' : 'GET',
        headers: { 'x-test-user': user, 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
      });
      const input = draft();
      expect((await call('/mine')).status).toBe(401);
      expect((await call('/help')).status).toBe(401);
      expect((await call('', '', input)).status).toBe(401);
      expect((await call('', a, input)).status).toBe(201);
      expect(await (await call('/mine', b)).json()).toEqual([]);
      expect((await call('/review', b)).status).toBe(403);
      expect((await call('/' + input.workId + '/review', b, publish)).status).toBe(403);
      expect(await (await call()).json()).toEqual([]);
      expect(await (await call('/review', admin)).json()).toHaveLength(1);
      expect((await call('/' + input.workId + '/review', admin, publish)).status).toBe(201);
      expect(await (await call()).json()).toEqual([expect.objectContaining({ workId: input.workId })]);
    } finally { await app.close(); }
  });
});
