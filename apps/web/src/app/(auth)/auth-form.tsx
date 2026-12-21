'use client';

import { Eye, EyeOff, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';
import { AuthShell } from './auth-shell';

/** Only same-site paths, so a crafted link cannot send someone elsewhere after signing in. */
function safePath(v: string | null): string | null {
  if (!v) return null;
  try {
    const u = new URL(v, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search : null;
  } catch {
    return null;
  }
}

export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className="pr-11" />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function FormError({ children }: { children?: string | null }) {
  return children ? (
    <p role="alert" className="animate-rise rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {children}
    </p>
  ) : null;
}

export function AuthForm({ mode, oauth }: { mode: 'login' | 'register'; oauth: { google: boolean; github: boolean } }) {
  const router = useRouter();
  const params = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(params.get('error') ? 'That sign-in did not go through. Try again, or use your email and password.' : null);
  const home = mode === 'register' ? '/discover' : '/dashboard';

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email'));
    const password = String(form.get('password'));
    setLoading(true);
    setError(null);
    try {
      if (mode === 'register') {
        await apiFetch('/auth/register', undefined, {
          method: 'POST',
          body: JSON.stringify({ email, password, name: String(form.get('name') || '').trim() || undefined, acceptTerms: form.get('terms') === 'on' }),
        });
      }
      const res = await signIn('credentials', { email, password, redirect: false });
      if (res?.error) {
        throw new Error(
          res.code === 'rate_limited'
            ? 'Too many attempts. Wait a minute and try again.'
            : res.code === 'unavailable'
              ? 'Sign-in is temporarily unavailable. Try again in a moment.'
              : 'That email and password don’t match an account.',
        );
      }
      router.push(safePath(params.get('callbackUrl')) ?? home);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setLoading(false);
    }
  }

  if (LOCAL_MODE) {
    return (
      <AuthShell title="No account needed" description="This edition runs entirely in your browser. Your resume, applications and documents are stored only here.">
        <Button asChild className="w-full">
          <Link href="/discover">Match my resume</Link>
        </Button>
      </AuthShell>
    );
  }

  const social = (provider: 'google' | 'github', name: string) => (
    <Button variant="outline" onClick={() => signIn(provider, { callbackUrl: safePath(params.get('callbackUrl')) ?? home })}>
      Continue with {name}
    </Button>
  );

  return (
    <AuthShell
      title={mode === 'login' ? 'Sign in' : 'Create your account'}
      description={mode === 'login' ? 'Pick up where you left off.' : 'Add your resume next and see your first matches.'}
    >
      {(oauth.google || oauth.github) && (
        <>
          <div className="grid gap-2">
            {oauth.google && social('google', 'Google')}
            {oauth.github && social('github', 'GitHub')}
          </div>
          {mode === 'register' && <p className="mt-3 text-xs text-muted-foreground">Continuing means you accept the terms and privacy policy linked below.</p>}
          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or use your email</div>
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        {mode === 'register' && (
          <div className="space-y-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" autoComplete="name" maxLength={100} />
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between">
            <Label htmlFor="password">Password</Label>
            {mode === 'login' && (
              <Link className="text-sm text-primary hover:underline" href="/forgot-password">
                Forgot it?
              </Link>
            )}
          </div>
          <PasswordInput id="password" name="password" required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          {mode === 'register' && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
        </div>
        {mode === 'register' && (
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" name="terms" required className="mt-0.5 h-4 w-4 accent-primary" />
            <span>
              I accept the{' '}
              <Link className="text-primary hover:underline" href="/terms" target="_blank">
                terms
              </Link>{' '}
              and{' '}
              <Link className="text-primary hover:underline" href="/privacy" target="_blank">
                privacy policy
              </Link>
              .
            </span>
          </label>
        )}
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full" disabled={loading}>
          {loading && <Loader2 className="animate-spin" />}
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        {mode === 'login' ? 'New here? ' : 'Already have an account? '}
        <Link className="font-medium text-primary hover:underline" href={mode === 'login' ? '/register' : '/login'}>
          {mode === 'login' ? 'Create an account' : 'Sign in'}
        </Link>
      </p>
    </AuthShell>
  );
}
