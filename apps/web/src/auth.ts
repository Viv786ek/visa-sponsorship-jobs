import NextAuth, { CredentialsSignin, type NextAuthConfig } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import GitHub from 'next-auth/providers/github';
import Google from 'next-auth/providers/google';

const API_URL = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const TOKEN_TTL_MS = 6.5 * 24 * 3600 * 1000; // a little under the API's 7d JWT expiry

interface ApiAuthResult {
  accessToken: string;
  user: { id: string; email: string; name: string | null; image: string | null; plan: string };
}

class SignInFailed extends CredentialsSignin {
  constructor(public code: string) {
    super();
  }
}

class ApiFailure extends Error {
  constructor(
    public status: number,
    path: string,
  ) {
    super(`API ${path} failed: ${status}`);
  }
}

/**
 * The visitor's address. Each proxy appends the address it saw, and the left end can be forged, so count
 * back as many entries as there are proxies in front of us (TRUST_PROXY, same meaning as in the API).
 */
const PROXIES = Math.max(1, Number(process.env.TRUST_PROXY) || 1);
function ipOf(h: Headers) {
  const seen = (h.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return seen[Math.max(0, seen.length - PROXIES)];
}

/** Whether the OAuth provider itself confirmed this email. */
async function providerVerified(provider: string, email: string, profile: { email_verified?: boolean | null } | undefined, accessToken?: string): Promise<boolean> {
  if (provider === 'google') return profile?.email_verified === true;
  if (provider === 'github' && accessToken) {
    const res = await fetch('https://api.github.com/user/emails', {
      headers: { authorization: `Bearer ${accessToken}`, accept: 'application/vnd.github+json', 'user-agent': 'job-copilot' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return false;
    const emails = (await res.json()) as Array<{ email: string; verified: boolean }>;
    return emails.some((e) => e.verified && e.email.toLowerCase() === email.toLowerCase());
  }
  return false;
}

async function apiPost<T>(path: string, body: unknown, clientIp?: string): Promise<T> {
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-internal-key': process.env.INTERNAL_API_KEY ?? '',
      // Rate limits count per visitor, not per Next.js server.
      ...(clientIp ? { 'x-client-ip': clientIp } : {}),
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    // A sleeping free host takes about a minute to answer its first request.
    signal: AbortSignal.timeout(100_000),
  });
  if (!res.ok) throw new ApiFailure(res.status, path);
  return res.json() as Promise<T>;
}

const providers: NextAuthConfig['providers'] = [
  Credentials({
    credentials: { email: { label: 'Email', type: 'email' }, password: { label: 'Password', type: 'password' } },
    async authorize(credentials, request) {
      if (!credentials?.email || !credentials?.password) return null;
      try {
        const r = await apiPost<ApiAuthResult>('/auth/login', { email: credentials.email, password: credentials.password }, ipOf(request.headers));
        return { id: r.user.id, email: r.user.email, name: r.user.name, image: r.user.image, accessToken: r.accessToken, plan: r.user.plan };
      } catch (e) {
        const status = e instanceof ApiFailure ? e.status : 503;
        if (status === 401 || status === 400) return null;
        throw new SignInFailed(status === 429 ? 'rate_limited' : 'unavailable');
      }
    },
  }),
];
if (process.env.AUTH_GOOGLE_ID) providers.push(Google);
if (process.env.AUTH_GITHUB_ID) providers.push(GitHub);

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers,
  session: { strategy: 'jwt' },
  pages: { signIn: '/login', error: '/login' },
  trustHost: true,
  callbacks: {
    async jwt({ token, user, account, profile }) {
      if (account && user) {
        if (account.provider === 'credentials') {
          token.accessToken = user.accessToken;
          token.plan = user.plan;
        } else {
          // Exchange the OAuth identity for an API token (server-to-server, internal key).
          const r = await apiPost<ApiAuthResult>(
            '/auth/oauth',
            {
              email: user.email,
              emailVerified: await providerVerified(account.provider, user.email ?? '', profile, account.access_token),
              name: user.name,
              image: user.image,
              provider: account.provider,
              providerAccountId: account.providerAccountId,
            },
          );
          token.accessToken = r.accessToken;
          token.plan = r.user.plan;
          token.sub = r.user.id;
        }
        token.accessTokenExpires = Date.now() + TOKEN_TTL_MS;
      }
      // Expired API token -> force re-login rather than sending a dead token.
      if (token.accessTokenExpires && Date.now() > token.accessTokenExpires) return null;
      return token;
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken as string;
      session.user.id = token.sub as string;
      session.user.plan = (token.plan as string) ?? 'FREE';
      return session;
    },
    authorized({ auth: session, request }) {
      const protectedPaths = ['/dashboard', '/discover', '/resumes', '/jobs', '/saved', '/insights', '/analyzer', '/applications', '/documents', '/settings'];
      const isProtected = protectedPaths.some((p) => request.nextUrl.pathname.startsWith(p));
      return isProtected ? !!session?.user : true;
    },
  },
});
