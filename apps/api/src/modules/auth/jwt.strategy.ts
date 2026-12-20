import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

// AuthService issues this claim set for all web login providers and refreshes.
const webAccessClaims = new Set(['sub', 'email', 'role', 'iat', 'exp', 'nbf']);

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
    });
  }

  async validate(payload: Record<string, unknown>) {
    if (!payload || typeof payload.sub !== 'string' || !payload.sub.trim() ||
        typeof payload.email !== 'string' || typeof payload.role !== 'string' ||
        Object.keys(payload).some(claim => !webAccessClaims.has(claim))) {
      throw new UnauthorizedException('Invalid web access token');
    }
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deletedAt: null },
      select: { id: true, email: true, role: true },
    });
    if (!user) {
      throw new UnauthorizedException('Account is disabled or unavailable');
    }

    // Read role/email from the database so a downgrade or profile change takes
    // effect immediately instead of waiting for the access token to expire.
    return { userId: user.id, email: user.email, role: user.role };
  }
}
