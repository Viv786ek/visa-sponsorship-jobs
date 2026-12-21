'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input, Label, Textarea } from '@/components/ui/input';
import { useApi } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';

const EMPTY = { url: '', title: '', company: '', description: '' };

/** Brings in a job found elsewhere. Only the person who adds it can see it. */
export function AddJobDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const router = useRouter();
  const [f, setF] = useState(EMPTY);
  const add = useMutation({
    mutationFn: () => api<{ jobId: string }>('/jobs/import', { method: 'POST', body: JSON.stringify(Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim()))) }),
    onSuccess: ({ jobId }) => {
      ['feed', 'dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
      onOpenChange(false);
      setF(EMPTY);
      router.push(`/jobs/view?id=${jobId}`);
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const enough = f.description.trim().length >= 100;
  const ready = LOCAL_MODE ? enough && !!f.title.trim() : enough || /^https?:\/\//i.test(f.url);
  const field = (k: keyof typeof EMPTY) => ({ id: `add-${k}`, value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value }) });

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Add a job from another site"
      description={LOCAL_MODE ? 'Paste the posting from LinkedIn, Wellfound, Naukri or anywhere else.' : 'Paste the link. If that page needs a sign-in, paste the description too.'}
      footer={
        <Button onClick={() => add.mutate()} disabled={!ready || add.isPending}>
          {add.isPending && <Loader2 className="animate-spin" />} Add and score it
        </Button>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="add-url">Link{LOCAL_MODE && ' (optional)'}</Label>
          <Input type="url" placeholder="https://" {...field('url')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="add-title">Job title</Label>
          <Input {...field('title')} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="add-company">Company</Label>
          <Input {...field('company')} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="add-description">Job description{!LOCAL_MODE && ' (if the link is not public)'}</Label>
          <Textarea rows={8} {...field('description')} />
          {LOCAL_MODE && <p className="text-xs text-muted-foreground">At least 100 characters, so there is enough to score.</p>}
        </div>
      </div>
    </Dialog>
  );
}
