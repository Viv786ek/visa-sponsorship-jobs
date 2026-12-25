'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useApi, useToken } from '@/lib/api';
import { removeSample, sampleId } from '@/lib/sample-resume';
import { LOCAL_MODE } from '@/lib/session';
import type { Resume } from '@/lib/types';

/** Says plainly that these are a made-up person's matches, and offers the way out. */
export function SampleBanner() {
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const router = useRouter();
  const { data } = useQuery({ queryKey: ['resumes'], queryFn: () => api<Resume[]>('/resumes'), enabled: LOCAL_MODE && ready });
  const leave = useMutation({
    mutationFn: () => removeSample(api),
    onSuccess: async () => {
      await qc.resetQueries();
      router.push('/discover#source');
    },
    onError: (e) => toast.error((e as Error).message),
  });
  if (!LOCAL_MODE || !data?.some((r) => r.active && r.id === sampleId())) return null;
  return (
    <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm">
      <p>
        <b className="font-medium">You’re viewing a sample.</b> Asha Verma is made up; the jobs and scores are real.
      </p>
      <Button size="sm" onClick={() => leave.mutate()} disabled={leave.isPending}>
        Use my own resume
      </Button>
    </div>
  );
}
