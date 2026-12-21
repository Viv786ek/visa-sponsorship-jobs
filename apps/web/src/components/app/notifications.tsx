'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, Briefcase, CalendarClock, FileCheck2, MailWarning } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { EmptyState, ErrorState } from '@/components/app/shared';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/progress';
import { useApi, useToken } from '@/lib/api';
import { cn, relativeDays } from '@/lib/utils';

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
  data?: { jobId?: string; applicationId?: string; resumeId?: string; count?: number } | null;
}

const ICON: Record<string, typeof Bell> = { NEW_MATCHES: Briefcase, FOLLOW_UP_DUE: MailWarning, INTERVIEW_REMINDER: CalendarClock, DOCS_READY: FileCheck2, RESUME_PARSED: FileCheck2 };

function target(n: Notification): string {
  if (n.type === 'RESUME_PARSED') return '/resumes';
  if (n.type === 'NEW_MATCHES' && (n.data?.count ?? 1) > 1) return '/jobs';
  if (n.data?.applicationId) return `/applications?open=${n.data.applicationId}`;
  if (n.data?.jobId) return `/jobs/view?id=${n.data.jobId}`;
  return '/dashboard';
}

export function NotificationBell() {
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const unread = useQuery({ queryKey: ['notifications', 'count'], queryFn: () => api<{ count: number }>('/notifications/unread-count'), enabled: ready, refetchInterval: 60_000 });
  const list = useQuery({ queryKey: ['notifications', 'list'], queryFn: () => api<Notification[]>('/notifications'), enabled: ready && open });
  const read = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const count = unread.data?.count ?? 0;

  return (
    <>
      <Button variant="ghost" size="icon" className="relative" onClick={() => setOpen(true)} aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}>
        {count ? <BellRing /> : <Bell />}
        {count > 0 && (
          <span className="tnum absolute right-1 top-1 flex h-4 min-w-4 animate-in zoom-in-50 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
            {count > 9 ? '9+' : count}
          </span>
        )}
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Notifications"
        className="max-w-md"
        footer={
          count > 0 && (
            <Button variant="outline" onClick={() => read.mutate('all')} disabled={read.isPending}>
              Mark all as read
            </Button>
          )
        }
      >
        {list.isLoading && (
          <div className="space-y-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        )}
        {list.error && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
        {list.data?.length === 0 && <EmptyState icon={Bell} title="You’re up to date" description="New matches, follow-ups that are due and interview reminders show up here." />}
        <ul className="-mx-2 space-y-1">
          {list.data?.map((n) => {
            const Icon = ICON[n.type] ?? Bell;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (!n.readAt) read.mutate(n.id);
                    setOpen(false);
                    router.push(target(n));
                  }}
                  className={cn('flex w-full gap-3 rounded-lg p-3 text-left transition-colors hover:bg-secondary', !n.readAt && 'bg-accent/60')}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{n.title}</span>
                    <span className="block text-sm text-muted-foreground">{n.body}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{relativeDays(n.createdAt)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
  );
}
