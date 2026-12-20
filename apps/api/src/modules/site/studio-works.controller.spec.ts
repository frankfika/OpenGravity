import { INestApplication, VersioningType } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { StudioAccess, StudioIntrospection } from '../auth/studio-access';
import { StudioDevicesController } from '../auth/studio-devices.controller';
import { StudioDevicesService } from '../auth/studio-devices.service';
import { PrismaService } from '../prisma/prisma.service';
import { StudioWorksController } from './studio-works.controller';
import { TopicWorksService } from './topic-works.service';

describe('Studio works HTTP boundary', () => {
  const read = 'studio:works:read';
  const submit = 'studio:works:submit';
  const flags = { deviceLoginEnabled: false, exactReceiptsEnabled: true, newSubmissionsEnabled: true };
  const as = { issuer: 'https://as.invalid', audience: 'studio-api', clientId: 'native',
    capabilities: flags, introspect: jest.fn() };
  const claims = { active: true, token_use: 'access_token', iss: as.issuer, aud: as.audience,
    client_id: as.clientId, boundUserId: 'owner', sub: 'user甲', sid: 'sid:甲', exp: 2_100_000_000,
    scope: read + ' ' + submit };
  const session = { bindingHash: 'ca4bc1e3a5045cb0c5e62a0fc761d72db4a659d8a7782815b53cfbfa6ac8c063',
    id: 'device', userId: 'owner', scopes: [read, submit], revokedAt: null, expiresAt: new Date(claims.exp * 1000),
    user: { id: 'owner', deletedAt: null, passwordResetRequired: false } };
  const topic = { key: 'studio', repository: 'fixture/studio', createdAtMs: 1 };
  const input = { workId: '78711a93-47fa-4ddf-8da9-aef26eb6c258', baseVersion: 0,
    requestId: '89a2553e-8e60-4feb-b66a-e39875e84129', title: 'First', byline: 'Writer',
    scenes: [{ heading: 'Scene', text: 'Text' }], questionNumbers: [], allowRemix: false, confirmPublic: true };
  const topicSpace = { findUnique: jest.fn(), createMany: jest.fn() };
  const version = { findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn() };
  const work = { findMany: jest.fn(), create: jest.fn() };
  const tx = { topicSpace, topicWorkVersion: version, topicWork: work };
  const db = { ...tx, studioDeviceSession: { findUnique: jest.fn() }, $transaction: jest.fn() };
  const works = new TopicWorksService(db as never, { forWorks: async () => topic } as never);
  const path = '/studio/topics/studio/works';
  const headers = { authorization: 'Bearer opaque' };
  let app: INestApplication;
  let base: string;

  async function start(register: boolean) {
    const module = await Test.createTestingModule({
      controllers: [StudioWorksController, StudioDevicesController],
      providers: [
        StudioAccess, { provide: StudioDevicesService, useValue: {} },
        { provide: PrismaService, useValue: db }, { provide: TopicWorksService, useValue: works },
        ...(register ? [{ provide: StudioIntrospection, useValue: as }] : []),
      ],
    }).compile();
    const api = module.createNestApplication({ logger: false });
    api.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await api.listen(0, '127.0.0.1');
    return api;
  }
  function post(body: unknown = input) {
    return fetch(base + path, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body) });
  }
  beforeAll(async () => {
    app = await start(true);
    base = await app.getUrl() + '/api/v1';
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => {
    jest.resetAllMocks();
    Object.assign(flags, { deviceLoginEnabled: false, exactReceiptsEnabled: true, newSubmissionsEnabled: true });
    as.introspect.mockResolvedValue(claims);
    db.studioDeviceSession.findUnique.mockResolvedValue(session);
    topicSpace.findUnique.mockResolvedValue({ ...topic, createdAtMs: BigInt(1) });
    work.findMany.mockResolvedValue([]);
    db.$transaction.mockImplementation(run => run(tx));
  });

  it('uses the verified owner for mine and exact historical receipts', async () => {
    expect(await (await fetch(base + '/studio/capabilities')).json()).toEqual({ protocolVersion: 1, ...flags });
    const mine = await fetch(base + path + '/mine', { headers });
    expect(mine.status).toBe(200);
    expect(work.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { topicKey: 'studio', authorId: 'owner' } }));
    version.findFirst.mockResolvedValue({ ...input, authorId: 'owner', version: 1,
      createdAt: new Date(0), work: { topicKey: 'studio', authorId: 'owner' } });
    const receipt = await fetch(base + path + '/receipts/' + input.requestId, { headers });
    expect(receipt.status).toBe(200);
    expect(receipt.headers.get('cache-control')).toBe('no-store');
    expect(await receipt.json()).toMatchObject({ topicKey: 'studio', requestId: input.requestId, version: 1 });
    expect(version.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { authorId: 'owner', requestId: input.requestId, work: { topicKey: 'studio', authorId: 'owner' } },
    }));
  });

  it('replays the same payload through the submission service and conflicts on changed content', async () => {
    version.create.mockImplementation(({ data }) => {
      const saved = { ...data, status: 'pending' };
      version.findUnique.mockResolvedValue(saved);
      return saved;
    });
    const first = await post();
    expect(first.status).toBe(201);
    const replay = await post();
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(await first.json());
    expect((await post({ ...input, title: 'Changed' })).status).toBe(409);
    expect(version.create).toHaveBeenCalledTimes(1);
    expect(version.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      requestId: input.requestId, authorId: 'owner', version: 1,
    }) }));
  });

  it('checks capabilities and both scope grants on each request', async () => {
    const mine = () => fetch(base + path + '/mine', { headers });
    flags.newSubmissionsEnabled = false;
    expect((await mine()).status).toBe(200);
    expect((await post()).status).toBe(403);
    flags.newSubmissionsEnabled = true;
    flags.exactReceiptsEnabled = false;
    expect((await mine()).status).toBe(403);
    expect((await fetch(base + path + '/receipts/' + input.requestId, { headers })).status).toBe(403);
    flags.exactReceiptsEnabled = true;
    for (const scope of [read, submit]) {
      as.introspect.mockResolvedValueOnce({ ...claims, scope });
      expect((await post()).status).toBe(403);
      db.studioDeviceSession.findUnique.mockResolvedValueOnce({ ...session, scopes: [scope] });
      expect((await post()).status).toBe(403);
    }
    as.introspect.mockResolvedValueOnce({ ...claims, scope: submit });
    expect((await mine()).status).toBe(403);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('rejects web and mixed credentials, author overrides and revoked sessions before resource access', async () => {
    const mine = base + path + '/mine';
    for (const invalid of [{ authorization: 'Bearer header.payload.signature' }, { ...headers, cookie: 'session=x' }]) {
      expect((await fetch(mine, { headers: invalid })).status).toBe(401);
    }
    expect(as.introspect).not.toHaveBeenCalled();
    expect((await fetch(mine + '?authorId=other', { headers })).status).toBe(400);
    expect((await post({ ...input, authorId: 'other' })).status).toBe(400);
    db.studioDeviceSession.findUnique.mockResolvedValue({ ...session, revokedAt: new Date() });
    expect((await fetch(mine, { headers })).status).toBe(401);
    expect((await post()).status).toBe(401);
    expect(topicSpace.findUnique).not.toHaveBeenCalled();
  });

  it('leaves all capabilities disabled and both reads and writes unavailable without an adapter', async () => {
    const disabled = await start(false);
    try {
      const url = await disabled.getUrl() + '/api/v1';
      expect(await (await fetch(url + '/studio/capabilities')).json()).toEqual({
        protocolVersion: 1, deviceLoginEnabled: false, exactReceiptsEnabled: false, newSubmissionsEnabled: false,
      });
      expect((await fetch(url + path + '/mine', { headers })).status).toBe(503);
      expect((await fetch(url + path, { method: 'POST', headers })).status).toBe(503);
      expect(topicSpace.findUnique).not.toHaveBeenCalled();
    } finally { await disabled.close(); }
  });
});
