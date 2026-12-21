import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { AppConfig } from '../config/config.service';
import { CacheService } from '../core/cache.service';
import { PrismaService } from '../core/prisma.service';

export interface AuthUser {
  id: string;
  email: string;
  role: 'USER' | 'ADMIN';
  plan: 'FREE' | 'PRO' | 'TEAM';
}

export const IS_PUBLIC = 'isPublic';
export const IS_INTERNAL = 'isInternal';
/** Route is reachable without a user JWT. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Route is only reachable with the x-internal-key header (n8n, Next.js server). */
export const Internal = () => SetMetadata(IS_INTERNAL, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<Request & { user: AuthUser }>();
  return req.user;
});

export const sessionKey = (userId: string) => `sess:${userId}`;

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Global guard: JWT for user routes, shared key for internal routes. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /** Role, plan and revocation come from the database (cached for a minute), never from a week-old token. */
  private current(userId: string) {
    return this.cache.wrap(sessionKey(userId), 60, () =>
      this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true, plan: true, sessionVersion: true } }),
    );
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();

    if (this.reflector.getAllAndOverride<boolean>(IS_INTERNAL, targets)) {
      const key = req.headers['x-internal-key'];
      if (typeof key === 'string' && safeEqual(key, this.config.get('INTERNAL_API_KEY'))) return true;
      throw new UnauthorizedException('Invalid internal key');
    }

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const header = req.headers.authorization ?? '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException();
    let payload: { sub: string; sv?: number };
    try {
      payload = await this.jwt.verifyAsync(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    const user = await this.current(payload.sub);
    if (!user || user.sessionVersion !== (payload.sv ?? 0)) throw new UnauthorizedException('Your session has ended. Please sign in again.');
    req.user = { id: payload.sub, email: user.email, role: user.role, plan: user.plan };
    return true;
  }
}
