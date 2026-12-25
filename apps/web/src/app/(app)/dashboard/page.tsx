'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, Check, MailWarning, Sparkles, type LucideIcon } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { JobCard } from '@/components/app/job-card';
import { CountUp, ErrorState, JobListSkeleton, PageHeader, ScoreRing } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/progress';
import { LOCAL_MODE } from '@/lib/session';
import { useApi, useToken } from '@/lib/api';
import { useAppSession } from '@/lib/session';
import type { DashboardStats, FeedResponse } from '@/lib/types';
import { cn, formatDateTime } from '@/lib/utils';

// The chart library is the heaviest thing on this page, so it loads only when there is something to plot.
const WeeklyChart = dynamic(() => import('@/components/app/weekly-chart'), { ssr: false, loading: () => <Skeleton className="h-64" /> });

interface Upcoming {
  id: string;
  round: string;
  scheduledAt: string;
  application: { id: string; company: string; role: string };
}

const FUNNEL: Array<[label: string, status: string, counts: string[]]> = [
  ['To apply', 'DRAFT', ['DRAFT']],
  ['Applied', 'APPLIED', ['APPLIED']],
  ['Screening', 'SCREENING', ['SCREENING']],
  ['Interviewing', 'INTERVIEWING', ['INTERVIEWING']],
  ['Offers', 'OFFER', ['OFFER', 'ACCEPTED']],
];

export default function DashboardPage() {
  const api = useApi();
  const { ready } = useToken();
  const { user } = useAppSession();
  const stats = useQuery({ queryKey: ['dashboard'], queryFn: () => api<DashboardStats>('/dashboard'), enabled: ready });
  const upcoming = useQuery({ queryKey: ['applications', 'upcoming'], queryFn: () => api<Upcoming[]>('/applications/interviews/upcoming'), enabled: ready });
  const top = useQuery({ queryKey: ['feed', 'dashboard-top'], queryFn: () => api<FeedResponse>('/jobs/feed?sort=score&pageSize=3'), enabled: ready && !!stats.data?.hasResume });

  const first = user?.name?.split(' ')[0];
  const header = <PageHeader title={first ? `Hello, ${first}` : 'Your search'} description="What needs you today, and how the search is going." />;
  const s = stats.data;

  if (stats.error && !s)
    return (
      <>
        {header}
        <ErrorState error={stats.error} onRetry={() => stats.refetch()} />
      </>
    );
  if (!s)
    return (
      <>
        {header}
        <div className="grid gap-4 lg:grid-cols-3" aria-busy="true">
          <Skeleton className="h-52 lg:col-span-2" />
          <Skeleton className="h-52" />
        </div>
      </>
    );

  if (!s.hasResume) return <FirstRun name={LOCAL_MODE ? undefined : first} tracked={Object.keys(s.pipeline).length > 0} />;

  const todo: Array<{ icon: LucideIcon; text: string; detail: string; href: string }> = [
    ...(upcoming.data ?? []).slice(0, 2).map((i) => ({ icon: CalendarClock, text: `${i.round} with ${i.application.company}`, detail: formatDateTime(i.scheduledAt), href: `/applications?open=${i.application.id}` })),
    ...(s.followUpsDue ? [{ icon: MailWarning, text: `${s.followUpsDue} follow-up${s.followUpsDue > 1 ? 's' : ''} due`, detail: 'No reply yet after a week', href: '/applications' }] : []),
    ...(s.topMatches ? [{ icon: Sparkles, text: `${s.topMatches.toLocaleString()} strong match${s.topMatches > 1 ? 'es' : ''} to look at`, detail: 'Score 75 or higher, in any country', href: '/jobs?minScore=75' }] : []),
  ];
  const most = Math.max(1, ...FUNNEL.map(([, , c]) => c.reduce((n, k) => n + (s.pipeline[k] ?? 0), 0)));

  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-xl bg-ink p-5 text-ink-foreground sm:p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-semibold">Next up</h2>
          {todo.length ? (
            <ul className="mt-3 divide-y divide-ink-line">
              {todo.map((t, i) => (
                <li key={t.text} className="animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
                  <Link href={t.href} className="group flex items-center gap-4 rounded py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-foreground">
                    <t.icon className="h-5 w-5 shrink-0 text-stamp" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{t.text}</span>
                      <span className="block text-sm text-ink-muted">{t.detail}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-ink-muted transition-transform duration-200 group-hover:translate-x-1 group-hover:text-ink-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-ink-muted">
              Nothing is waiting on you.{' '}
              <Link href="/settings" className="text-ink-foreground underline underline-offset-4">
                Add a country or role
              </Link>{' '}
              to widen your matches.
            </p>
          )}
        </section>
        <Card>
          <CardContent className="flex h-full items-center justify-around p-5">
            <ScoreRing score={s.resumeHealth} size={92} label="Resume health" />
            <ScoreRing score={s.avgMatchScore} size={92} label="Top-50 average" />
          </CardContent>
        </Card>
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Best matches right now</h2>
          <Button variant="ghost" asChild>
            <Link href="/jobs">
              All jobs <ArrowRight />
            </Link>
          </Button>
        </div>
        {top.error ? (
          <ErrorState error={top.error} onRetry={() => top.refetch()} />
        ) : !top.data ? (
          <JobListSkeleton rows={3} />
        ) : top.data.items.length ? (
          <div className="space-y-3">
            {top.data.items.map((m, i) => (
              <JobCard key={m.id} m={m} index={i} compact />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{top.data.matching ? 'Scoring jobs for you. Your first matches appear in a moment.' : 'No matches yet. Add a country or role in Settings.'}</p>
        )}
      </section>

      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Applications</CardTitle>
            <CardDescription className="tnum">{s.applied ? `${s.applied} sent, ${s.responseRate}% got a reply` : 'None sent yet'}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {FUNNEL.map(([label, status, counts]) => {
              const n = counts.reduce((x, k) => x + (s.pipeline[k] ?? 0), 0);
              return (
                <Link key={status} href={`/applications?status=${status}`} className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <span>{label}</span>
                  <span className="h-5 rounded bg-secondary/60">
                    <span className={cn('block h-full origin-left animate-grow rounded', status === 'OFFER' ? 'bg-success' : 'bg-primary')} style={{ width: `${(n / most) * 100}%` }} />
                  </span>
                  <span className="tnum text-right font-medium">
                    <CountUp value={n} />
                  </span>
                </Link>
              );
            })}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Skills you’re often missing</CardTitle>
            <CardDescription>Across your best 100 matches</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {s.topMissingSkills.length ? (
              s.topMissingSkills.map((m) => (
                <Badge key={m.skill} variant="warning">
                  {m.skill} · {m.count}
                </Badge>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No recurring gaps.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {s.weekly.length > 0 && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>Applications and replies by week</CardTitle>
          </CardHeader>
          <CardContent>
            <WeeklyChart data={s.weekly} />
          </CardContent>
        </Card>
      )}
      {s.atsImprovement.documents > 0 && (
        <p className="tnum mt-4 text-sm text-muted-foreground">
          Tailoring raised keyword coverage from {s.atsImprovement.avgBefore}% to {s.atsImprovement.avgAfter}% on average, across {s.atsImprovement.documents} resume{s.atsImprovement.documents > 1 ? 's' : ''}.
        </p>
      )}
    </>
  );
}

function FirstRun({ name, tracked }: { name?: string; tracked: boolean }) {
  const steps: Array<{ title: string; body: string; href: string; done?: boolean }> = [
    { title: 'Add your resume', body: 'A file, your LinkedIn PDF, or pasted text.', href: '/discover' },
    { title: 'Say where you can work', body: 'Countries you want, and where you need a sponsor.', href: '/discover' },
    { title: 'Track an application', body: 'Add one you already sent and we’ll remind you to follow up.', href: '/applications', done: tracked },
  ];
  return (
    <div className="overflow-hidden rounded-xl bg-ink text-ink-foreground">
      <div className="p-6 sm:p-10">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{name ? `Welcome, ${name}` : 'Welcome'}</h1>
        <p className="mt-2 max-w-lg text-ink-muted">Your matches appear as soon as we’ve read your resume. It takes about two minutes.</p>
        <Button asChild size="lg" className="mt-6">
          <Link href="/discover">
            Add my resume <ArrowRight />
          </Link>
        </Button>
      </div>
      <ol className="grid border-t border-ink-line md:grid-cols-3 md:divide-x md:divide-ink-line">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Link href={s.href} className="flex h-full gap-4 p-6 transition-colors hover:bg-ink-raised focus-visible:bg-ink-raised focus-visible:outline-none">
              <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm font-semibold', s.done ? 'border-stamp bg-stamp text-ink' : 'border-ink-line')}>{s.done ? <Check className="h-4 w-4" /> : i + 1}</span>
              <span>
                <span className="block font-medium">{s.title}</span>
                <span className="block text-sm text-ink-muted">{s.body}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
