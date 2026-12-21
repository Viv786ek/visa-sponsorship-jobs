'use client';

import { useQuery } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import Link from 'next/link';
import { JobCard } from '@/components/app/job-card';
import { EmptyState, ErrorState, JobListSkeleton, PageHeader } from '@/components/app/shared';
import { Button } from '@/components/ui/button';
import { useApi, useToken } from '@/lib/api';
import type { FeedResponse } from '@/lib/types';

export default function SavedJobsPage() {
  const api = useApi();
  const { ready } = useToken();
  const saved = useQuery({ queryKey: ['saved'], queryFn: () => api<FeedResponse>('/jobs/feed?saved=true&sort=score&pageSize=50&includeRemote=true'), enabled: ready });

  return (
    <>
      <PageHeader title="Saved jobs" description="Open one to tailor your resume, prepare and apply." />
      {!saved.data && !saved.error && <JobListSkeleton rows={3} />}
      {saved.error && !saved.data && <ErrorState error={saved.error} onRetry={() => saved.refetch()} />}
      {saved.data && saved.data.items.length === 0 && (
        <EmptyState
          icon={Bookmark}
          title="Nothing saved yet"
          description="Use the bookmark on any job to keep it here."
          action={
            <Button asChild>
              <Link href="/jobs">Browse jobs</Link>
            </Button>
          }
        />
      )}
      <div className="space-y-3">
        {saved.data?.items.filter((m) => m.saved).map((m, i) => (
          <JobCard key={m.id} m={m} index={i} />
        ))}
      </div>
    </>
  );
}
