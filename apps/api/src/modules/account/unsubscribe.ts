import { createHmac } from 'crypto';
import { safeEqual } from '../../common/auth';

const sign = (userId: string, secret: string) => createHmac('sha256', secret).update(`unsubscribe:${userId}`).digest('base64url');

/** Signed, non-expiring token that can only turn digest emails off. */
export const unsubscribeToken = (userId: string, secret: string) => `${userId}.${sign(userId, secret)}`;

export function readUnsubscribeToken(token: string, secret: string): string | null {
  const [userId, sig] = token.split('.');
  return userId && sig && safeEqual(sig, sign(userId, secret)) ? userId : null;
}
