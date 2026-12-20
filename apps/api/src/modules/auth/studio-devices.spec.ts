import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { TopicWorksController } from '../site/topic-works.controller';
import { TopicWorksService } from '../site/topic-works.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';
import { SamlTicketService } from './saml-ticket.service';
import { StudioAccess, StudioIntrospection, StudioMeGuard } from './studio-access';
import { JwtStrategy } from './jwt.strategy';
import { StudioDevicesController } from './studio-devices.controller';
import { StudioDevicesService } from './studio-devices.service';

describe('Studio device HTTP endpoints', () => {
  const secret = 'isolated-studio-device-spec-signing-key';
  const jwt = new JwtService({ secret });
  const webClaims = { sub: 'owner', email: 'owner@example.com', role: 'student' };
  const web = jwt.sign(webClaims, { expiresIn: '15m' });
  const id = '86c32eef-2c25-4c87-8eea-f0ac19614fdd';
  const devices = '/auth/studio-devices';
  const as = { issuer: 'https://as.invalid', audience: 'api', clientId: 'studio', introspect: jest.fn() };
  const sessions = { findUnique: jest.fn(), findMany: jest.fn(), updateMany: jest.fn() };
  const user = { findFirst: jest.fn() };
  let app: INestApplication;
  let base: string;

  function request(path: string, token?: string, method = 'GET') {
    return fetch(base + path, {
      method,
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [StudioDevicesController, AuthController, TopicWorksController],
      providers: [
        StudioDevicesService, StudioAccess, StudioMeGuard, JwtStrategy,
        { provide: StudioIntrospection, useValue: as },
        { provide: TopicWorksService, useValue: {} },
        { provide: AuthService, useValue: {} },
        { provide: PasswordResetService, useValue: {} },
        { provide: SamlTicketService, useValue: {} },
        { provide: ConfigService, useValue: { getOrThrow: () => secret } },
        { provide: PrismaService, useValue: { user, studioDeviceSession: sessions } },
      ],
    }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api').enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl() + '/api/v1';
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => {
    jest.resetAllMocks();
    user.findFirst.mockResolvedValue({ id: 'owner', email: webClaims.email, role: 'student' });
  });

  it('publishes only the disabled v1 capabilities without a login', async () => {
    const response = await request('/studio/capabilities');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      protocolVersion: 1, deviceLoginEnabled: false,
      exactReceiptsEnabled: false, newSubmissionsEnabled: false,
    });
    expect(user.findFirst).not.toHaveBeenCalled();
  });

  it.each([
    undefined, 'opaque-device-token', jwt.sign({ ...webClaims, aud: 'studio' }),
    jwt.sign(webClaims, { expiresIn: -1 }),
  ])('requires a valid web token for both management routes', async token => {
    expect((await request(devices, token)).status).toBe(401);
    expect((await request(devices + '/' + id, token, 'DELETE')).status).toBe(401);
    expect(sessions.findMany).not.toHaveBeenCalled();
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('rejects missing, web, cookie and mixed credentials before introspection', async () => {
    const headers: Record<string, string>[] = [
      {}, { authorization: 'Bearer ' + web }, { cookie: 'session=synthetic' },
      { authorization: 'Bearer synthetic-a', cookie: 'session=synthetic' },
      { authorization: 'Bearer synthetic-a, Bearer synthetic-b' },
    ];
    for (const entry of headers) {
      const response = await fetch(base + '/studio/me', { headers: entry });
      expect(response.status).toBe(401);
      expect(response.headers.get('cache-control')).toBe('no-store');
    }
    expect(as.introspect).not.toHaveBeenCalled();
  });

  it('revokes only the selected local session and keeps web routes on JWT', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const owners = [
      { token: 'opaque-a', suffix: '甲', userId: 'owner', id,
        bindingHash: 'ca4bc1e3a5045cb0c5e62a0fc761d72db4a659d8a7782815b53cfbfa6ac8c063' },
      { token: 'opaque-b', suffix: '乙', userId: 'other', id: 'b03f99e3-ac0a-49ca-95c3-e4c3c31997b5',
        bindingHash: '155b7f7e22e7ee44ee2fc29dd0618c5060400263e0ad61a984332654229a9e77' },
    ];
    const rows = owners.map(({ userId, id, bindingHash }) => ({
      id, userId, bindingHash, revokedAt: null as Date | null, expiresAt, scopes: ['studio:self:read'],
      user: { id: userId, deletedAt: null, passwordResetRequired: false, role: 'admin' },
    }));
    as.introspect.mockImplementation(async (token: string) => {
      const owner = owners.find(o => o.token === token);
      return owner && {
        active: true, token_use: 'access_token', iss: as.issuer, aud: as.audience, client_id: as.clientId,
        sub: 'user' + owner.suffix, sid: 'sid:' + owner.suffix, boundUserId: owner.userId,
        exp: Math.ceil(expiresAt.getTime() / 1000), scope: 'studio:self:read studio:works:submit',
      };
    });
    sessions.findUnique.mockImplementation(async ({ where }) => rows.find(r => r.bindingHash === where.bindingHash));
    sessions.updateMany.mockImplementation(async ({ where, data }) => {
      const row = rows.find(r => r.id === where.id && r.userId === where.userId && r.revokedAt === null);
      if (row) row.revokedAt = data.revokedAt;
      return { count: row ? 1 : 0 };
    });
    async function checkMe(owner: typeof owners[number]) {
      const response = await request('/studio/me', owner.token);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.json()).toEqual({
        protocolVersion: 1, userId: owner.userId, sessionId: owner.id,
        scopes: ['studio:self:read'], sessionExpiresAt: expiresAt.toISOString(),
      });
    }

    await checkMe(owners[0]);
    await checkMe(owners[1]);
    expect((await request('/auth/identities', owners[0].token)).status).toBe(401);
    expect((await request('/site/topics/demo/works/1/review', owners[0].token, 'POST')).status).toBe(401);
    expect((await request(devices + '/' + id, web, 'DELETE')).status).toBe(204);
    expect((await request('/studio/me', owners[0].token)).status).toBe(401);
    await checkMe(owners[1]);
    sessions.findMany.mockResolvedValue([]);
    expect((await request(devices, web)).status).toBe(200);
  });

  it('selects only active sessions for the web principal and filters stored JSON scopes', async () => {
    const createdAt = new Date();
    const expiresAt = new Date(createdAt.getTime() + 60_000);
    const row = { id, createdAt, expiresAt, lastUsedAt: null, deviceName: 'Laptop' };
    sessions.findMany.mockResolvedValue([
      { ...row, scopes: ['studio:works:read', 'admin', null, 'studio:works:read'] },
      { ...row, id: 'legacy', scopes: { unexpected: true } },
    ]);
    const response = await request(devices + '?userId=other', web);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const summary = { ...row, createdAt: createdAt.toISOString(), expiresAt: expiresAt.toISOString() };
    expect(await response.json()).toEqual([
      { ...summary, scopes: ['studio:works:read'] }, { ...summary, id: 'legacy', scopes: [] },
    ]);
    expect(sessions.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'owner', revokedAt: null, expiresAt: { gt: expect.any(Date) } },
      select: { id: true, deviceName: true, scopes: true, createdAt: true, expiresAt: true, lastUsedAt: true },
    }));
  });

  it('returns the same empty 204 for revocation, replay, foreign, and malformed IDs', async () => {
    const foreign = 'b03f99e3-ac0a-49ca-95c3-e4c3c31997b5';
    sessions.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValue({ count: 0 });
    for (const target of [id, id, foreign, 'invalid']) {
      const response = await request(devices + '/' + target + '?userId=other', web, 'DELETE');
      expect(response.status).toBe(204);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(await response.text()).toBe('');
    }
    expect(sessions.updateMany).toHaveBeenCalledTimes(3);
    for (const [index, target] of [id, id, foreign].entries()) {
      expect(sessions.updateMany).toHaveBeenNthCalledWith(index + 1, {
        where: { id: target, userId: 'owner', revokedAt: null, expiresAt: { gt: expect.any(Date) } },
        data: { revokedAt: expect.any(Date), revokedReason: 'user_revoked' },
      });
    }
    sessions.findMany.mockResolvedValue([]);
    expect((await request(devices, web)).status).toBe(200);
  });
});
