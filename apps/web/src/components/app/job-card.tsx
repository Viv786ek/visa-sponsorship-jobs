'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Check, Minus, X } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { visaLabel } from '@/components/app/country-picker';
import { ScoreRing } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useApi } from '@/lib/api';
import type { FeedResponse, JobMatchRow } from '@/lib/types';
import { cn, formatSalary, MODE_LABEL, relativeDays, sourceName } from '@/lib/utils';

const DAY = 86_400_000;

/** Freshness from the source's posting date, or from when our index first saw the job. */
export function freshness(job: { postedAt: string | null; firstSeenAt?: string | null }): { label: string; fresh: boolean } | null {
  const posted = job.postedAt ? Date.parse(job.postedAt) : null;
  const seen = job.firstSeenAt ? Date.parse(job.firstSeenAt) : null;
  const t = posted ?? seen;
  if (!t) return null;
  const days = Math.floor((Date.now() - t) / DAY);
  const label = posted ? `Posted ${relativeDays(job.postedAt)}` : `Found ${relativeDays(job.firstSeenAt)}`;
  return { label, fresh: days <= 3 };
}

const salaryText = (j: JobMatchRow['job']) => formatSalary(j.salaryMin, j.salaryMax, j.salaryCurrency);

type Flags = { saved?: boolean; dismissed?: boolean };
const LISTS = ['feed', 'saved', 'discover-results'];

/** Save and hide apply at once and roll back if the request fails. Hiding can be undone from the toast. */
export function useJobFlags() {
  const api = useApi();
  const qc = useQueryClient();
  const send = (id: string, body: Flags) => api(`/jobs/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
  const refresh = () => [...LISTS, 'dashboard', 'job'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  return useMutation({
    mutationFn: ({ id, ...body }: Flags & { id: string }) => send(id, body),
    onMutate: async ({ id, ...body }) => {
      const before: Array<[readonly unknown[], FeedResponse | undefined]> = [];
      for (const key of LISTS) {
        await qc.cancelQueries({ queryKey: [key] });
        for (const [k, data] of qc.getQueriesData<FeedResponse>({ queryKey: [key] })) {
          if (!data?.items?.some((m) => m.job.id === id)) continue;
          before.push([k, data]);
          qc.setQueryData<FeedResponse>(k, {
            ...data,
            items: body.dismissed ? data.items.filter((m) => m.job.id !== id) : data.items.map((m) => (m.job.id === id ? { ...m, saved: body.saved ?? m.saved } : m)),
          });
        }
      }
      return { before };
    },
    onError: (e, _v, ctx) => {
      ctx?.before.forEach(([k, d]) => qc.setQueryData(k, d));
      toast.error((e as Error).message);
    },
    onSuccess: (_r, { id, dismissed }) => {
      if (dismissed) toast('Hidden from your matches', { action: { label: 'Undo', onClick: () => void send(id, { dismissed: false }).then(refresh, (e: Error) => toast.error(e.message)) } });
    },
    onSettled: refresh,
  });
}

export function JobCard({ m, compact = false, index = 0 }: { m: JobMatchRow; compact?: boolean; index?: number }) {
  const flag = useJobFlags();
  const visa = visaLabel(m.job.visaStatus, m.job.visaConfidence);
  const fresh = freshness(m.job);
  const visaUnstated = m.recommendations?.some((x) => x.startsWith('You would need a visa here') && x.includes('does not mention'));
  const mode = m.job.workMode === 'REMOTE' && m.job.remoteScope === 'GLOBAL' ? 'Remote, worldwide' : !m.job.remoteScope && !m.job.countries?.length && m.job.workMode === 'REMOTE' ? 'Remote, region not stated' : m.job.workMode ? MODE_LABEL[m.job.workMode] : null;
  const also = m.job.alsoOnCount ? `on ${m.job.alsoOnCount} more ${m.job.alsoOnCount > 1 ? 'sites' : 'site'}` : null;
  const facts = [fresh?.label, mode, salaryText(m.job), m.job.relocation && 'Relocation help', sourceName(m.job.source), also].filter(Boolean).join(' · ');

  return (
    <Card
      className="relative animate-rise transition-[border-color,box-shadow] duration-200 ease-out hover:border-primary/40 hover:shadow-lift"
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
    >
      <CardContent className="flex gap-4 p-4 sm:p-5">
        <ScoreRing score={m.score} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {/* The stretched link makes the whole card clickable while the buttons stay separate. */}
              <Link href={`/jobs/view?id=${m.job.id}`} className="font-display text-base font-semibold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring">
                {m.job.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                <span className="text-foreground">{m.job.companyName}</span> · {m.job.location || 'Location not stated'}
              </p>
            </div>
            <div className="relative z-10 -mr-2 -mt-1.5 flex shrink-0">
              <Button
                size="icon"
                variant="ghost"
                title={m.saved ? 'Remove from saved' : 'Save job'}
                aria-label={m.saved ? `Remove ${m.job.title} from saved` : `Save ${m.job.title}`}
                onClick={() => flag.mutate({ id: m.job.id, saved: !m.saved })}
              >
                <Bookmark className={cn('transition-transform duration-200', m.saved && 'scale-110 fill-primary text-primary')} />
              </Button>
              {!compact && (
                <Button size="icon" variant="ghost" title="Not interested" aria-label={`Hide ${m.job.title}`} onClick={() => flag.mutate({ id: m.job.id, dismissed: true })}>
                  <X />
                </Button>
              )}
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm text-muted-foreground">
            {visa && <Badge variant={visa.variant}>{visa.text}</Badge>}
            <span>{facts}</span>
          </div>

          {((m.reasons?.length ?? 0) > 0 || (!compact && m.missingSkills.length > 0)) && (
            <ul className="mt-3 space-y-1 text-sm">
              {m.reasons?.slice(0, 3).map((r) => (
                <li key={r} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <span>{r}</span>
                </li>
              ))}
              {visaUnstated && (
                <li className="flex items-start gap-2 text-muted-foreground">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <span>You’d need a visa, and the posting doesn’t mention sponsorship</span>
                </li>
              )}
              {!compact && m.missingSkills.length > 0 && (
                <li className="flex items-start gap-2 text-muted-foreground">
                  <Minus className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                  <span>Not on your profile: {m.missingSkills.slice(0, 4).join(', ')}</span>
                </li>
              )}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
