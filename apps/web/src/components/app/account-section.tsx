'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Loader2, LogOut, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useMe } from '@/components/app/verify-email-banner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, useConfirm } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { download, useApi, useToken } from '@/lib/api';
import { LOCAL_MODE, useAppSession } from '@/lib/session';

/** Password, sessions, data export and deletion. The browser edition only has export; "Clear my data" is in the menu. */
export function AccountSection() {
  const api = useApi();
  const { ready } = useToken();
  const session = useAppSession();
  const me = useMe();
  const [confirm, confirmDialog] = useConfirm();
  const [deleting, setDeleting] = useState(false);
  const usage = useQuery({ queryKey: ['usage'], queryFn: () => api<{ plan: string; aiEnabled: boolean; used: number; limit: number }>('/account/usage'), enabled: ready && !LOCAL_MODE });
  const onError = (e: Error) => toast.error(e.message);

  const exportData = useMutation({
    mutationFn: () => api<unknown>('/account/export'),
    onSuccess: (data) => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      download(url, 'job-copilot-data.json');
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
    onError,
  });
  const password = useMutation({
    mutationFn: (b: { currentPassword?: string; newPassword: string }) => api('/account/password', { method: 'PUT', body: JSON.stringify(b) }),
    onSuccess: () => {
      toast.success('Password changed. Sign in again with the new one.');
      session.signOut();
    },
    onError,
  });
  const signOutAll = useMutation({ mutationFn: () => api('/account/sign-out-everywhere', { method: 'POST' }), onSuccess: () => session.signOut(), onError });
  const remove = useMutation({
    mutationFn: (b: { confirmEmail: string; password?: string }) => api('/account', { method: 'DELETE', body: JSON.stringify(b) }),
    onSuccess: () => session.signOut(),
    onError,
  });

  const exportButton = (
    <Button variant="outline" onClick={() => exportData.mutate()} disabled={exportData.isPending}>
      {exportData.isPending ? <Loader2 className="animate-spin" /> : <Download />} Download my data
    </Button>
  );

  if (LOCAL_MODE)
    return (
      <Card>
        <CardHeader>
          <CardTitle>Your data</CardTitle>
          <CardDescription>Everything is stored in this browser only. Download a copy before you clear it or switch computers.</CardDescription>
        </CardHeader>
        <CardContent>{exportButton}</CardContent>
      </Card>
    );

  const hasPassword = me.data?.hasPassword ?? true;
  return (
    <>
      {usage.data?.aiEnabled && (
        <Card>
          <CardHeader>
            <CardTitle>AI writing this month</CardTitle>
            <CardDescription className="tnum">
              {usage.data.used} of {usage.data.limit} requests used. After that, documents are written without AI.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Progress label="AI requests used" value={(usage.data.used / Math.max(1, usage.data.limit)) * 100} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Account</CardTitle>
          <CardDescription>{me.data?.email}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              password.mutate({ ...(hasPassword ? { currentPassword: String(f.get('current')) } : {}), newPassword: String(f.get('next')) });
            }}
          >
            {/* Lets password managers attach the change to the right account. */}
            <input type="email" autoComplete="username" value={me.data?.email ?? ''} readOnly hidden />
            {hasPassword && (
              <div className="space-y-1.5">
                <Label htmlFor="current">Current password</Label>
                <Input id="current" name="current" type="password" required autoComplete="current-password" />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="next">{hasPassword ? 'New password' : 'Set a password'}</Label>
              <Input id="next" name="next" type="password" required minLength={8} autoComplete="new-password" />
              <p className="text-xs text-muted-foreground">At least 8 characters. Changing it signs you out on every device.</p>
            </div>
            <Button type="submit" variant="outline" disabled={password.isPending}>
              {password.isPending && <Loader2 className="animate-spin" />} {hasPassword ? 'Change password' : 'Set password'}
            </Button>
          </form>
          <div className="flex flex-wrap gap-2 border-t pt-6">
            {exportButton}
            <Button
              variant="outline"
              disabled={signOutAll.isPending}
              onClick={async () => (await confirm({ title: 'Sign out everywhere?', description: 'Every device signed in to your account, including this one, will need to sign in again.', confirm: 'Sign out everywhere' })) && signOutAll.mutate()}
            >
              <LogOut /> Sign out everywhere
            </Button>
            <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 /> Delete account
            </Button>
          </div>
        </CardContent>
      </Card>
      {confirmDialog}
      <Dialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete your account?"
        description="Your profile, resumes, applications and documents are removed for good. This cannot be undone."
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleting(false)}>
              Keep my account
            </Button>
            <Button type="submit" form="delete-account" variant="destructive" disabled={remove.isPending}>
              {remove.isPending && <Loader2 className="animate-spin" />} Delete account
            </Button>
          </>
        }
      >
        <form
          id="delete-account"
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            remove.mutate({ confirmEmail: String(f.get('email')), ...(hasPassword ? { password: String(f.get('password')) } : {}) });
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="del-email">Type {me.data?.email} to confirm</Label>
            <Input id="del-email" name="email" type="email" required autoComplete="off" />
          </div>
          {hasPassword && (
            <div className="space-y-1.5">
              <Label htmlFor="del-password">Password</Label>
              <Input id="del-password" name="password" type="password" required autoComplete="current-password" />
            </div>
          )}
        </form>
      </Dialog>
    </>
  );
}
