import { createHmac } from 'crypto';
import { safeEqual } from '../common/auth';

const sign = (payload: string, secret: string) => createHmac('sha256', secret).update(`file:${payload}`).digest('base64url');

/** Short-lived token that lets a browser download one stored file, like a presigned S3 link. */
export function fileToken(key: string, name: string, expiresInSeconds: number, secret: string, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ key, name, exp: now + expiresInSeconds * 1000 })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

export function readFileToken(token: string, secret: string, now = Date.now()): { key: string; name: string } | null {
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(payload, secret))) return null;
  const { key, name, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { key: string; name: string; exp: number };
  return exp > now ? { key, name } : null;
}
