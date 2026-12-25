'use client';

import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { FileText, Loader2, Plus, RefreshCw, Search, SearchX, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AddJobDialog } from '@/components/app/add-job-dialog';
import { CountryPicker } from '@/components/app/country-picker';
import { JobCard } from '@/components/app/job-card';
import { EmptyState, ErrorState, JobListSkeleton, PageHeader } from '@/components/app/shared';
import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/dialog';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { useApi, useToken } from '@/lib/api';
import { readFilters, writeFilters } from '@/lib/saved-filters';
import { LOCAL_MODE } from '@/lib/session';
import type { FeedResponse } from '@/lib/types';
import { cn, MODE_LABEL, sourceName } from '@/lib/utils';

interface Filters {
  q: string;
  countries: string[];
  includeRemote: boolean;
  workModes: string[];
  visa: '' | 'likely' | 'sponsors' | 'exclude-no';
  relocation: boolean;
  postedWithinDays: string;
  source: string;
  minScore: string;
  sort: 'score' | 'recent';
  level: string;
  salaryMin: string;
  salaryCurrency: string;
  newWithinDays: string;
}

const DEFAULTS: Filters = { q: '', countries: [], includeRemote: true, workModes: [], visa: '', relocation: false, postedWithinDays: '', source: '', minScore: '0', sort: 'score', level: '', salaryMin: '', salaryCurrency: 'USD', newWithinDays: '' };
const VISA: Record<string, string> = { 'exclude-no': 'Hide “no sponsorship”', likely: 'Sponsors or likely', sponsors: 'Says it sponsors' };
const POSTED: Record<string, string> = { '1': 'Last 24 hours', '3': 'Last 3 days', '7': 'Last week', '14': 'Last 2 weeks', '30': 'Last month' };
const LEVEL: Record<string, string> = { entry: 'Entry (0–2 years)', mid: 'Mid (2–5 years)', senior: 'Senior (5+ years)', leadership: 'Lead or manager' };

const options = (o: Record<string, string>, any: string) => (
  <>
    <option value="">{any}</option>
    {Object.entries(o).map(([v, l]) => (
      <option key={v} value={v}>
        {l}
      </option>
    ))}
  </>
);

export default function JobsPage() {
  const api = useApi();
  const { ready, owner } = useToken();
  const [f, setF] = useState<Filters | null>(null);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [term, setTerm] = useState('');

  // Deep links win, then the filters used last time, then the target countries from Settings.
  useEffect(() => {
    if (f || !ready) return;
    const start = (x: Partial<Filters>) => {
      setF({ ...DEFAULTS, ...x });
      setTerm(x.q ?? '');
    };
    const link = new URLSearchParams(window.location.search);
    const minScore = link.get('minScore');
    if (link.get('q') || minScore) return start({ q: link.get('q') ?? '', countries: link.get('countries')?.split(',') ?? [], ...(minScore === '75' && { minScore }) });
    const saved = readFilters<Partial<Filters>>(owner);
    if (saved) return start(saved);
    api<{ preferences: { countries?: string[] } | null }>('/profile').then(
      (p) => start({ countries: p.preferences?.countries ?? [] }),
      () => start({}),
    );
  }, [ready, owner, api, f]);

  const update = (patch: Partial<Filters>) => {
    setPage(1);
    if (patch.q !== undefined) setTerm(patch.q);
    const next = { ...(f ?? DEFAULTS), ...patch };
    setF(next);
    writeFilters(owner, next);
  };

  // Search runs once typing pauses.
  useEffect(() => {
    if (!f || term.trim() === f.q) return;
    const t = setTimeout(() => update({ q: term.trim() }), 300);
    return () => clearTimeout(t);
  });

  const v = f ?? DEFAULTS;
  const params = new URLSearchParams({
    page: String(page),
    sort: v.sort,
    minScore: v.minScore,
    includeRemote: String(v.includeRemote),
    ...(v.q ? { q: v.q } : {}),
    ...(v.countries.length ? { countries: v.countries.join(',') } : {}),
    ...(v.workModes.length ? { workModes: v.workModes.join(',') } : {}),
    ...(v.visa ? { visa: v.visa } : {}),
    ...(v.relocation ? { relocation: 'true' } : {}),
    ...(v.postedWithinDays ? { postedWithinDays: v.postedWithinDays } : {}),
    ...(v.source ? { source: v.source } : {}),
    ...(v.level ? { level: v.level } : {}),
    ...(v.salaryMin ? { salaryMin: v.salaryMin, salaryCurrency: v.salaryCurrency } : {}),
    ...(v.newWithinDays ? { newWithinDays: v.newWithinDays } : {}),
  });
  const feed = useQuery({
    queryKey: ['feed', params.toString()],
    queryFn: () => api<FeedResponse>(`/jobs/feed?${params}`),
    enabled: ready && !!f,
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.matching ? 3000 : false),
  });
  const sources = useQuery({
    queryKey: ['sources'],
    queryFn: () => api<{ sources?: Array<{ source: string; ok: boolean; jobs: number }> }>('/jobs/sources'),
    enabled: ready,
    staleTime: 600_000,
  });
  const sourceNames = (sources.data?.sources ?? []).filter((s) => s.ok && s.jobs > 0).map((s) => s.source).sort();
  const search = useMutation({
    mutationFn: () => api<{ message?: string }>('/jobs/search/run', { method: 'POST' }),
    onSuccess: (r) => toast.success(r.message ?? 'Checking for new jobs. They appear here as they are scored.'),
    onError: (e) => toast.error((e as Error).message),
  });

  const toggleMode = (m: string) => update({ workModes: v.workModes.includes(m) ? v.workModes.filter((x) => x !== m) : [...v.workModes, m] });
  const pages = feed.data ? Math.ceil(feed.data.total / feed.data.pageSize) : 0;
  const go = (p: number) => {
    setPage(p);
    window.scrollTo({ top: 0 });
  };

  // Everything set in the side panel, as removable chips.
  const chips: Array<{ label: string; off: Partial<Filters> }> = v.workModes.map((m) => ({ label: MODE_LABEL[m], off: { workModes: v.workModes.filter((x) => x !== m) } }));
  if (v.level) chips.push({ label: LEVEL[v.level], off: { level: '' } });
  if (v.postedWithinDays) chips.push({ label: `Posted: ${POSTED[v.postedWithinDays].toLowerCase()}`, off: { postedWithinDays: '' } });
  if (v.newWithinDays) chips.push({ label: `Found: ${POSTED[v.newWithinDays].toLowerCase()}`, off: { newWithinDays: '' } });
  if (v.salaryMin) chips.push({ label: `From ${v.salaryCurrency} ${Number(v.salaryMin).toLocaleString()}`, off: { salaryMin: '' } });
  if (v.minScore !== '0') chips.push({ label: `Score ${v.minScore}+`, off: { minScore: '0' } });
  if (v.relocation) chips.push({ label: 'Relocation help', off: { relocation: false } });
  if (v.source) chips.push({ label: sourceName(v.source), off: { source: '' } });
  if (!v.includeRemote && v.countries.length) chips.push({ label: 'No remote roles', off: { includeRemote: true } });

  return (
    <>
      <PageHeader
        title="Jobs for you"
        description="Openings from company career boards and public job feeds."
        actions={
          <>
            {!LOCAL_MODE && (
              <Button variant="outline" onClick={() => search.mutate()} disabled={search.isPending}>
                {search.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />} Check for new jobs
              </Button>
            )}
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus /> Add a job
            </Button>
          </>
        }
      />
      <AddJobDialog open={adding} onOpenChange={setAdding} />

      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-[1.4fr_1.3fr_1fr_0.9fr_auto]">
        <div className="relative col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input aria-label="Search by title or company" type="search" placeholder="Title or company" value={term} onChange={(e) => setTerm(e.target.value)} className="bg-card pl-9" />
        </div>
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <CountryPicker value={v.countries} onChange={(countries) => update({ countries })} placeholder="All countries" />
        </div>
        <NativeSelect aria-label="Visa sponsorship" value={v.visa} onChange={(e) => update({ visa: e.target.value as Filters['visa'] })}>
          {options(VISA, 'Any visa status')}
        </NativeSelect>
        <NativeSelect aria-label="Sort" value={v.sort} onChange={(e) => update({ sort: e.target.value as Filters['sort'] })}>
          <option value="score">Best match first</option>
          <option value="recent">Newest first</option>
        </NativeSelect>
        <Button variant="outline" className="col-span-2 sm:col-span-1" onClick={() => setShowFilters(true)}>
          <SlidersHorizontal /> Filters
          {chips.length > 0 && <span className="tnum rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{chips.length}</span>}
        </Button>
      </div>

      <Sheet
        open={showFilters}
        onOpenChange={setShowFilters}
        title="Filters"
        className="max-w-md"
        footer={
          <>
            <Button variant="ghost" onClick={() => update(DEFAULTS)}>
              Clear all
            </Button>
            <Button onClick={() => setShowFilters(false)}>Show {feed.data ? feed.data.total.toLocaleString() : ''} jobs</Button>
          </>
        }
      >
        <div className="space-y-6">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Work mode</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(MODE_LABEL).map(([m, label]) => (
                <Button key={m} size="sm" aria-pressed={v.workModes.includes(m)} variant={v.workModes.includes(m) ? 'default' : 'outline'} onClick={() => toggleMode(m)}>
                  {label}
                </Button>
              ))}
            </div>
            {v.countries.length > 0 && (
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-primary" checked={v.includeRemote} onChange={(e) => update({ includeRemote: e.target.checked })} />
                Include remote roles open to my countries
              </label>
            )}
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="f-level">Experience</Label>
            <NativeSelect id="f-level" value={v.level} onChange={(e) => update({ level: e.target.value })}>
              {options(LEVEL, 'Any level')}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-score">Match score</Label>
            <NativeSelect id="f-score" value={v.minScore} onChange={(e) => update({ minScore: e.target.value })}>
              <option value="0">Any score</option>
              <option value="60">60 and up (good)</option>
              <option value="75">75 and up (strong)</option>
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-salary">Minimum yearly salary</Label>
            <div className="flex gap-2">
              <NativeSelect aria-label="Currency" className="w-24" value={v.salaryCurrency} onChange={(e) => update({ salaryCurrency: e.target.value })}>
                {['USD', 'EUR', 'GBP', 'INR', 'AED', 'CHF', 'CAD', 'AUD', 'SGD'].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
              <Input id="f-salary" type="number" min={0} step={5000} placeholder="Any" value={v.salaryMin} onChange={(e) => update({ salaryMin: e.target.value })} />
            </div>
            <p className="text-xs text-muted-foreground">Most postings don’t publish pay. This shows only the ones that do.</p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="f-posted">Posted</Label>
              <NativeSelect id="f-posted" value={v.postedWithinDays} onChange={(e) => update({ postedWithinDays: e.target.value })}>
                {options(POSTED, 'Any time')}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-found">First seen by us</Label>
              <NativeSelect id="f-found" value={v.newWithinDays} onChange={(e) => update({ newWithinDays: e.target.value })}>
                {options({ '1': POSTED['1'], '3': POSTED['3'], '7': POSTED['7'] }, 'Any time')}
              </NativeSelect>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-source">Source</Label>
            <NativeSelect id="f-source" value={v.source} onChange={(e) => update({ source: e.target.value })}>
              {options(Object.fromEntries(sourceNames.map((s) => [s, sourceName(s)])), 'All sources')}
            </NativeSelect>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={v.relocation} onChange={(e) => update({ relocation: e.target.checked })} />
            Only jobs that mention relocation help
          </label>
        </div>
      </Sheet>

      <div className="mb-3 flex min-h-8 flex-wrap items-center gap-2 text-sm">
        <span className="tnum text-muted-foreground" aria-live="polite">
          {feed.data ? `${feed.data.total.toLocaleString()} jobs` : feed.error ? '' : 'Scoring jobs…'}
        </span>
        {feed.data?.matching && (
          <span className="flex items-center gap-1.5 text-primary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Still scoring, more will appear
          </span>
        )}
        {chips.map(({ label, off }) => (
          <button
            key={label}
            type="button"
            onClick={() => update(off)}
            aria-label={`Remove filter: ${label}`}
            className="inline-flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-xs transition-colors animate-in zoom-in-95 hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label} <X className="h-3 w-3" />
          </button>
        ))}
      </div>

      {feed.data?.hasProfile === false && !feed.data.matching && (
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm text-accent-foreground sm:flex-row sm:items-center">
          <FileText className="h-4 w-4 shrink-0" />
          <p className="flex-1">Add your resume to see how well each job fits, and why.</p>
          <Button size="sm" asChild>
            <Link href="/discover">Add my resume</Link>
          </Button>
        </div>
      )}

      {!feed.data && !feed.error && <JobListSkeleton />}
      {feed.error && !feed.data && <ErrorState error={feed.error} onRetry={() => feed.refetch()} />}
      {feed.data?.items.length === 0 && !feed.data.matching && (
        <EmptyState
          icon={SearchX}
          title="No jobs match these filters"
          description="Try more countries, allow remote roles, or loosen the visa filter."
          action={
            <Button variant="outline" onClick={() => update(DEFAULTS)}>
              Clear all filters
            </Button>
          }
        />
      )}

      <div className={cn('space-y-3 transition-opacity duration-200', feed.isPlaceholderData && 'opacity-50')}>
        {feed.data?.items.map((m, i) => <JobCard key={m.id} m={m} index={i} />)}
      </div>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3">
          <Button variant="outline" disabled={page === 1} onClick={() => go(page - 1)}>
            Previous
          </Button>
          <span className="tnum text-sm text-muted-foreground">
            {page} of {pages.toLocaleString()}
          </span>
          <Button variant="outline" disabled={page >= pages} onClick={() => go(page + 1)}>
            Next
          </Button>
        </nav>
      )}
    </>
  );
}
