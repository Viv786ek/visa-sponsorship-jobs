/**
 * Starts the built web app on a host. Derives two server-side addresses, so each is entered once:
 *   AUTH_URL          from NEXT_PUBLIC_SITE_URL
 *   API_INTERNAL_URL  from API_HOSTPORT, the API's address on Render's private network (paid plans only)
 */
import { createRequire } from 'node:module';

const env = process.env;
env.NODE_ENV = 'production';
env.AUTH_URL ||= env.NEXT_PUBLIC_SITE_URL;
if (env.API_HOSTPORT) env.API_INTERNAL_URL ||= `http://${env.API_HOSTPORT}`;

const missing = ['AUTH_SECRET', 'INTERNAL_API_KEY', 'AUTH_URL', 'NEXT_PUBLIC_API_URL'].filter((k) => !env[k]);
if (missing.length) {
  console.error(`Cannot start, missing: ${missing.join(', ')}`);
  process.exit(1);
}

// On a free plan both services sleep. Waking the API now lets it start while the visitor's page loads.
fetch(`${env.NEXT_PUBLIC_API_URL}/health`).catch(() => {});

process.argv = [process.argv[0], 'next', 'start', '-H', '0.0.0.0', '-p', env.PORT || '3000'];
createRequire(import.meta.url)('next/dist/bin/next');
