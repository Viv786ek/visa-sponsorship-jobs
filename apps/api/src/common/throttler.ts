import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerGuard, type ThrottlerStorage } from '@nestjs/throttler';
import type { Request } from 'express';
import { CacheService } from '../core/cache.service';
import { type AuthUser, safeEqual } from './auth';

/** Counters live in Redis so limits hold across restarts and multiple API instances. */
export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(private readonly cache: CacheService) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, name: string) {
    const k = `throttle:${name}:${key}`;
    const result = (await this.cache.client.eval(
      "local c = redis.call('INCR', KEYS[1]) if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end return {c, redis.call('PTTL', KEYS[1])}",
      1,
      k,
      ttl,
    ).catch(() => null)) as [number, number] | null;
    // Redis down: let requests through rather than taking the whole API offline.
    const [hits, pttl] = result ?? [0, ttl];
    const seconds = Math.max(1, Math.ceil(pttl / 1000));
    const isBlocked = hits > limit;
    return { totalHits: hits, timeToExpire: seconds, isBlocked, timeToBlockExpire: isBlocked ? Math.max(seconds, Math.ceil(blockDuration / 1000)) : 0 };
  }
}

/** Our own Next.js server or n8n, proven by the shared key. */
function trusted(req: Request): boolean {
  const key = req.headers['x-internal-key'];
  const internal = process.env.INTERNAL_API_KEY;
  return typeof key === 'string' && !!internal && safeEqual(key, internal);
}

/**
 * Limits per signed-in user, otherwise per client IP. Sign-in requests arrive through the Next.js
 * server, which forwards the real client address together with the internal key; without this every
 * visitor would share one limit.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Request & { user?: AuthUser }): Promise<string> {
    if (req.user) return `u:${req.user.id}`;
    const ip = req.headers['x-client-ip'];
    if (typeof ip === 'string' && trusted(req)) return `ip:${ip.slice(0, 64)}`;
    return `ip:${req.ip}`;
  }

  protected async shouldSkip(ctx: ExecutionContext): Promise<boolean> {
    return ctx.switchToHttp().getRequest<Request>().path === '/health';
  }
}
