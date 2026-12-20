import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { JwtStrategy } from '../auth/jwt.strategy';
import { TopicPreviewService } from '../chat/topic-preview.service';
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
      await db.auditLog.deleteMany({ where: { userId: admin, action: 'TOPIC_WORK_TAKEDOWN' } });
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
    await expect(rebound.exactReceipt(key, b, item.requestId)).rejects.toThrow(ConflictException);
    await expect(rebound.submit(key, b, item)).rejects.toThrow(ConflictException);
    const first = await works.submit(key, a, { ...draft(), allowRemix: false });
    await works.review(key, first.workId, admin, publish);
    await expect(works.submit(key, b, { ...draft(), derivedFrom: {
      topicKey: key, workId: first.workId, version: first.version,
    } })).rejects.toThrow(ForbiddenException);
  });

  it('uses versioned routes and enforces web JWT, author and admin checks over HTTP', async () => {
    const secret = randomUUID();
    const jwt = new JwtService({ secret });
    const tokens = new Map<string, string>();
    for (const user of [a, b, admin]) {
      tokens.set(user, jwt.sign({ sub: user, email: user + '@example.invalid', role: user === admin ? 'admin' : 'student' },
        { expiresIn: '5m' }));
    }
    const module = await Test.createTestingModule({
      controllers: [TopicWorksController],
      providers: [
        JwtStrategy, { provide: ConfigService, useValue: { getOrThrow: () => secret } },
        { provide: PrismaService, useValue: { user: db.user } }, { provide: TopicWorksService, useValue: works },
      ],
    }).compile();
    const app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI });
    try {
      await app.listen(0, '127.0.0.1');
      const base = (await app.getUrl()) + '/api/v1/site/topics/' + other + '/works';
      const call = (path = '', user = '', data?: object) => fetch(base + path, {
        method: data ? 'POST' : 'GET',
        headers: { ...(user ? { Authorization: 'Bearer ' + tokens.get(user) } : {}), 'Content-Type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
      });
      const input = draft();
      expect((await call('/mine')).status).toBe(401);
      expect((await call('/help')).status).toBe(401);
      expect((await call('', '', input)).status).toBe(401);
      expect((await call('', a, input)).status).toBe(201);
      const path = '/receipts/' + input.requestId;
      expect((await call(path)).status).toBe(401);
      const device = await fetch(base + path, { headers: { Authorization: 'Bearer opaque-device-token' } });
      expect(device.status).toBe(401);
      const mixed = await fetch(base + path, {
        headers: { Authorization: 'Bearer ' + tokens.get(a) + ' Bearer opaque-device-token' },
      });
      expect(mixed.status).toBe(401);
      expect((await call('/receipts/not-a-uuid', a)).status).toBe(400);
      const hidden = await call(path + '?authorId=' + a, b);
      const missing = await call('/receipts/' + randomUUID(), b);
      expect(hidden.status).toBe(404);
      expect(missing.status).toBe(404);
      expect(await hidden.json()).toEqual(await missing.json());
      const ack = await call(path, a);
      expect(ack.status).toBe(200);
      expect(ack.headers.get('cache-control')).toBe('no-store');
      const stored = await db.topicWorkVersion.findUniqueOrThrow({
        where: { workId_version: { workId: input.workId, version: 1 } },
      });
      expect(await ack.json()).toEqual({
        protocolVersion: 1, topicKey: other, workId: input.workId, requestId: stored.requestId,
        version: 1, submittedAt: stored.createdAt.toISOString(),
      });
      expect(await (await call('/mine', b)).json()).toEqual([]);
      expect((await call('/review', b)).status).toBe(403);
      expect((await call('/' + input.workId + '/review', b, publish)).status).toBe(403);
      expect(await (await call()).json()).toEqual([]);
      expect(await (await call('/review', admin)).json()).toHaveLength(1);
      expect((await call('/' + input.workId + '/review', admin, publish)).status).toBe(201);
      expect(await (await call()).json()).toEqual([expect.objectContaining({ workId: input.workId })]);
      const remove = '/' + input.workId + '/takedown';
      const reason = { version: 1, reason: '撤回当前版本' };
      expect((await call(remove, '', reason)).status).toBe(401);
      expect((await call(remove, a, reason)).status).toBe(403);
      expect((await call(remove, admin, { ...reason, actor: a })).status).toBe(400);
      for (const route of ['', '/mine', '/help', '/review', path]) {
        const response = await call(route, route === '/review' ? admin : a);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe('no-store');
      }
      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await call(remove, admin, reason);
        expect(response.status).toBe(204);
        expect(await response.text()).toBe('');
      }
      expect(await (await call()).json()).toEqual([]);
      const second = { ...draft(), requestId: input.requestId };
      expect((await call('', b, second)).status).toBe(201);
      expect(await (await call(path, b)).json()).toMatchObject({ workId: second.workId });
      expect(await (await call(path, a)).json()).toMatchObject({ workId: input.workId });
    } finally { await app.close(); }
  });

  it('rolls back on audit failure and commits one takedown across concurrent retries', async () => {
    const input = draft();
    const { workId } = input;
    const body = { version: 1, reason: '  合成审核原因  ' };
    const readVersion = () => db.topicWorkVersion.findUniqueOrThrow({ where: { workId_version: { workId, version: 1 } } });
    const readWork = () => db.topicWork.findUniqueOrThrow({ where: { id: workId } });
    const logs = () => db.auditLog.findMany({ where: { entityId: workId } });
    await works.submit(key, a, input);
    await expect(works.takedown(key, workId, admin, body)).rejects.toThrow(NotFoundException);
    await works.review(key, workId, admin, publish);
    const original = await readVersion();
    const ack = await works.exactReceipt(key, a, input.requestId);
    await expect(works.takedown(other, workId, admin, body)).rejects.toThrow(NotFoundException);
    await expect(works.takedown(key, workId, admin, { ...body, version: 2 })).rejects.toThrow(NotFoundException);
    // A nonexistent actor fails the audit row's FK after the mark and pointer update.
    await expect(works.takedown(key, workId, randomUUID(), body)).rejects.toMatchObject({ code: 'P2003' });
    expect(await readVersion()).toEqual(original);
    expect((await readWork()).publishedVersion).toBe(1);
    expect(await logs()).toEqual([]);

    await Promise.all([works.takedown(key, workId, admin, body), works.takedown(key, workId, admin, body)]);
    const removed = await readVersion();
    expect(removed).toEqual({ ...original, takenDownAt: expect.any(Date) });
    await works.takedown(key, workId, admin, { ...body, reason: '重试' });
    expect(await readVersion()).toEqual(removed);
    const audit = await logs();
    expect(audit).toEqual([expect.objectContaining({
      action: 'TOPIC_WORK_TAKEDOWN', userId: admin, entity: 'topic_work', entityId: workId,
    })]);
    expect(JSON.parse(audit[0].details!)).toEqual({ version: 1, reason: body.reason.trim() });

    const count = await notificationCount(a);
    const reviewed = await works.review(key, workId, admin, publish);
    expect(reviewed.status).toBe('published');
    expect(await works.submit(key, a, input)).toEqual(reviewed);
    expect(await works.mine(key, a)).toContainEqual(reviewed);
    expect(await works.exactReceipt(key, a, input.requestId)).toEqual(ack);
    expect(await notificationCount(a)).toBe(count);
    expect((await readWork()).publishedVersion).toBeNull();
    expect(await works.publicWorks(key)).not.toContainEqual(expect.objectContaining({ workId }));
    await works.submit(key, a, { ...input, baseVersion: 1, requestId: randomUUID() });
    await works.review(key, workId, admin, { ...publish, version: 2 });
    expect((await readWork()).publishedVersion).toBe(2);
  });

  it('withdraws a historical source while keeping the newer publication and existing remix readable', async () => {
    const source = { ...draft(), byline: '合成来源署名' };
    const { workId } = source;
    const ref = { topicKey: key, workId, version: 1 };
    const remix = { ...draft(), derivedFrom: ref };
    await works.submit(key, a, source);
    await works.review(key, workId, admin, publish);
    await works.help(key, workId, b, { version: 1, helpful: true });
    await works.submit(key, b, remix);
    const derived = await works.review(key, remix.workId, admin, publish);
    expect(derived).toMatchObject({ derivedFrom: ref, sourceByline: source.byline });
    await works.submit(key, a, { ...source, baseVersion: 1, requestId: randomUUID() });
    const newer = await works.review(key, workId, admin, { ...publish, version: 2 });
    await works.takedown(key, workId, admin, { version: 1, reason: '撤回旧版' });
    const visible = await works.publicWorks(key);
    expect(visible).toContainEqual(newer);
    const copy = visible.find(item => item.workId === remix.workId);
    expect(copy).toMatchObject({ status: 'published', byline: remix.byline, scenes: remix.scenes });
    expect(copy).not.toHaveProperty('sourceByline');
    expect(copy).not.toHaveProperty('derivedFrom');
    expect(await works.submit(key, b, remix)).toEqual(copy);
    expect(await works.helpful(key, b)).not.toContainEqual({ workId, version: 1 });
    await expect(works.submit(key, b, { ...draft(), derivedFrom: ref })).rejects.toThrow(ForbiddenException);
    await expect(works.help(key, workId, b, { version: 2, helpful: true })).resolves.toEqual({ helpful: true });
    await works.takedown(key, workId, admin, { version: 2, reason: '撤回新版' });
    for (const helpful of [true, false]) {
      await expect(works.help(key, workId, b, { version: 2, helpful })).rejects.toThrow(NotFoundException);
    }
    expect(await works.helpful(key, b)).not.toContainEqual({ workId, version: 2 });
  });

  it('rechecks publication during preview and does not fall back to a historical version', async () => {
    const input = draft();
    const { workId } = input;
    await works.submit(key, a, input);
    await works.review(key, workId, admin, publish);
    await works.submit(key, a, { ...input, baseVersion: 1, requestId: randomUUID() });
    await works.review(key, workId, admin, { ...publish, version: 2 });
    await works.submit(key, a, { ...input, baseVersion: 2, requestId: randomUUID() });
    const gateway = { generateStructured: jest.fn(async () => {
      await works.takedown(key, workId, admin, { version: 2, reason: '生成期间撤回' });
      return { data: { points: [{ scene: 1, quote: input.scenes[0].text, text: '合成要点' }] } };
    }) };
    const preview = new TopicPreviewService(works, { assertChatAllowed: jest.fn() } as never,
      gateway as never, new ConfigService({ TOPIC_AI_PREVIEW_ENABLED: 'true' }));
    const generate = () => preview.generate('private_explanation', key, { userId: b, role: 'student' }, { workId, version: 2 });
    await expect(generate()).rejects.toThrow(NotFoundException);
    await expect(generate()).rejects.toThrow(NotFoundException);
    expect(gateway.generateStructured).toHaveBeenCalledTimes(1);
    expect(await works.publicWorks(key)).not.toContainEqual(expect.objectContaining({ workId }));
    expect(await works.queue(key)).toContainEqual(expect.objectContaining({ workId, version: 3 }));
    await works.review(key, workId, admin, { ...publish, version: 3 });
    expect(await works.publicWorks(key)).toContainEqual(expect.objectContaining({ workId, version: 3 }));
  });

  it('looks up each author’s exact historical version after revision and publication', async () => {
    // Mixed case was already valid in the web submission contract.
    const requestId = 'Abcdef12-3456-4789-89ab-123456789abc';
    const first = { ...draft(), requestId };
    const second = { ...draft(), requestId };
    await works.submit(key, a, first);
    await works.submit(key, b, second);
    const ack = await works.exactReceipt(key, a, requestId);
    expect(ack).toMatchObject({ workId: first.workId, version: 1, requestId });
    await expect(works.exactReceipt(key, b, requestId)).resolves.toMatchObject({ workId: second.workId });
    for (const [topic, author, number] of [
      [other, a, requestId], [key, admin, requestId], [key, a, requestId.toLowerCase()],
    ]) {
      await expect(works.exactReceipt(topic, author, number)).rejects.toThrow(NotFoundException);
    }
    await works.review(key, first.workId, admin, { version: 1, decision: 'return', note: '请修订' });
    const revision = { ...first, baseVersion: 1, requestId: randomUUID() };
    await works.submit(key, a, revision);
    await works.review(key, first.workId, admin, { version: 2, decision: 'publish' });
    await expect(works.exactReceipt(key, a, requestId)).resolves.toEqual(ack);
    await expect(works.exactReceipt(key, a, revision.requestId)).resolves.toMatchObject({
      workId: first.workId, requestId: revision.requestId, version: 2,
    });
  });

  it('pauses only new versions in the configured topic, keeping replay, review and reads available', async () => {
    const pausedBindings = bindings.map(topic => ({ ...topic, workSubmissionsPaused: topic.key === key }));
    const pausedTopics = new TopicsService(new ConfigService({ SCION_TOPICS_JSON: JSON.stringify(pausedBindings) }),
      { run } as never);
    const paused = new TopicWorksService(db, pausedTopics);
    const first = draft();
    await works.submit(key, a, first);
    const revision = { ...first, requestId: randomUUID(), baseVersion: 1 };
    await works.review(key, first.workId, admin, publish);
    await works.submit(key, a, revision);
    const fresh = draft();
    for (const input of [fresh, { ...revision, baseVersion: 2, requestId: randomUUID() }]) {
      await expect(paused.submit(key, a, input)).rejects.toMatchObject({
        status: 403, response: { code: 'WORK_SUBMISSIONS_PAUSED' },
      });
    }
    await expect(paused.submit(key, a, first)).resolves.toMatchObject({ workId: first.workId, version: 1 });
    await expect(paused.submit(key, a, { ...first, title: '异文' })).rejects.toThrow(ConflictException);
    await expect(paused.submit(other, a, first)).rejects.toThrow(ConflictException);
    expect(await db.topicWorkVersion.count({ where: { workId: first.workId } })).toBe(2);
    expect(await db.topicWork.count({ where: { id: fresh.workId } })).toBe(0);
    const history = { workId: first.workId, version: 1 };
    await expect(paused.exactReceipt(key, a, first.requestId)).resolves.toMatchObject(history);
    expect(await paused.publicWorks(key)).toContainEqual(expect.objectContaining(history));
    const pending = expect.objectContaining({ workId: first.workId, version: 2, status: 'pending' });
    expect(await paused.mine(key, a)).toContainEqual(pending);
    expect(await paused.queue(key)).toContainEqual(pending);
    await expect(paused.submit(other, a, fresh)).resolves.toMatchObject({ topicKey: other, version: 1 });
  });
});
