'use client';

import { useQuery } from '@tanstack/react-query';
import { useApi, useToken } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';

export const REPO_URL = 'https://github.com/Viv786ek/visa-sponsorship-jobs';

export interface IndexStatus {
  generatedAt?: string;
  totalJobs?: number;
  companies?: number;
  sources?: Array<{ source: string; ok: boolean; jobs: number }>;
}

export function ago(iso: string) {
  const h = Math.round((Date.now() - Date.parse(iso)) / 3_600_000);
  return h < 1 ? 'just now' : h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

/** One quiet line: how big and how fresh the job index is, and where the user's data lives. */
export function EditionBanner() {
  const api = useApi();
  const { ready } = useToken();
  const { data } = useQuery({ queryKey: ['sources'], queryFn: () => api<IndexStatus>('/jobs/sources'), enabled: ready, staleTime: 600_000 });
  if (!data?.totalJobs) return <p className="h-5 text-sm text-muted-foreground">{LOCAL_MODE && !data ? 'Loading the job index…' : ''}</p>;
  return (
    <p className="tnum flex flex-wrap gap-x-2 text-sm text-muted-foreground">
      <span>
        <b className="font-medium text-foreground">{data.totalJobs.toLocaleString()}</b> open jobs
        {data.generatedAt && `, updated ${ago(data.generatedAt)}`}
      </span>
      {LOCAL_MODE && <span className="hidden sm:inline">· your resume stays in this browser</span>}
    </p>
  );
}
