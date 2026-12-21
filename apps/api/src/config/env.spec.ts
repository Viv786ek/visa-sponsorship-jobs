import { validateEnv } from './env';

const ok = {
  NODE_ENV: 'production',
  APP_URL: 'https://jobs.example.com',
  CORS_ORIGINS: 'https://jobs.example.com',
  DATABASE_URL: 'postgresql://u:p@db/x',
  REDIS_URL: 'rediss://cache:6379',
  JWT_SECRET: 'k'.repeat(40),
  INTERNAL_API_KEY: 'i'.repeat(30),
  S3_ACCESS_KEY_ID: 'a',
  S3_SECRET_ACCESS_KEY: 'b',
};

describe('production configuration', () => {
  it('accepts a complete one', () => expect(validateEnv(ok).NODE_ENV).toBe('production'));
  it('needs no storage account', () => expect(validateEnv({ ...ok, S3_ACCESS_KEY_ID: '', S3_SECRET_ACCESS_KEY: '' }).NODE_ENV).toBe('production'));
  it.each([
    ['example secrets', { JWT_SECRET: 'change-me-to-a-long-random-string-at-least-32-chars' }, /JWT_SECRET/],
    ['a localhost site address', { APP_URL: 'http://localhost:3000' }, /APP_URL/],
    ['half of the storage keys', { S3_ACCESS_KEY_ID: '' }, /S3_ACCESS_KEY_ID/],
    ['made-up jobs', { JOB_SOURCES_MODE: 'mock' }, /JOB_SOURCES_MODE/],
  ])('refuses to start with %s', (_n, bad, message) => expect(() => validateEnv({ ...ok, ...bad })).toThrow(message));
});
