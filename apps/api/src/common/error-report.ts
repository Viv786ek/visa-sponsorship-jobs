import { Logger } from '@nestjs/common';

const logger = new Logger('ErrorReport');
const lastSent = new Map<string, number>();
const QUIET_MS = 10 * 60_000;

/**
 * Posts unexpected errors to ERROR_WEBHOOK_URL (a Slack or Discord incoming webhook), so someone hears about
 * them without reading logs. The same error is sent at most every ten minutes. Only the place and the first line
 * of the error leave the server, with emails and ids masked: never request bodies or query strings.
 */
export function reportError(where: string, error: unknown, now = Date.now()): Promise<boolean> {
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return Promise.resolve(false);
  const text = `[${process.env.NODE_ENV ?? 'development'}] ${mask(where)}: ${mask(firstLine(error))}`;
  if (now - (lastSent.get(text) ?? -Infinity) < QUIET_MS) return Promise.resolve(false);
  if (lastSent.size > 500) lastSent.clear();
  lastSent.set(text, now);
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(new URL(url).hostname.endsWith('discord.com') ? { content: text } : { text }),
    signal: AbortSignal.timeout(5000),
  }).then(
    (r) => r.ok,
    (e: Error) => {
      logger.warn(`Could not send an error report: ${e.message}`);
      return false;
    },
  );
}

function firstLine(e: unknown): string {
  const s = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  // Prisma puts the useful part last, after a code excerpt.
  return (s.trim().split('\n').filter(Boolean).pop() ?? s).slice(0, 300);
}

function mask(s: string): string {
  return s
    .replace(/\?.*$/, '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
    .replace(/\b(c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f-]{27})\b/g, '<id>');
}
