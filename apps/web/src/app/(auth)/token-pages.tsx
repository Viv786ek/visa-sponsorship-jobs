'use client';

import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';
import { FormError, PasswordInput } from './auth-form';
import { AuthShell } from './auth-shell';

function useSubmit(path: string) {
  const [state, setState] = useState<{ busy: boolean; done: boolean; error: string | null }>({ busy: false, done: false, error: null });
  const submit = async (body: unknown) => {
    setState({ busy: true, done: false, error: null });
    try {
      await apiFetch(path, undefined, { method: 'POST', body: JSON.stringify(body) });
      setState({ busy: false, done: true, error: null });
    } catch (e) {
      setState({ busy: false, done: false, error: (e as Error).message });
    }
  };
  return { ...state, submit };
}

const link = (href: string, label: string) => (
  <Button asChild className="w-full">
    <Link href={href}>{label}</Link>
  </Button>
);

const NoAccounts = () => (
  <AuthShell title="No accounts in this edition" description="Everything runs in your browser, so there is no password or email to manage.">
    {link('/dashboard', 'Open the app')}
  </AuthShell>
);

export function ForgotPassword() {
  const { busy, done, error, submit } = useSubmit('/auth/forgot-password');
  if (LOCAL_MODE) return <NoAccounts />;
  if (done)
    return (
      <AuthShell title="Check your email" description="If there is an account for that address, a link to choose a new password is on its way. It works for one hour.">
        {link('/login', 'Back to sign in')}
      </AuthShell>
    );
  return (
    <AuthShell title="Reset your password" description="Enter your account email and we’ll send you a link.">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ email: new FormData(e.currentTarget).get('email') });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <FormError>{error}</FormError>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Send the link
        </Button>
      </form>
    </AuthShell>
  );
}

export function ResetPassword() {
  const token = useSearchParams().get('token') ?? '';
  const { busy, done, error, submit } = useSubmit('/auth/reset-password');
  if (LOCAL_MODE) return <NoAccounts />;
  if (done)
    return (
      <AuthShell title="Password changed" description="You were signed out on every device. Sign in with the new password.">
        {link('/login', 'Sign in')}
      </AuthShell>
    );
  return (
    <AuthShell title="Choose a new password">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ token, password: new FormData(e.currentTarget).get('password') });
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="password">New password</Label>
          <PasswordInput id="password" name="password" required minLength={8} autoComplete="new-password" />
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        <FormError>{error ?? (token ? null : 'This link is incomplete. Open it again from the email.')}</FormError>
        <Button type="submit" className="w-full" disabled={busy || !token}>
          {busy && <Loader2 className="animate-spin" />} Save password
        </Button>
        {(error || !token) && (
          <Link href="/forgot-password" className="block text-sm text-primary hover:underline">
            Request a new link
          </Link>
        )}
      </form>
    </AuthShell>
  );
}

interface TokenActionProps {
  path: string;
  title: string;
  description: string;
  button: string;
  doneTitle: string;
  doneText: string;
  next: { href: string; label: string };
}

/** A click is required: mail scanners open links automatically and would otherwise use them up. */
export function TokenAction({ path, title, description, button, doneTitle, doneText, next }: TokenActionProps) {
  const token = useSearchParams().get('token') ?? '';
  const { busy, done, error, submit } = useSubmit(path);
  if (LOCAL_MODE) return <NoAccounts />;
  if (done)
    return (
      <AuthShell title={doneTitle} description={doneText}>
        {link(next.href, next.label)}
      </AuthShell>
    );
  return (
    <AuthShell title={title} description={description}>
      <div className="space-y-4">
        <FormError>{error ?? (token ? null : 'This link is incomplete. Open it again from the email.')}</FormError>
        <Button className="w-full" disabled={busy || !token} onClick={() => void submit({ token })}>
          {busy && <Loader2 className="animate-spin" />} {button}
        </Button>
      </div>
    </AuthShell>
  );
}
