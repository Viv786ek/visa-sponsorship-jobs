'use client';

import { APPLICATION_STATUSES, type ApplicationStatus } from '@copilot/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, ClipboardList, Columns3, List, MailWarning, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApplicationSheet, followUpDue } from '@/components/app/application-sheet';
import { EmptyState, ErrorState, PageHeader } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/progress';
import { useApi, useToken } from '@/lib/api';
import type { Application } from '@/lib/types';
import { cn, formatDate, formatDateTime, STATUS_LABEL } from '@/lib/utils';

/** Board columns. Closed statuses share the last one so nothing is ever off the board. */
const COLUMNS: Array<{ key: ApplicationStatus; label: string; holds: ApplicationStatus[] }> = [
  { key: 'DRAFT', label: 'To apply', holds: ['DRAFT'] },
  { key: 'APPLIED', label: 'Applied', holds: ['APPLIED'] },
  { key: 'SCREENING', label: 'Screening', holds: ['SCREENING'] },
  { key: 'INTERVIEWING', label: 'Interviewing', holds: ['INTERVIEWING'] },
  { key: 'OFFER', label: 'Offer', holds: ['OFFER', 'ACCEPTED'] },
  { key: 'REJECTED', label: 'Closed', holds: ['REJECTED', 'WITHDRAWN', 'GHOSTED'] },
];
const TONE: Record<string, 'secondary' | 'default' | 'success' | 'warning' | 'outline'> = {
  DRAFT: 'outline', APPLIED: 'secondary', SCREENING: 'secondary', INTERVIEWING: 'default', OFFER: 'success', ACCEPTED: 'success', REJECTED: 'outline', WITHDRAWN: 'outline', GHOSTED: 'outline',
};

export default function ApplicationsPage() {
  return (
    <Suspense>
      <Tracker />
    </Suspense>
  );
}

function Tracker() {
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<'board' | 'list'>(params.get('status') ? 'list' : 'board');
  // Cards can't be dragged by touch, so phones start with the list.
  useEffect(() => {
    if (window.matchMedia('(max-width: 639px)').matches) setView('list');
  }, []);
  const [status, setStatus] = useState(params.get('status') ?? '');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const openId = params.get('open');

  const list = useQuery({ queryKey: ['applications'], queryFn: () => api<Application[]>('/applications'), enabled: ready });
  const term = q.trim().toLowerCase();
  const all = list.data ?? [];
  const shown = all.filter((a) => (view === 'board' || !status || a.status === status) && (!term || `${a.company} ${a.role}`.toLowerCase().includes(term)));
  const selected = openId ? all.find((a) => a.id === openId) ?? null : null;
  const show = (id: string | null) => router.replace(id ? `/applications?open=${id}` : '/applications', { scroll: false });

  const move = useMutation({
    mutationFn: ({ id, to }: { id: string; to: ApplicationStatus }) => api(`/applications/${id}`, { method: 'PATCH', body: JSON.stringify({ status: to }) }),
    onMutate: async ({ id, to }) => {
      await qc.cancelQueries({ queryKey: ['applications'] });
      const before = qc.getQueryData<Application[]>(['applications']);
      qc.setQueryData<Application[]>(['applications'], (x) => x?.map((a) => (a.id === id ? { ...a, status: to } : a)));
      return { before };
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(['applications'], ctx?.before);
      toast.error((e as Error).message);
    },
    onSettled: () => ['applications', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })),
  });

  return (
    <>
      <PageHeader
        title="Applications"
        description="Drag a card, or open it, to change its status. Add interviews, notes and follow-ups inside."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add application
          </Button>
        }
      />

      <ApplicationSheet app={selected} open={adding || !!selected} onClose={() => (setAdding(false), selected && show(null))} />

      {list.error && !list.data && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
      {!list.data && !list.error && (
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          {COLUMNS.map((c) => (
            <Skeleton key={c.key} className="h-64" />
          ))}
        </div>
      )}

      {list.data && !all.length && (
        <EmptyState
          icon={ClipboardList}
          title="Track your first application"
          description="Use “Track application” on any job, or add one you already sent. We’ll remind you when it’s time to follow up."
          action={
            <>
              <Button onClick={() => setAdding(true)}>Add application</Button>
              <Button variant="outline" asChild>
                <Link href="/jobs">Browse jobs</Link>
              </Button>
            </>
          }
        />
      )}

      {all.length > 0 && (
        <>
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input type="search" aria-label="Search applications" placeholder="Company or role" value={q} onChange={(e) => setQ(e.target.value)} className="bg-card sm:max-w-xs" />
            {view === 'list' && (
              <NativeSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="sm:max-w-[180px]">
                <option value="">All statuses</option>
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </NativeSelect>
            )}
            <div className="flex rounded-md border bg-card p-0.5 sm:ml-auto" role="group" aria-label="View">
              {([['board', 'Board', Columns3], ['list', 'List', List]] as const).map(([v, label, Icon]) => (
                <Button key={v} size="sm" variant={view === v ? 'secondary' : 'ghost'} aria-pressed={view === v} onClick={() => setView(v)} className="flex-1">
                  <Icon /> {label}
                </Button>
              ))}
            </div>
          </div>

          {view === 'board' ? (
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:-mx-8 sm:px-8 xl:mx-0 xl:grid xl:grid-cols-6 xl:px-0">
              {COLUMNS.map((col) => {
                const cards = shown.filter((a) => col.holds.includes(a.status));
                return (
                  <section
                    key={col.key}
                    aria-label={col.label}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(col.key);
                    }}
                    onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
                    onDrop={(e) => {
                      e.preventDefault();
                      const a = all.find((x) => x.id === dragged);
                      if (a && !col.holds.includes(a.status)) move.mutate({ id: a.id, to: col.key });
                      setOver(null);
                      setDragged(null);
                    }}
                    className={cn('min-h-[220px] w-64 shrink-0 snap-start rounded-lg bg-secondary/60 p-2 ring-primary transition-shadow duration-150 xl:w-auto', dragged && over === col.key && 'bg-accent ring-2')}
                  >
                    <h2 className="flex items-center justify-between px-1.5 pb-2 pt-1 text-sm font-medium">
                      {col.label} <span className="tnum text-muted-foreground">{cards.length}</span>
                    </h2>
                    <ul className="space-y-2">
                      {cards.map((a) => {
                        const next = a.interviews.find((i) => new Date(i.scheduledAt) > new Date());
                        return (
                          <li
                            key={a.id}
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', a.id);
                              setDragged(a.id);
                            }}
                            onDragEnd={() => (setDragged(null), setOver(null))}
                            className={cn('cursor-grab rounded-lg border bg-card p-3 transition-[box-shadow,border-color,opacity] duration-200 hover:border-primary/40 hover:shadow-lift active:cursor-grabbing', dragged === a.id && 'opacity-40')}
                          >
                            {/* Not a <button>: Firefox never starts a drag from inside one. */}
                            <div
                              role="button"
                              tabIndex={0}
                              onClick={() => show(a.id)}
                              onKeyDown={(e) => {
                                if (e.key !== 'Enter' && e.key !== ' ') return;
                                e.preventDefault();
                                show(a.id);
                              }}
                              className="w-full rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              <span className="block text-sm font-medium leading-snug">{a.role}</span>
                              <span className="block text-xs text-muted-foreground">{a.company}</span>
                            </div>
                            {(a.matchScore != null || followUpDue(a) || next || !col.holds.slice(0, 1).includes(a.status)) && (
                              <div className="mt-2 flex flex-wrap gap-1">
                                {a.status !== col.key && <Badge variant={TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>}
                                {a.matchScore != null && <Badge variant="secondary">{a.matchScore} match</Badge>}
                                {followUpDue(a) && (
                                  <Badge variant="warning">
                                    <MailWarning className="mr-1 h-3 w-3" /> Follow up
                                  </Badge>
                                )}
                                {next && (
                                  <Badge variant="outline">
                                    <CalendarClock className="mr-1 h-3 w-3" /> {formatDateTime(next.scheduledAt)}
                                  </Badge>
                                )}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          ) : shown.length ? (
            <Card className="divide-y overflow-hidden">
              {shown.map((a) => (
                <button key={a.id} type="button" onClick={() => show(a.id)} className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm transition-colors hover:bg-secondary/60 focus-visible:bg-secondary focus-visible:outline-none sm:grid-cols-[1.6fr_auto_8rem_9rem]">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{a.role}</span>
                    <span className="block truncate text-muted-foreground">{a.company}</span>
                  </span>
                  <Badge variant={TONE[a.status]}>{STATUS_LABEL[a.status]}</Badge>
                  <span className="text-muted-foreground">{a.appliedAt ? `Applied ${formatDate(a.appliedAt)}` : 'Not applied'}</span>
                  <span className={followUpDue(a) ? 'font-medium text-warning' : 'text-muted-foreground'}>{a.followUpAt ? `Follow up ${formatDate(a.followUpAt)}` : ''}</span>
                </button>
              ))}
            </Card>
          ) : (
            <EmptyState title="No applications match" description="Clear the search or pick another status." />
          )}
        </>
      )}
    </>
  );
}
