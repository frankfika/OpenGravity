import { Injectable } from '@nestjs/common';
import type { StudioDeviceScope } from '@secondplanet/shared-types';
import { isUUID } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';

const allowedScopes: readonly StudioDeviceScope[] = [
  'studio:self:read', 'studio:works:read', 'studio:works:submit',
];

@Injectable()
export class StudioDevicesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string) {
    const sessions = await this.prisma.studioDeviceSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true, deviceName: true, scopes: true, createdAt: true, lastUsedAt: true, expiresAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return sessions.map(({ id, deviceName, scopes, createdAt, lastUsedAt, expiresAt }) => ({
      id, deviceName, createdAt, lastUsedAt, expiresAt,
      scopes: Array.isArray(scopes) ? allowedScopes.filter(scope => scopes.includes(scope)) : [],
    }));
  }

  async revoke(userId: string, id: string): Promise<void> {
    if (!isUUID(id)) return;
    const now = new Date();
    await this.prisma.studioDeviceSession.updateMany({
      where: { id, userId, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now, revokedReason: 'user_revoked' },
    });
  }
}
