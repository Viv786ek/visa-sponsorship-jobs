'use client';

import { useMutation } from '@tanstack/react-query';
import { FileSearch, Loader2, Save } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { VisaPanel } from '@/components/app/job-panels';
import { MatchBreakdown, PageHeader, ScoreRing } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { useApi } from '@/lib/api';
import type { JdAnalysis, MatchResult } from '@/lib/types';

export default function AnalyzerPage() {
  const api = useApi();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [description, setDescription] = useState('');

  const analyze = useMutation({
    mutationFn: () =>
      api<{ analysis: JdAnalysis; match: MatchResult; visa?: { status: string; confidence: number; visaTypes: string[]; evidence: string[]; relocation: boolean; requiresAuthorizationIn: string[] } }>('/jobs/analyze', {
        method: 'POST',
        body: JSON.stringify({ description, title: title || undefined, company: company || undefined }),
      }),
    onError: (e) => toast.error((e as Error).message),
  });

  const save = useMutation({
    mutationFn: () => api<{ jobId: string }>('/jobs/import', { method: 'POST', body: JSON.stringify({ description, title: title || undefined, company: company || undefined }) }),
    onSuccess: ({ jobId }) => router.push(`/jobs/view?id=${jobId}`),
    onError: (e) => toast.error((e as Error).message),
  });

  const r = analyze.data;

  return (
    <>
      <PageHeader title="Check a job post" description="Paste a posting from anywhere to see your score, the gaps, and whether it sponsors visas." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 p-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input aria-label="Job title" placeholder="Job title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
              <Input aria-label="Company" placeholder="Company (optional)" value={company} onChange={(e) => setCompany(e.target.value)} />
            </div>
            <Label htmlFor="jd" className="block pt-1">
              Job description
            </Label>
            <Textarea id="jd" rows={16} value={description} onChange={(e) => setDescription(e.target.value)} />
            <div className="flex gap-2">
              <Button onClick={() => analyze.mutate()} disabled={description.length < 100 || analyze.isPending}>
                {analyze.isPending ? <Loader2 className="animate-spin" /> : <FileSearch />} Check it
              </Button>
              {r && (
                <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>
                  <Save /> Save and write documents
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {r && (
          <div className="animate-rise space-y-4">
            <Card>
              <CardContent className="flex items-center justify-around p-6">
                <ScoreRing score={r.match.score} size={96} label="Match" />
                <ScoreRing score={r.match.atsScore} size={96} label="Resume keywords" />
              </CardContent>
            </Card>
            {r.visa && (
              <VisaPanel job={{ visaStatus: r.visa.status, visaConfidence: r.visa.confidence, visaTypes: r.visa.visaTypes, visaEvidence: r.visa.evidence, relocation: r.visa.relocation, requiresAuthorizationIn: r.visa.requiresAuthorizationIn }} />
            )}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Why this score</CardTitle>
              </CardHeader>
              <CardContent>
                <MatchBreakdown breakdown={r.match.breakdown} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">What they ask for</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <p>
                  <span className="font-medium">Seniority:</span> {r.analysis.seniority === 'UNKNOWN' ? 'not stated' : r.analysis.seniority.toLowerCase()} · <span className="font-medium">Experience:</span>{' '}
                  {r.analysis.minYearsExperience == null ? 'not stated' : `${r.analysis.minYearsExperience}+ years`}
                </p>
                <Section title="Must have" items={r.analysis.requiredSkills} have={r.match.matchedSkills} />
                <Section title="Nice to have" items={r.analysis.preferredSkills} have={r.match.matchedSkills} />
                <Section title="Keywords" items={r.analysis.atsKeywords} have={r.match.matchedKeywords} />
                {r.match.recommendations.map((x, i) => (
                  <p key={i} className="text-muted-foreground">{x}</p>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}

function Section({ title, items, have }: { title: string; items: string[]; have: string[] }) {
  if (!items.length) return null;
  const h = new Set(have.map((s) => s.toLowerCase()));
  return (
    <div>
      <p className="mb-1 font-medium">{title}</p>
      <div className="flex flex-wrap gap-1">
        {items.map((s) => (
          <Badge key={s} variant={h.has(s.toLowerCase()) ? 'success' : 'warning'}>
            {s}
          </Badge>
        ))}
      </div>
    </div>
  );
}
