import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { StudioAccess } from './studio-access';

describe('Studio access boundary', () => {
  const as = {
    issuer: 'https://as.invalid', audience: 'studio-api', clientId: 'studio-native',
    introspect: jest.fn(),
  };
  const sessions = { findUnique: jest.fn() };
  const prisma = { studioDeviceSession: sessions } as unknown as PrismaService;
  const access = new StudioAccess(prisma, as);
  const req = {
    headersDistinct: { authorization: ['Bearer synthetic-a'] }, query: {},
  } as unknown as Request;
  const claims = {
    active: true, token_use: 'access_token', iss: as.issuer, aud: as.audience, client_id: as.clientId,
    exp: 2_000_000_000, sub: 'user甲', sid: 'sid:甲', boundUserId: 'account-a',
    scope: 'studio:self:read studio:works:read admin',
  };
  // SHA-256 of the literal UTF-8 string "18:https://as.invalid7:user甲7:sid:甲".
  const row = {
    id: 'local-a', userId: 'account-a',
    bindingHash: 'ca4bc1e3a5045cb0c5e62a0fc761d72db4a659d8a7782815b53cfbfa6ac8c063',
    expiresAt: new Date(2_000_100_000_000), revokedAt: null,
    user: { id: 'account-a', deletedAt: null, passwordResetRequired: false },
    scopes: ['studio:self:read', 'studio:works:submit', 'admin'],
  };
  const authorize = () => access.authorize(req, 'studio:self:read');

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-01-01T00:00:00Z'));
    jest.resetAllMocks();
    sessions.findUnique.mockResolvedValue(row);
    as.introspect.mockResolvedValue(claims);
  });
  afterEach(() => { jest.useRealTimers(); });

  it('denies access without a trusted adapter', async () => {
    await expect(new StudioAccess(prisma).authorize(req, 'studio:self:read')).rejects.toMatchObject({ status: 503 });
    expect(sessions.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    { headersDistinct: { authorization: ['Bearer synthetic-a', 'Bearer synthetic-a'] } },
    { query: { access_token: 'synthetic-b' } }, { body: { access_token: 'synthetic-b' } },
  ])('rejects multiple credentials before introspection', async override => {
    const mixed = { ...req, ...override } as unknown as Request;
    await expect(access.authorize(mixed, 'studio:self:read')).rejects.toMatchObject({ status: 401 });
    expect(as.introspect).not.toHaveBeenCalled();
  });

  it.each([
    { active: false }, { active: 'true' }, { token_use: 'id_token' }, { token_use: 'refresh_token' },
    { iss: 'https://other.invalid' }, { aud: 'web' }, { client_id: 'upstream' },
    { exp: NaN }, { exp: '2000000000' }, { exp: 1_767_225_600 }, { sub: '' }, { sid: ' ' },
    { boundUserId: null },
  ])('rejects invalid introspection %j before local lookup', async override => {
    as.introspect.mockResolvedValue({ ...claims, ...override });
    await expect(authorize()).rejects.toMatchObject({ status: 401 });
    expect(sessions.findUnique).not.toHaveBeenCalled();
  });

  it.each([
    { bindingHash: row.bindingHash.toUpperCase() }, { userId: 'account-b' },
    { user: { ...row.user, id: 'ACCOUNT-A' } }, { revokedAt: new Date(0) }, { expiresAt: new Date(0) },
    { user: { ...row.user, deletedAt: new Date(0) } }, { user: { ...row.user, passwordResetRequired: true } },
  ])('rejects invalid local state %j', async override => {
    sessions.findUnique.mockResolvedValue({ ...row, ...override });
    await expect(authorize()).rejects.toMatchObject({ status: 401 });
  });

  it('rechecks the trusted mapping and session binding on each request', async () => {
    await expect(authorize()).resolves.toEqual({
      protocolVersion: 1, userId: row.userId, sessionId: row.id, scopes: ['studio:self:read'],
      sessionExpiresAt: row.expiresAt.toISOString(),
    });
    expect(sessions.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { bindingHash: row.bindingHash } }));
    for (const change of [{ boundUserId: 'account-b' }, { sub: 'user乙' }, { sid: 'sid:乙' }, { active: false }]) {
      as.introspect.mockResolvedValue({ ...claims, ...change });
      await expect(authorize()).rejects.toMatchObject({ status: 401 });
    }
    expect(as.introspect).toHaveBeenCalledTimes(5);
  });

  it('requires the requested scope in both grants', async () => {
    for (const scope of ['studio:works:read', 'studio:works:submit'] as const) {
      await expect(access.authorize(req, scope)).rejects.toMatchObject({ status: 403 });
    }
    sessions.findUnique.mockResolvedValue({ ...row, scopes: { 'studio:self:read': true } });
    await expect(authorize()).rejects.toMatchObject({ status: 403 });
  });

  it('sanitizes AS and database failures', async () => {
    const privateError = new Error('synthetic-private-detail');
    as.introspect.mockRejectedValueOnce(privateError);
    sessions.findUnique.mockRejectedValueOnce(privateError);
    for (let i = 0; i < 2; i++) {
      await expect(authorize()).rejects.toMatchObject({ status: 503, message: 'Service Unavailable' });
    }
    sessions.findUnique.mockResolvedValue(null);
    await expect(authorize()).rejects.toMatchObject({ status: 401 });
  });
});
