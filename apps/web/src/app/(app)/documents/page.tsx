'use client';

import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState, ErrorState, PageHeader } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/progress';
import { useApi, useToken } from '@/lib/api';
import type { GeneratedDoc } from '@/lib/types';
import { formatDate } from '@/lib/utils';

const LABELS: Record<string, string> = {
  TAILORED_RESUME: 'Tailored resume',
  COVER_LETTER: 'Cover letter',
  RECRUITER_EMAIL: 'Recruiter message',
  INTERVIEW_PREP: 'Interview prep',
};

export default function DocumentsPage() {
  const api = useApi();
  const { ready } = useToken();
  const [type, setType] = useState('');
  const { data, error, refetch } = useQuery({
    queryKey: ['documents', type],
    queryFn: () => api<GeneratedDoc[]>(`/documents${type ? `?type=${type}` : ''}`),
    enabled: ready,
  });

  return (
    <>
      <PageHeader
        title="Documents"
        description="Everything written for your applications, newest first."
        actions={
          <NativeSelect aria-label="Type of document" value={type} onChange={(e) => setType(e.target.value)} className="w-48">
            <option value="">All types</option>
            {Object.entries(LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </NativeSelect>
        }
      />
      {error && !data && <ErrorState error={error} onRetry={() => refetch()} />}
      {!data && !error && (
        <div className="grid gap-3 md:grid-cols-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {data?.length === 0 && (
        <EmptyState
          icon={FileText}
          title={type ? 'None of this type yet' : 'No documents yet'}
          description="Open a job and choose Tailored resume or Cover letter to write your first one."
          action={
            <Button asChild>
              <Link href="/jobs">Browse jobs</Link>
            </Button>
          }
        />
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {data?.map((d) => (
          <Link key={d.id} href={`/documents/view?id=${d.id}`} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full transition-[border-color,box-shadow] duration-200 hover:border-primary/40 hover:shadow-lift">
              <CardContent className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0">
                  <p className="font-medium">{d.job?.title ?? 'A job that has since closed'}</p>
                  <p className="text-sm text-muted-foreground">
                    {[d.job?.companyName, formatDate(d.createdAt)].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge variant="secondary">{LABELS[d.type] ?? d.type}</Badge>
                  {d.atsScoreAfter != null && <Badge variant="success">Keywords {d.atsScoreBefore}→{d.atsScoreAfter}%</Badge>}
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
