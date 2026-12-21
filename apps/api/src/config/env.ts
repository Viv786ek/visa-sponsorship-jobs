import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  /** Sites allowed to call the API from a browser, comma separated. Defaults to APP_URL. */
  CORS_ORIGINS: z.string().optional(),

  /** The API's own public address, for download links. Render sets RENDER_EXTERNAL_URL by itself. */
  API_PUBLIC_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  /** Shared secret used by the Next.js Auth.js server and n8n to call internal endpoints. */
  INTERNAL_API_KEY: z.string().min(24),

  /** Without S3 keys, files are kept in the database. */
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().default('job-copilot'),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  AI_PRIMARY_PROVIDER: z.enum(['openai', 'anthropic', 'gemini', 'local']).default('gemini'),
  AI_FALLBACK_PROVIDERS: z.string().default('local,openai,anthropic'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default('gpt-4.1-mini'),
  OPENAI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-5-5'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  /** Any OpenAI-compatible endpoint: Ollama (http://localhost:11434/v1), LM Studio, Groq, OpenRouter free models. */
  OPENAI_COMPAT_BASE_URL: z.string().url().optional(),
  OPENAI_COMPAT_API_KEY: z.string().optional(),
  OPENAI_COMPAT_MODEL: z.string().default('llama3.1:8b'),
  AI_CACHE_TTL_SECONDS: z.coerce.number().default(60 * 60 * 24 * 7),

  /**
   * Address of the published job data (GitHub Pages). When set, jobs are imported from there instead of
   * collected by this server, which a small or sleeping host cannot do.
   */
  JOB_FEED_URL: z.string().url().optional().or(z.literal('')),

  // Job sources: all optional. Keyless sources always run; these add coverage when present.
  FIRECRAWL_API_KEY: z.string().optional(),
  PLAYWRIGHT_ENABLED: z.enum(['true', 'false']).default('false'),
  JOOBLE_API_KEY: z.string().optional(),
  REED_API_KEY: z.string().optional(),
  USAJOBS_API_KEY: z.string().optional(),
  USAJOBS_EMAIL: z.string().optional(),
  ADZUNA_APP_ID: z.string().optional(),
  ADZUNA_APP_KEY: z.string().optional(),

  N8N_WEBHOOK_BASE_URL: z.string().optional(),

  /** Any SMTP provider (Resend, Brevo, SES, Postmark). Without it, emails are skipped and logged. */
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('Job Copilot <no-reply@localhost>'),

  /** Number of reverse proxies in front of the API (Fly/Railway: 1, Render: 3). Needed for per-IP rate limits. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  /** Run background jobs inside the API process, so a small deployment needs only one service. */
  RUN_WORKER: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  /** Slack or Discord incoming webhook that hears about unexpected errors. */
  ERROR_WEBHOOK_URL: z.string().url().optional().or(z.literal('')),

  FREE_PLAN_MONTHLY_AI_CALLS: z.coerce.number().default(50),
  ENABLE_SCHEDULER: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof EnvSchema>;

/** Development defaults that would be dangerous or silently broken in production. */
function productionProblems(env: Env, raw: Record<string, unknown>): string[] {
  const out: string[] = [];
  for (const k of ['JWT_SECRET', 'INTERNAL_API_KEY'] as const) if (/change-me/i.test(env[k])) out.push(`${k} is still the example value`);
  for (const k of ['APP_URL', 'CORS_ORIGINS'] as const) if (/localhost|127\.0\.0\.1/.test(env[k] ?? '')) out.push(`${k} points to localhost`);
  if (!env.S3_ACCESS_KEY_ID !== !env.S3_SECRET_ACCESS_KEY) out.push('only one of S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY is set');
  if (raw.JOB_SOURCES_MODE === 'mock') out.push('JOB_SOURCES_MODE=mock serves made-up jobs');
  return out;
}

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const problems = parsed.data.NODE_ENV === 'production' ? productionProblems(parsed.data, raw) : [];
  if (problems.length) throw new Error(`Not safe for production:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return parsed.data;
}
