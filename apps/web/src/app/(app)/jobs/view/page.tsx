'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bookmark, Check, ClipboardCheck, ExternalLink, FileText, Loader2, Minus, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ApplyKit, CompanyInsights, VisaPanel, type JobInsights } from '@/components/app/job-panels';
import { visaLabel } from '@/components/app/country-picker';
import { DocView } from '@/components/app/doc-views';
import { useJobFlags } from '@/components/app/job-card';
import { EmptyState, ErrorState, MatchBreakdown, ScoreRing } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { download, useApi, useToken } from '@/lib/api';
import type { GeneratedDoc, JdAnalysis } from '@/lib/types';
import { LOCAL_MODE } from '@/lib/session';
import { cn, formatSalary, MODE_LABEL, relativeDays, sourceName, STATUS_LABEL } from '@/lib/utils';

interface JobDetail {
  job: {
    id: string; title: string; companyName: string; location: string | null; workMode: string | null; source: string; url: string;
    description: string; analysis: JdAnalysis | null; salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null;
    visaSponsorship: boolean | null;
    visaStatus?: string; visaConfidence?: number; visaTypes?: string[]; visaEvidence?: string[]; sponsorRegister?: string | null;
    relocation?: boolean; countries?: string[]; postedAt?: string | null; remoteScope?: string | null; applyUrl?: string | null; requiresAuthorizationIn?: string[];
  };
  insights?: JobInsights;
  application?: { id: string; status: string } | null;
  saved?: boolean;
  match: { saved?: boolean; score: number | null; atsScore: number | null; reasons?: string[]; breakdown: Record<string, number>; matchedSkills: string[]; missingSkills: string[]; missingKeywords: string[]; recommendations: string[] } | null;
  documents: Array<{ id: string; type: GeneratedDoc['type']; version: number }>;
}

const GENERATORS = [
  { tab: 'resume', type: 'TAILORED_RESUME', label: 'Tailored resume', endpoint: '/documents/tailored-resume' },
  { tab: 'cover', type: 'COVER_LETTER', label: 'Cover letter', endpoint: '/documents/cover-letter' },
  { tab: 'outreach', type: 'RECRUITER_EMAIL', label: 'Recruiter message', endpoint: '/documents/outreach' },
  { tab: 'interview', type: 'INTERVIEW_PREP', label: 'Interview prep', endpoint: '/documents/interview-prep' },
] as const;

export default function JobDetailPage() {
  return (
    <Suspense>
      <JobDetail />
    </Suspense>
  );
}

function JobDetail() {
  const id = useSearchParams().get('id') ?? '';
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const router = useRouter();
  const [tab, setTab] = useState('match');

  const { data, error, refetch } = useQuery({ queryKey: ['job', id], queryFn: () => api<JobDetail>(`/jobs/${id}`), enabled: ready && !!id, retry: 1 });
  const flag = useJobFlags();

  const title = data && `${data.job.title} at ${data.job.companyName}`;
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  const latest = (type: string) => data?.documents.find((d) => d.type === type);

  const generate = useMutation({
    mutationFn: (endpoint: string) => api<GeneratedDoc>(endpoint, { method: 'POST', body: JSON.stringify({ jobId: id }) }),
    onSuccess: () => {
      ['job', 'documents', 'dashboard', 'usage', 'apply-kit'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const track = useMutation({
    mutationFn: () =>
      api<{ id: string }>('/applications', {
        method: 'POST',
        body: JSON.stringify({ jobId: id, company: data!.job.companyName, role: data!.job.title, source: data!.job.source, jobUrl: data!.job.url.startsWith('http') ? data!.job.url : undefined }),
      }),
    onSuccess: (r) => {
      ['job', 'applications', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      toast.success('Added to your applications', { action: { label: 'Open', onClick: () => router.push(`/applications?open=${r.id}`) } });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (!id) return <ErrorState error={{ message: 'This link is missing the job. Open it again from your list.' }} />;
  if (error && !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  if (!data)
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-40" />
        <Skeleton className="h-72" />
      </div>
    );
  const { job, match, application } = data;
  const a = job.analysis;
  const visa = visaLabel(job.visaStatus, job.visaConfidence);
  const saved = !!(data.saved ?? match?.saved);
  const scored = match && match.score != null;
  const applyUrl = [job.applyUrl, job.url].find((u) => u && /^https?:/i.test(u));
  const facts = [
    job.workMode && (MODE_LABEL[job.workMode] ?? job.workMode),
    formatSalary(job.salaryMin, job.salaryMax, job.salaryCurrency),
    job.postedAt && `Posted ${relativeDays(job.postedAt)}`,
    job.relocation && 'Relocation help',
    `via ${sourceName(job.source)}`,
  ].filter(Boolean);

  return (
    <>
      <Link href="/jobs" className="mb-4 inline-flex items-center gap-1.5 rounded text-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ArrowLeft className="h-4 w-4" /> Jobs
      </Link>
      <header className="mb-6 rounded-xl border bg-card p-5 sm:p-7">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          {scored && <ScoreRing score={match.score} size={96} label="Match" />}
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{job.title}</h1>
            <p className="mt-1 text-lg">
              {job.companyName}
              <span className="text-muted-foreground"> · {job.location || 'Location not stated'}</span>
            </p>
            <p className="mt-2 text-sm text-muted-foreground">{facts.join(' · ')}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {applyUrl && (
                <Button asChild>
                  <a href={applyUrl} target="_blank" rel="noopener noreferrer">
                    Apply on company site <ExternalLink />
                  </a>
                </Button>
              )}
              {application ? (
                <Button variant="outline" asChild>
                  <Link href={`/applications?open=${application.id}`}>
                    <ClipboardCheck /> Tracked: {STATUS_LABEL[application.status] ?? application.status}
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" onClick={() => track.mutate()} disabled={track.isPending}>
                  {track.isPending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />} Track application
                </Button>
              )}
              <Button variant="ghost" onClick={() => flag.mutate({ id: job.id, saved: !saved })} disabled={flag.isPending}>
                <Bookmark className={cn('transition-transform duration-200', saved && 'scale-110 fill-primary text-primary')} /> {saved ? 'Saved' : 'Save'}
              </Button>
            </div>
          </div>
          {visa && (
            <button type="button" onClick={() => setTab('visa')} title="See the evidence" className="shrink-0 self-start rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:mt-2">
              <span
                className={cn(
                  'block -rotate-6 animate-stamp rounded-md border-2 px-3 py-1.5 font-display text-sm font-semibold',
                  job.visaStatus === 'NO_SPONSORSHIP' ? 'border-destructive text-destructive' : job.visaStatus === 'SPONSORS' ? 'border-success text-success' : 'border-warning text-warning',
                )}
              >
                {visa.text}
              </span>
            </button>
          )}
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full justify-start overflow-x-auto">
          <TabsTrigger value="match">Match</TabsTrigger>
          <TabsTrigger value="visa">Visa and company</TabsTrigger>
          <TabsTrigger value="jd">Description</TabsTrigger>
          <TabsTrigger value="apply">Apply</TabsTrigger>
          {GENERATORS.map((g) => (
            <TabsTrigger key={g.tab} value={g.tab}>
              {g.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="match">
          {scored ? (
            <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
              <Card>
                <CardHeader>
                  <CardTitle>Why this score</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {!!match.reasons?.length && (
                    <ul className="space-y-1.5 text-sm">
                      {match.reasons.map((r) => (
                        <li key={r} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" /> {r}
                        </li>
                      ))}
                    </ul>
                  )}
                  <MatchBreakdown breakdown={match.breakdown} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Your skills against this job</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6 text-sm">
                  <div>
                    <p className="mb-2 font-medium">You have</p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.matchedSkills.map((s) => (
                        <Badge key={s} variant="success">
                          <Check className="mr-1 h-3 w-3" /> {s}
                        </Badge>
                      ))}
                      {!match.matchedSkills.length && <p className="text-muted-foreground">No listed skills in common.</p>}
                    </div>
                  </div>
                  <div>
                    <p className="mb-2 font-medium">Not on your profile</p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.missingSkills.map((s) => (
                        <Badge key={s} variant="warning">
                          <Minus className="mr-1 h-3 w-3" /> {s}
                        </Badge>
                      ))}
                      {!match.missingSkills.length && <p className="text-muted-foreground">Nothing missing.</p>}
                    </div>
                  </div>
                  <div>
                    <p className="font-medium">
                      Resume keywords: <span className="tnum">{match.atsScore}%</span> of the ones in this posting
                    </p>
                    {match.missingKeywords.length > 0 && <p className="mt-1 text-muted-foreground">Not mentioned: {match.missingKeywords.slice(0, 12).join(', ')}</p>}
                  </div>
                  {match.recommendations.length > 0 && (
                    <div>
                      <p className="mb-1 font-medium">What would help</p>
                      <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                        {match.recommendations.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : (
            <EmptyState
              icon={FileText}
              title="See how you match"
              description="Add your resume to get a score for this job, with the reasons and the gaps."
              action={
                <Button asChild>
                  <Link href="/discover">Add my resume</Link>
                </Button>
              }
            />
          )}
        </TabsContent>

        <TabsContent value="visa">
          <div className="grid gap-4 lg:grid-cols-2">
            <VisaPanel job={job} />
            {data.insights && <CompanyInsights company={job.companyName} insights={data.insights} />}
          </div>
        </TabsContent>

        <TabsContent value="apply">
          <ApplyKit job={job} application={application ?? null} />
        </TabsContent>

        <TabsContent value="jd">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle className="text-base">What they ask for</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                {a ? (
                  <>
                    <p>
                      <span className="font-medium">Experience:</span>{' '}
                      {a.minYearsExperience == null ? 'not stated' : `${a.minYearsExperience}${a.maxYearsExperience ? `–${a.maxYearsExperience}` : '+'} years`}
                    </p>
                    <div>
                      <p className="mb-1 font-medium">Required</p>
                      <div className="flex flex-wrap gap-1">{a.requiredSkills.map((s) => <Badge key={s}>{s}</Badge>)}</div>
                    </div>
                    <div>
                      <p className="mb-1 font-medium">Preferred</p>
                      <div className="flex flex-wrap gap-1">{a.preferredSkills.map((s) => <Badge key={s} variant="secondary">{s}</Badge>)}</div>
                    </div>
                    <div>
                      <p className="mb-1 font-medium">ATS keywords</p>
                      <div className="flex flex-wrap gap-1">{a.atsKeywords.map((s) => <Badge key={s} variant="outline">{s}</Badge>)}</div>
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground">We couldn’t pick out requirements from this posting.</p>
                )}
              </CardContent>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">Full description</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed">{job.description || 'The source published no description. Open the original posting to read it.'}</p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {GENERATORS.map((g) => (
          <TabsContent key={g.tab} value={g.tab}>
            <GeneratedPanel
              docId={latest(g.type)?.id}
              label={g.label}
              busy={generate.isPending && generate.variables === g.endpoint}
              onGenerate={() => generate.mutate(g.endpoint)}
            />
          </TabsContent>
        ))}
      </Tabs>
    </>
  );
}

const DOC_HINT: Record<string, string> = {
  'Tailored resume': 'Puts the experience this job asks for first, using only what is on your resume. You can edit the Word file afterwards.',
  'Cover letter': 'A short letter built on your most relevant results, ready to edit.',
  'Recruiter message': 'A connection note, an email and two follow-ups for this role.',
  'Interview prep': 'Questions this role is likely to bring up, with points from your own experience.',
};

function GeneratedPanel({ docId, label, busy, onGenerate }: { docId?: string; label: string; busy: boolean; onGenerate: () => void }) {
  const api = useApi();
  const { ready } = useToken();
  const { data: doc } = useQuery({ queryKey: ['doc', docId], queryFn: () => api<GeneratedDoc>(`/documents/${docId}`), enabled: ready && !!docId });

  async function downloadDocx() {
    const { url } = await api<{ url: string }>(`/documents/${docId}/docx`);
    download(url, `${doc?.job?.companyName ?? 'Job'}-${label.replace(/\s+/g, '-')}.${LOCAL_MODE ? 'doc' : 'docx'}`);
  }

  return (
    <div className="space-y-4">
      <Button onClick={onGenerate} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {docId ? `Write a new ${label.toLowerCase()}` : `Write my ${label.toLowerCase()}`}
      </Button>
      {!docId && !busy && DOC_HINT[label] && <p className="max-w-prose text-sm text-muted-foreground">{DOC_HINT[label]}</p>}
      {busy && (
        <div className="space-y-3" role="status">
          <p className="text-sm text-muted-foreground">Writing from your resume. With AI this can take up to half a minute.</p>
          <Skeleton className="h-48" />
        </div>
      )}
      {LOCAL_MODE && !doc && <p className="text-sm text-muted-foreground">Uses your Gemini key if you added one in Settings; otherwise the built-in generator, which only rearranges facts from your resume.</p>}
      {doc && !busy && <DocView doc={doc} onDownload={doc.type === 'TAILORED_RESUME' || doc.type === 'COVER_LETTER' ? downloadDocx : undefined} />}
    </div>
  );
}
