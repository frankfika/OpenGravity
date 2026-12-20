import {
  BadRequestException, CanActivate, ExecutionContext, ForbiddenException, Inject, Injectable,
  Optional, ServiceUnavailableException, UnauthorizedException,
} from '@nestjs/common';
import type { StudioDeviceCapabilitiesV1, StudioDeviceScope, StudioDeviceSessionV1 } from '@secondplanet/shared-types';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

export interface StudioToken {
  active: boolean;
  token_use: string;
  iss: string;
  aud: string;
  client_id: string;
  exp: number;
  sub: string;
  sid: string;
  scope: string;
  // Current verified mapping of (iss, sub) to the site's User.id.
  boundUserId: string;
}

export type StudioCapabilities = Omit<StudioDeviceCapabilitiesV1, 'protocolVersion'>;

// Trusted adapter normalizes introspection and resolves the account binding.
// Registration is independent of token claims. Production supplies no adapter.
export abstract class StudioIntrospection {
  readonly capabilities?: Readonly<StudioCapabilities>;
  abstract readonly issuer: string;
  abstract readonly audience: string;
  abstract readonly clientId: string;
  abstract introspect(token: string): Promise<StudioToken | null>;
}

const scopes: readonly StudioDeviceScope[] = ['studio:self:read', 'studio:works:read', 'studio:works:submit'];

function identifier(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 &&
    Buffer.from(value, 'utf8').toString('utf8') === value;
}

// Check the trusted registration before resolving an external subject to a local account.
export function validStudioClaims(raw: unknown, as: StudioIntrospection): raw is Omit<StudioToken, 'boundUserId'> {
  if (!raw || typeof raw !== 'object') return false;
  const c = raw as Record<string, unknown>;
  const now = Date.now() / 1000;
  return c.active === true && c.token_use === 'access_token' &&
    (c.token_type === undefined || (typeof c.token_type === 'string' && c.token_type.toLowerCase() === 'bearer')) &&
    identifier(c.iss) && c.iss === as.issuer && identifier(c.aud) && c.aud === as.audience &&
    identifier(c.client_id) && c.client_id === as.clientId && identifier(c.sub) && identifier(c.sid) &&
    typeof c.exp === 'number' && Number.isSafeInteger(c.exp) && c.exp > now &&
    (c.nbf === undefined || (typeof c.nbf === 'number' && Number.isSafeInteger(c.nbf) && c.nbf <= now)) &&
    typeof c.scope === 'string';
}

export function isOpaqueStudioToken(token: string): boolean {
  return typeof token === 'string' && token.length <= 8192 && /^[A-Za-z0-9._~+/-]+=*$/.test(token) &&
    !/^[\w-]+\.[\w-]+\.[\w-]*$/.test(token) &&
    !/^[\w-]+\.[\w-]*\.[\w-]+\.[\w-]+\.[\w-]+$/.test(token);
}

function bearer(req: Request): string {
  // Node may discard duplicate Authorization fields in req.headers.
  const { authorization, cookie } = req.headersDistinct;
  if (cookie !== undefined || authorization?.length !== 1 || req.user ||
      'access_token' in req.query || req.body?.access_token !== undefined) {
    throw new UnauthorizedException();
  }
  const token = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(authorization[0])?.[1];
  if (!token || !isOpaqueStudioToken(token)) throw new UnauthorizedException();
  return token;
}

async function readStatus<T>(read: () => PromiseLike<T>): Promise<T> {
  try {
    return await read();
  } catch {
    throw new ServiceUnavailableException();
  }
}

@Injectable()
export class StudioAccess {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject(StudioIntrospection) private readonly as?: StudioIntrospection,
  ) {}

  capabilities(): StudioDeviceCapabilitiesV1 {
    const flags = this.as?.capabilities;
    return {
      protocolVersion: 1,
      deviceLoginEnabled: flags?.deviceLoginEnabled === true,
      exactReceiptsEnabled: flags?.exactReceiptsEnabled === true,
      newSubmissionsEnabled: flags?.newSubmissionsEnabled === true,
    };
  }

  async authorize(req: Request, required: StudioDeviceScope, ...additional: StudioDeviceScope[]): Promise<StudioDeviceSessionV1> {
    const token = bearer(req);
    const as = this.as;
    if (!as) throw new ServiceUnavailableException();
    const claims = await readStatus(() => as.introspect(token));
    if (!validStudioClaims(claims, as) || !identifier(claims.boundUserId)) {
      throw new UnauthorizedException();
    }

    const hash = createHash('sha256');
    for (const part of [claims.iss, claims.sub, claims.sid]) {
      hash.update(String(Buffer.byteLength(part)) + ':').update(part);
    }
    const bindingHash = hash.digest('hex');
    const row = await readStatus(() => this.prisma.studioDeviceSession.findUnique({
      where: { bindingHash },
      select: {
        id: true, userId: true, bindingHash: true, expiresAt: true, revokedAt: true, scopes: true,
        user: { select: { id: true, deletedAt: true, passwordResetRequired: true } },
      },
    }));
    const now = Date.now();
    if (!row || row.bindingHash !== bindingHash || row.userId !== claims.boundUserId ||
        row.user?.id !== row.userId || row.user.deletedAt !== null || row.user.passwordResetRequired !== false ||
        row.revokedAt !== null || !(row.expiresAt.getTime() > now) || claims.exp <= now / 1000) {
      throw new UnauthorizedException();
    }

    const granted = claims.scope.split(' ');
    const stored = row.scopes;
    const effective = scopes.filter(scope => granted.includes(scope) && Array.isArray(stored) && stored.includes(scope));
    if (![required, ...additional].every(scope => effective.includes(scope))) throw new ForbiddenException();
    return {
      protocolVersion: 1, userId: row.userId, sessionId: row.id,
      scopes: effective, sessionExpiresAt: row.expiresAt.toISOString(),
    };
  }
}

export type StudioRequest = Request & { studioSession: StudioDeviceSessionV1 };

@Injectable()
export class StudioMeGuard implements CanActivate {
  constructor(private readonly access: StudioAccess) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    const req = http.getRequest<StudioRequest>();
    req.studioSession = await this.access.authorize(req, 'studio:self:read');
    rejectAuthorId(req);
    return true;
  }
}

function rejectAuthorId(req: Request) {
  if ('authorId' in req.query || req.body?.authorId !== undefined) throw new BadRequestException();
}

@Injectable()
export class StudioWorksGuard implements CanActivate {
  constructor(private readonly access: StudioAccess) {}

  async canActivate(context: ExecutionContext) {
    const http = context.switchToHttp();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');
    const req = http.getRequest<StudioRequest>();
    const write = req.method === 'POST';
    req.studioSession = write
      ? await this.access.authorize(req, 'studio:works:read', 'studio:works:submit')
      : await this.access.authorize(req, 'studio:works:read');
    rejectAuthorId(req);
    const flags = this.access.capabilities();
    if (!(write ? flags.newSubmissionsEnabled : flags.exactReceiptsEnabled)) throw new ForbiddenException();
    return true;
  }
}
