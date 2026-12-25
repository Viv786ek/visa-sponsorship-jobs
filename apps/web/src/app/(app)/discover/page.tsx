'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, ClipboardPaste, FileText, Linkedin, Loader2, Plus, SearchX, UploadCloud, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CountryPicker } from '@/components/app/country-picker';
import { JobCard } from '@/components/app/job-card';
import { CountUp, EmptyState, ErrorState, JobListSkeleton, PageHeader } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useApi, useToken } from '@/lib/api';
import { addSample, removeSample } from '@/lib/sample-resume';
import { writeFilters } from '@/lib/saved-filters';
import { LOCAL_MODE } from '@/lib/session';
import type { FeedResponse, Resume } from '@/lib/types';
import { cn, MODE_LABEL, monthYear } from '@/lib/utils';

type Step = 'source' | 'profile' | 'questions' | 'results';
const STEPS: Array<[Step, string]> = [
  ['source', 'Resume'],
  ['profile', 'Review'],
  ['questions', 'Preferences'],
  ['results', 'Matches'],
];

interface Prefs {
  titles: string[];
  countries: string[];
  authorizedCountries: string[];
  workModes: string[];
  openToRelocation: boolean;
  experienceLevel: string;
  salaryFloor: number | null;
  salaryCurrency: string;
  linkedinUrl: string | null;
  discoveryCompletedAt: string | null;
}
interface ProfileResponse {
  profile: { headline: string | null; location: string | null; summary: string | null; skills: string[]; totalYearsExp: number } | null;
  preferences: Partial<Prefs> | null;
}
interface ParsedView {
  fullName?: string | null;
  headline?: string | null;
  location?: string | null;
  experience: Array<{ title: string; company: string; startDate?: string | null; endDate?: string | null; current: boolean }>;
}
interface SourcesResponse {
  generatedAt?: string;
  totalJobs?: number;
  companies?: number;
  sources?: Array<{ source: string; ok: boolean; jobs: number; skipped?: string }>;
  feeds?: Array<{ source: string; enabled: boolean }>;
}

const LINKEDIN_URL = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[\w\-%]+\/?/i;

const stepInUrl = () => STEPS.find(([s]) => `#${s}` === window.location.hash)?.[0];

export default function DiscoverPage() {
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const [step, showStep] = useState<Step>('source');
  // The step lives in the address, so refresh keeps your place and the browser's Back button goes one step back.
  const setStep = (s: Step) => {
    showStep(s);
    if (stepInUrl() !== s) window.history.pushState(null, '', `#${s}`);
  };

  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api<ProfileResponse>('/profile'), enabled: ready });
  const resumes = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api<Resume[]>('/resumes'),
    enabled: ready,
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'PARSING' || r.status === 'UPLOADED') ? 1500 : false),
  });
  const activeId = resumes.data?.find((r) => r.active)?.id ?? resumes.data?.[0]?.id;

  // The server reads resumes in the background: wait for the one just added, then move on.
  const [pendingId, setPendingId] = useState<string | null>(null);
  const pending = pendingId ? resumes.data?.find((r) => r.id === pendingId) : undefined;
  useEffect(() => {
    if (!pending || pending.status === 'PARSING' || pending.status === 'UPLOADED') return;
    setPendingId(null);
    if (pending.status === 'FAILED') {
      toast.error(pending.errorMessage ?? 'We could not read that file. Try another format, or paste the text.');
      return;
    }
    // Refresh first, so the review step starts from the new profile and not the previous one.
    void Promise.all(['profile', 'resume', 'feed', 'dashboard', 'insights', 'discover-results'].map((k) => qc.invalidateQueries({ queryKey: [k] }))).then(() => setStep('profile'));
  }, [pending, qc]);
  const active = useQuery({ queryKey: ['resume', activeId], queryFn: () => api<Resume>(`/resumes/${activeId}`), enabled: ready && !!activeId });

  // Returning users who finished discovery land on their results.
  const [initialised, setInitialised] = useState(false);
  useEffect(() => {
    if (initialised || !profile.data) return;
    setInitialised(true);
    if (!profile.data.profile?.skills.length) return;
    showStep(stepInUrl() ?? (profile.data.preferences?.discoveryCompletedAt ? 'results' : 'profile'));
  }, [profile.data, initialised]);
  useEffect(() => {
    const back = () => showStep(stepInUrl() ?? 'source');
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

  // "Try a sample resume" on the landing page. Never replaces a resume that is already here.
  const sample = useMutation({
    mutationFn: () => addSample(api),
    onSuccess: async () => {
      await Promise.all(['profile', 'resumes', 'resume', 'feed', 'dashboard', 'insights', 'discover-results'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      setStep('results');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const sampleAsked = useRef(false);
  useEffect(() => {
    if (!LOCAL_MODE || sampleAsked.current || !profile.data || !resumes.data) return;
    if (!new URLSearchParams(window.location.search).has('sample')) return;
    sampleAsked.current = true;
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (!resumes.data.length) sample.mutate();
  }, [profile.data, resumes.data, sample]);

  const refresh = () => ['profile', 'resumes', 'resume', 'feed', 'dashboard', 'insights', 'discover-results'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const idx = STEPS.findIndex(([s]) => s === step);
  const hasProfile = !!profile.data?.profile?.skills.length;

  return (
    <>
      <PageHeader
        title="Find your matches"
        description="Add your resume, check what we read, and tell us where you can work. Every open job is then scored for you."
      />

      <ol className="mb-8 grid grid-cols-4">
        {STEPS.map(([key, label], i) => (
          <li key={key} className="relative">
            {i > 0 && (
              <span aria-hidden className="absolute right-1/2 top-4 h-0.5 w-full bg-border">
                <span className={cn('block h-full origin-left bg-primary transition-transform duration-500 ease-out', i <= idx ? 'scale-x-100' : 'scale-x-0')} />
              </span>
            )}
            <button
              type="button"
              disabled={i > 0 && !hasProfile}
              onClick={() => setStep(key)}
              aria-current={i === idx ? 'step' : undefined}
              className="group relative z-10 flex w-full flex-col items-center gap-2 rounded-md text-xs focus-visible:outline-none disabled:cursor-not-allowed sm:text-sm"
            >
              <span
                className={cn(
                  'tnum flex h-8 w-8 items-center justify-center rounded-full border-2 bg-background text-sm font-semibold transition-colors duration-300 group-focus-visible:ring-2 group-focus-visible:ring-ring group-focus-visible:ring-offset-2',
                  i < idx ? 'border-primary bg-primary text-primary-foreground' : i === idx ? 'border-primary text-primary' : 'border-border text-muted-foreground',
                )}
              >
                {i < idx ? <Check className="h-4 w-4 animate-in zoom-in-50" /> : i + 1}
              </span>
              <span className={i === idx ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
            </button>
          </li>
        ))}
      </ol>

      {profile.error && <ErrorState error={profile.error} onRetry={() => profile.refetch()} />}

      {step === 'source' && (
        <SourceStep
          existing={hasProfile ? (active.data?.parsed as ParsedView | undefined)?.fullName ?? 'your current profile' : null}
          linkedinUrl={profile.data?.preferences?.linkedinUrl ?? ''}
          reading={!!pendingId}
          onSample={LOCAL_MODE && !resumes.data?.length ? () => sample.mutate() : undefined}
          sampleBusy={sample.isPending}
          onAdded={async (r) => {
            if (LOCAL_MODE) await removeSample(api);
            setPendingId(r.id);
            void qc.invalidateQueries({ queryKey: ['resumes'] });
          }}
          onUseExisting={() => setStep('profile')}
        />
      )}
      {step === 'profile' && profile.data?.profile && (
        <ProfileStep key={activeId} parsed={active.data?.parsed as ParsedView | undefined} profile={profile.data.profile} onBack={() => setStep('source')} onNext={() => (refresh(), setStep('questions'))} />
      )}
      {step === 'questions' && profile.data && (
        <QuestionsStep
          initial={profile.data.preferences ?? {}}
          suggestions={[...new Set([...(profile.data.preferences?.titles ?? []), ...((active.data?.parsed as ParsedView | undefined)?.experience ?? []).map((e) => e.title)])].filter((t) => t && t !== 'Role').slice(0, 5)}
          onBack={() => setStep('profile')}
          onNext={() => (refresh(), setStep('results'))}
        />
      )}
      {step === 'results' && profile.data && <ResultsStep prefs={profile.data.preferences ?? {}} onRestart={() => setStep('source')} onEdit={() => setStep('questions')} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Step 1: profile input                                               */
/* ------------------------------------------------------------------ */

function SourceStep({ existing, linkedinUrl, reading, onAdded, onUseExisting, onSample, sampleBusy }: { existing: string | null; linkedinUrl: string; reading: boolean; onAdded: (r: Resume) => void; onUseExisting: () => void; onSample?: () => void; sampleBusy: boolean }) {
  const api = useApi();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [url, setUrl] = useState(linkedinUrl);
  const [tab, setTab] = useState('upload');

  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api<Resume>('/resumes', { method: 'POST', body: fd });
    },
    onSuccess: onAdded,
    onError: (e) => toast.error((e as Error).message),
  });
  const paste = useMutation({
    mutationFn: () =>
      api<Resume>('/resumes/text', { method: 'POST', body: JSON.stringify({ text, source: tab === 'linkedin' ? 'linkedin' : 'paste', linkedinUrl: LINKEDIN_URL.test(url) ? url : undefined }) }),
    onSuccess: onAdded,
    onError: (e) => toast.error((e as Error).message),
  });
  const saveUrl = useMutation({
    mutationFn: () => api('/profile/preferences', { method: 'PATCH', body: JSON.stringify({ linkedinUrl: url.trim() }) }),
  });

  const onFile = (f?: File | null) => {
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name)) return toast.error('Use a PDF, Word (.docx) or text file.');
    if (f.size > 5 * 1024 * 1024) return toast.error('That file is over 5 MB. Export a smaller one.');
    upload.mutate(f);
  };
  const busy = upload.isPending || paste.isPending || reading || sampleBusy;

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Add your resume</CardTitle>
          <CardDescription>{LOCAL_MODE ? 'It is read in your browser and never uploaded.' : 'It is stored in your private account. You can delete it any time.'}</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="h-auto flex-wrap">
              <TabsTrigger value="upload">
                <UploadCloud className="mr-1.5 h-4 w-4" /> Upload a file
              </TabsTrigger>
              <TabsTrigger value="linkedin">
                <Linkedin className="mr-1.5 h-4 w-4" /> LinkedIn
              </TabsTrigger>
              <TabsTrigger value="paste">
                <ClipboardPaste className="mr-1.5 h-4 w-4" /> Paste text
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  onFile(e.dataTransfer.files?.[0]);
                }}
                className="flex w-full flex-col items-center justify-center rounded-lg border-2 border-dashed p-10 text-center transition-colors duration-200 hover:border-primary/50 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-progress"
              >
                {upload.isPending || reading ? <Loader2 className="h-8 w-8 animate-spin text-primary" /> : <FileText className="h-8 w-8 text-primary" />}
                <p className="mt-3 font-medium" aria-live="polite">
                  {upload.isPending ? 'Uploading…' : reading ? 'Reading your resume…' : 'Drop your resume or LinkedIn PDF here, or choose a file'}
                </p>
                <p className="text-sm text-muted-foreground">PDF, DOCX or TXT · up to 5 MB</p>
              </button>
              <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            </TabsContent>

            <TabsContent value="linkedin" className="space-y-4">
              <div className="space-y-1">
                <Label htmlFor="li">Your LinkedIn profile URL</Label>
                <div className="flex gap-2">
                  <Input id="li" placeholder="https://www.linkedin.com/in/your-name" value={url} onChange={(e) => setUrl(e.target.value)} />
                  <Button
                    variant="outline"
                    disabled={!LINKEDIN_URL.test(url)}
                    onClick={() => {
                      saveUrl.mutate();
                      window.open(url.replace(/\/?$/, '/'), '_blank', 'noopener');
                    }}
                  >
                    Open profile
                  </Button>
                </div>
                {url && !LINKEDIN_URL.test(url) && <p className="text-xs text-destructive">That doesn’t look like a linkedin.com/in/… profile link.</p>}
              </div>
              <div className="rounded-md border bg-secondary/40 p-4 text-sm">
                <p className="font-medium">LinkedIn doesn’t let other apps read a profile from its URL.</p>
                <p className="mt-1 text-muted-foreground">We won’t scrape it. Two ways that take under a minute:</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5">
                  <li>
                    On your profile, click <b>More → Save to PDF</b>, then drop that PDF in the <b>Upload a file</b> tab.
                  </li>
                  <li>Or copy your headline, About and Experience sections and paste them below.</li>
                </ol>
              </div>
              <Textarea rows={8} placeholder="Paste your LinkedIn headline, About and Experience…" value={text} onChange={(e) => setText(e.target.value)} />
              <Button onClick={() => paste.mutate()} disabled={busy || text.trim().length < 150}>
                {(paste.isPending || reading) && <Loader2 className="animate-spin" />} Read my profile
              </Button>
            </TabsContent>

            <TabsContent value="paste" className="space-y-3">
              <Textarea rows={12} placeholder="Paste your resume or profile text (experience, skills, education)…" value={text} onChange={(e) => setText(e.target.value)} />
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{text.trim().length < 150 ? `${150 - text.trim().length} more characters needed` : 'Ready'}</span>
                <Button onClick={() => paste.mutate()} disabled={busy || text.trim().length < 150}>
                  {(paste.isPending || reading) && <Loader2 className="animate-spin" />} Read my profile
                </Button>
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {onSample && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Just looking?</CardTitle>
              <CardDescription>See today’s real jobs scored for a made-up backend engineer in India who needs a visa.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" className="w-full" disabled={busy} onClick={onSample}>
                {sampleBusy && <Loader2 className="animate-spin" />} Use a sample resume
              </Button>
            </CardContent>
          </Card>
        )}
        {existing && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Already set up</CardTitle>
              <CardDescription>Continue with {existing}.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button className="w-full" onClick={onUseExisting}>
                Use my current profile <ArrowRight />
              </Button>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">What happens next</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>We pick out your roles, years of experience and skills.</p>
            <p>You correct anything we got wrong and tell us where you can work.</p>
            <p>Every open job is scored for you, with visa and location checked.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: review the extracted profile                                */
/* ------------------------------------------------------------------ */

function ProfileStep({
  parsed,
  profile,
  onBack,
  onNext,
}: {
  parsed?: ParsedView;
  profile: NonNullable<ProfileResponse['profile']>;
  onBack: () => void;
  onNext: () => void;
}) {
  const api = useApi();
  const [skills, setSkills] = useState(profile.skills);
  const [add, setAdd] = useState('');
  const [headline, setHeadline] = useState(profile.headline ?? '');
  const save = useMutation({
    mutationFn: () => api('/profile', { method: 'PATCH', body: JSON.stringify({ skills, headline }) }),
    onSuccess: onNext,
    onError: (e) => toast.error((e as Error).message),
  });
  const companies = [...new Set((parsed?.experience ?? []).map((e) => e.company).filter((c) => c && c !== 'Company'))].slice(0, 4);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{parsed?.fullName ? `Here’s what we read, ${parsed.fullName.split(' ')[0]}` : 'Here’s what we read'}</CardTitle>
        <CardDescription>Fix anything that’s off. Only list skills you genuinely have: tailored resumes never go beyond this list.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-1">
          <Label htmlFor="headline">Headline</Label>
          <Input id="headline" value={headline} onChange={(e) => setHeadline(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Badge variant="secondary">{profile.totalYearsExp} yrs experience</Badge>
          {profile.location && <Badge variant="outline">{profile.location}</Badge>}
          {companies.map((c) => (
            <Badge key={c} variant="outline">
              {c}
            </Badge>
          ))}
        </div>
        {!!parsed?.experience.length && (
          <div className="text-sm">
            <p className="mb-1 font-medium">Roles</p>
            <ul className="space-y-0.5 text-muted-foreground">
              {parsed.experience.slice(0, 5).map((e, i) => (
                <li key={i}>
                  {e.title} · {e.company} {e.startDate ? `(${monthYear(e.startDate)} – ${e.current ? 'now' : monthYear(e.endDate)})` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <p className="mb-2 text-sm font-medium">Skills ({skills.length})</p>
          <div className="flex flex-wrap gap-1.5">
            {skills.map((s) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs">
                {s}
                <button type="button" aria-label={`Remove ${s}`} className="-m-1 rounded-full p-1 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => setSkills(skills.filter((x) => x !== s))}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <form
            className="mt-2 flex max-w-sm gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const v = add.trim();
              if (v && !skills.some((s) => s.toLowerCase() === v.toLowerCase())) setSkills([...skills, v]);
              setAdd('');
            }}
          >
            <Input placeholder="Add a skill you have" value={add} onChange={(e) => setAdd(e.target.value)} />
            <Button type="submit" variant="outline" size="icon" aria-label="Add skill">
              <Plus />
            </Button>
          </form>
        </div>
        <div className="flex justify-between">
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft /> Back
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending || !skills.length}>
            {save.isPending && <Loader2 className="animate-spin" />} Looks right <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: five quick questions                                        */
/* ------------------------------------------------------------------ */

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" size="sm" aria-pressed={active} variant={active ? 'default' : 'outline'} onClick={onClick}>
      {children}
    </Button>
  );
}

function QuestionsStep({ initial, suggestions, onBack, onNext }: { initial: Partial<Prefs>; suggestions: string[]; onBack: () => void; onNext: () => void }) {
  const api = useApi();
  const { owner } = useToken();
  const [p, setP] = useState({
    titles: initial.titles ?? [],
    countries: initial.countries ?? [],
    authorizedCountries: initial.authorizedCountries ?? [],
    workModes: initial.workModes ?? [],
    openToRelocation: initial.openToRelocation ?? false,
    experienceLevel: initial.experienceLevel ?? '',
    salaryFloor: initial.salaryFloor ?? null,
    salaryCurrency: initial.salaryCurrency ?? 'USD',
  });
  const [role, setRole] = useState('');
  const set = (patch: Partial<typeof p>) => setP({ ...p, ...patch });
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = useMutation({
    mutationFn: () =>
      api('/profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({
          ...p,
          needsVisaSponsorship: p.countries.some((c) => !p.authorizedCountries.includes(c)),
          remoteOnly: p.workModes.length === 1 && p.workModes[0] === 'REMOTE',
          discoveryCompletedAt: new Date().toISOString(),
        }),
      }),
    onSuccess: () => {
      // Jobs for you opens with the same filters.
      writeFilters(owner, {
        countries: p.countries,
        includeRemote: true,
        workModes: p.workModes,
        level: p.experienceLevel,
        sort: 'score',
        minScore: '0',
        visa: p.countries.some((c) => !p.authorizedCountries.includes(c)) ? 'exclude-no' : '',
      });
      onNext();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>What are you looking for?</CardTitle>
        <CardDescription>Your answers filter and score every job. Change them any time in Settings.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <section className="space-y-2">
          <h3 className="font-medium">Where do you want to work?</h3>
          <CountryPicker value={p.countries} onChange={(countries) => set({ countries })} placeholder="Anywhere (leave empty)" />
          <p className="text-xs text-muted-foreground">Remote roles open to these countries are included automatically.</p>
        </section>
        <section className="space-y-2">
          <h3 className="font-medium">Where can you already work without a visa?</h3>
          <CountryPicker value={p.authorizedCountries} onChange={(authorizedCountries) => set({ authorizedCountries })} placeholder="Citizenship, PR or a current work visa" showCounts={false} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={p.openToRelocation} onChange={(e) => set({ openToRelocation: e.target.checked })} />
            I’m open to relocating
          </label>
        </section>
        <section className="space-y-2">
          <h3 className="font-medium">How do you want to work?</h3>
          <div className="flex flex-wrap gap-2">
            {['REMOTE', 'HYBRID', 'ONSITE'].map((m) => (
              <Choice key={m} active={p.workModes.includes(m)} onClick={() => set({ workModes: toggle(p.workModes, m) })}>
                {m === 'ONSITE' ? 'On-site' : m.charAt(0) + m.slice(1).toLowerCase()}
              </Choice>
            ))}
            <Choice active={!p.workModes.length} onClick={() => set({ workModes: [] })}>
              Don’t mind
            </Choice>
          </div>
        </section>
        <section className="space-y-2">
          <h3 className="font-medium">What’s next for you?</h3>
          <div className="flex flex-wrap gap-2">
            {[...new Set([...suggestions, ...p.titles])].map((t) => (
              <Choice key={t} active={p.titles.includes(t)} onClick={() => set({ titles: toggle(p.titles, t).slice(0, 5) })}>
                {t}
              </Choice>
            ))}
          </div>
          <form
            className="flex max-w-sm gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (role.trim()) set({ titles: [...new Set([...p.titles, role.trim()])].slice(0, 5) });
              setRole('');
            }}
          >
            <Input placeholder="Another role, e.g. Staff AI Engineer" value={role} onChange={(e) => setRole(e.target.value)} />
            <Button type="submit" variant="outline" size="icon" aria-label="Add role">
              <Plus />
            </Button>
          </form>
          <div className="flex flex-wrap gap-2 pt-1">
            {[
              ['', 'Any level'],
              ['entry', 'Entry'],
              ['mid', 'Mid'],
              ['senior', 'Senior'],
              ['leadership', 'Lead / manager'],
            ].map(([v, label]) => (
              <Choice key={v} active={p.experienceLevel === v} onClick={() => set({ experienceLevel: v })}>
                {label}
              </Choice>
            ))}
          </div>
        </section>
        <section className="space-y-2">
          <h3 className="font-medium">Salary floor (optional)</h3>
          <div className="flex max-w-sm gap-2">
            <NativeSelect className="w-28" value={p.salaryCurrency} onChange={(e) => set({ salaryCurrency: e.target.value })}>
              {['USD', 'EUR', 'GBP', 'INR', 'AED', 'CHF', 'CAD', 'AUD', 'SGD'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </NativeSelect>
            <Input type="number" min={0} step={5000} placeholder="e.g. 80000" value={p.salaryFloor ?? ''} onChange={(e) => set({ salaryFloor: e.target.value ? Number(e.target.value) : null })} />
          </div>
          <p className="text-xs text-muted-foreground">Only some postings publish pay, so this never hides a job.</p>
        </section>
        <div className="flex justify-between">
          <Button variant="ghost" onClick={onBack}>
            <ArrowLeft /> Back
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Find my jobs <ArrowRight />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Step 4: discover                                                    */
/* ------------------------------------------------------------------ */

function ResultsStep({ prefs, onRestart, onEdit }: { prefs: Partial<Prefs>; onRestart: () => void; onEdit: () => void }) {
  const api = useApi();
  const { ready } = useToken();
  const needsVisa = (prefs.countries ?? []).some((c) => !(prefs.authorizedCountries ?? []).includes(c));
  const params = useMemo(
    () =>
      new URLSearchParams({
        sort: 'score',
        pageSize: '10',
        includeRemote: 'true',
        ...(prefs.countries?.length ? { countries: prefs.countries.join(',') } : {}),
        ...(prefs.workModes?.length ? { workModes: prefs.workModes.join(',') } : {}),
        ...(prefs.experienceLevel ? { level: prefs.experienceLevel } : {}),
        ...(needsVisa ? { visa: 'exclude-no' } : {}),
      }),
    [prefs, needsVisa],
  );
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => api<SourcesResponse>('/jobs/sources'), enabled: ready, staleTime: 3_600_000 });
  const results = useQuery({ queryKey: ['discover-results', params.toString()], queryFn: () => api<FeedResponse>(`/jobs/feed?${params}`), enabled: ready, refetchInterval: (q) => (q.state.data?.matching ? 2500 : false) });
  const strongParams = new URLSearchParams(params);
  strongParams.set('minScore', '75');
  strongParams.set('pageSize', '1');
  const strong = useQuery({
    queryKey: ['discover-results', 'strong', params.toString()],
    queryFn: () => api<FeedResponse>(`/jobs/feed?${strongParams}`),
    enabled: ready,
    refetchInterval: (q) => (q.state.data?.matching ? 2500 : false),
  });

  const loaded = results.data;
  const modes = prefs.workModes?.length ? prefs.workModes.map((m) => MODE_LABEL[m]).join(', ') : 'Any work mode';

  if (results.error && !loaded) return <ErrorState error={results.error} onRetry={() => results.refetch()} />;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl bg-ink text-ink-foreground">
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-[1.4fr_1fr] lg:items-end">
          <div>
            {loaded && strong.data ? (
              <>
                <p className="font-display text-5xl font-semibold tracking-tight sm:text-6xl">
                  <CountUp value={strong.data.total} />
                </p>
                <p className="mt-2 text-lg">
                  strong matches, out of <span className="tnum">{loaded.total.toLocaleString()}</span> jobs that fit your answers
                </p>
              </>
            ) : (
              <p className="flex items-center gap-3 font-display text-2xl font-semibold">
                <Loader2 className="h-6 w-6 animate-spin text-stamp" /> Scoring {sources.data?.totalJobs ? sources.data.totalJobs.toLocaleString() : 'open'} jobs for you
              </p>
            )}
            {loaded?.matching && (
              <p className="mt-2 flex items-center gap-2 text-sm text-ink-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Still scoring, so this number will change
              </p>
            )}
          </div>
          <div className="space-y-3 text-sm text-ink-muted lg:text-right">
            <p>
              {prefs.titles?.join(', ') || 'Roles like your recent ones'}
              <br />
              {prefs.countries?.length ? prefs.countries.join(', ') : 'Anywhere'} · {modes}
            </p>
            <div className="flex flex-wrap gap-2 lg:justify-end">
              <Button size="sm" className="bg-ink-line text-ink-foreground hover:bg-ink-line/80" onClick={onEdit}>
                Change answers
              </Button>
              <Button size="sm" variant="ghost" className="text-ink-foreground hover:bg-ink-raised hover:text-ink-foreground" onClick={onRestart}>
                Use another resume
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-xl font-semibold">Your top matches</h2>
        <Button asChild variant="outline">
          <Link href="/jobs">
            See all jobs <ArrowRight />
          </Link>
        </Button>
      </div>
      {!loaded ? (
        <JobListSkeleton rows={4} />
      ) : loaded.items.length ? (
        <div className="space-y-3">
          {loaded.items.map((m, i) => (
            <JobCard key={m.id} m={m} index={i} />
          ))}
        </div>
      ) : (
        !loaded.matching && (
          <EmptyState
            icon={SearchX}
            title="Nothing fits all your answers yet"
            description="Add another country, allow more work modes, or try a broader role."
            action={<Button onClick={onEdit}>Change answers</Button>}
          />
        )
      )}
    </div>
  );
}
