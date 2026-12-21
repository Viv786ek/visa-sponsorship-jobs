'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useApi, useToken } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';

export interface Me {
  email: string;
  emailVerified: string | null;
  hasPassword: boolean;
  emailEnabled: boolean;
}

export function useMe() {
  const api = useApi();
  const { ready } = useToken();
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), enabled: ready && !LOCAL_MODE, staleTime: 300_000 });
}

export function VerifyEmailBanner() {
  const api = useApi();
  const { data } = useMe();
  const resend = useMutation({
    mutationFn: () => api('/auth/resend-verification', { method: 'POST' }),
    onSuccess: () => toast.success(`Sent to ${data?.email}. Check spam if it is not there in a minute.`),
    onError: (e) => toast.error((e as Error).message),
  });
  if (!data || data.emailVerified || !data.emailEnabled) return null;
  return (
    <div className="mb-6 flex animate-rise flex-col gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm text-accent-foreground sm:flex-row sm:items-center">
      <MailCheck className="h-4 w-4 shrink-0" />
      <p className="flex-1">Confirm {data.email} to get match emails and to be able to reset your password.</p>
      <Button size="sm" variant="outline" onClick={() => resend.mutate()} disabled={resend.isPending || resend.isSuccess}>
        {resend.isSuccess ? 'Email sent' : 'Send the email again'}
      </Button>
    </div>
  );
}
