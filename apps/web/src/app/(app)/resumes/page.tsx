'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, Download, Loader2, RefreshCw, Star, Trash2, UploadCloud } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ErrorState, PageHeader, ScoreRing } from '@/components/app/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/progress';
import { download, useApi, useToken } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';
import type { Resume } from '@/lib/types';
import { cn, formatDate, monthYear } from '@/lib/utils';

export default function ResumesPage() {
  const api = useApi();
  const { ready } = useToken();
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['resumes'],
    queryFn: () => api<Resume[]>('/resumes'),
    enabled: ready,
    // Poll while anything is still parsing.
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'PARSING' || r.status === 'UPLOADED') ? 2500 : false),
  });
  const [confirm, confirmDialog] = useConfirm();
  const parsing = !!list.data?.some((r) => r.status === 'PARSING' || r.status === 'UPLOADED');
  const refresh = () => ['resumes', 'resume', 'profile', 'feed', 'dashboard', 'insights', 'discover-results'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  // Reading finishes in the background on the server; everything built on the profile changes with it.
  const wasParsing = useRef(false);
  useEffect(() => {
    if (wasParsing.current && !parsing) refresh();
    wasParsing.current = parsing;
  });
  const exists = list.data?.some((r) => r.id === selected);
  const activeId = (exists ? selected : null) ?? list.data?.find((r) => r.active)?.id ?? list.data?.find((r) => r.status === 'PARSED')?.id;
  const detail = useQuery({ queryKey: ['resume', activeId], queryFn: () => api<Resume>(`/resumes/${activeId}`), enabled: ready && !!activeId });

  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append('file', file);
      return api<Resume>('/resumes', { method: 'POST', body: fd });
    },
    onSuccess: (r) => {
      setSelected(r.id);
      toast.success(r.status === 'PARSED' ? 'Resume read. Your scores are updated.' : 'Uploaded. Reading it now.');
      refresh();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const action = useMutation({
    mutationFn: ({ id, op }: { id: string; op: 'reparse' | 'activate' | 'delete' }) =>
      op === 'delete' ? api(`/resumes/${id}`, { method: 'DELETE' }) : api(`/resumes/${id}/${op}`, { method: 'POST' }),
    onSuccess: refresh,
    onError: (e) => toast.error((e as Error).message),
  });

  async function downloadResume(id: string, fileName: string) {
    try {
      const { url } = await api<{ url: string }>(`/resumes/${id}/download`);
      // This edition keeps the text, not the original file, so the copy is a Word document.
      download(url, LOCAL_MODE ? `${fileName.replace(/\.\w+$/, '')}.doc` : fileName);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function onFiles(files: FileList | null) {
    const f = files?.[0];
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name)) return toast.error('Use a PDF, Word (.docx) or text file.');
    if (f.size > 5 * 1024 * 1024) return toast.error('That file is over 5 MB. Export a smaller one.');
    upload.mutate(f);
  }

  const parsed = detail.data?.parsed as
    | { fullName?: string; headline?: string; skills: string[]; experience: Array<{ company: string; title: string; startDate?: string; endDate?: string; current: boolean }>; education: Array<{ institution: string; degree?: string }>; projects: Array<{ name: string }>; certifications: Array<{ name: string }> }
    | undefined;

  return (
    <>
      <PageHeader title="Profile" description="Your resumes and what we read from them. The active one drives your matches and documents." />

      <button
        type="button"
        disabled={upload.isPending}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFiles(e.dataTransfer.files);
        }}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'mb-6 flex w-full flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 text-center transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          list.data?.length ? 'py-6' : 'py-12',
          dragging ? 'border-primary bg-accent' : 'hover:border-primary/50 hover:bg-accent/60',
        )}
      >
        {upload.isPending ? <Loader2 className="h-7 w-7 animate-spin text-primary" /> : <UploadCloud className="h-7 w-7 text-primary" />}
        <span className="mt-3 font-medium">{list.data?.length ? 'Add another resume' : 'Drop your resume here, or choose a file'}</span>
        <span className="text-sm text-muted-foreground">
          PDF, Word or text, up to 5 MB. {LOCAL_MODE ? 'It is read in your browser and never uploaded.' : 'Stored in your private account.'}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.docx,.txt"
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          // Lets the same file be picked again after a failed try.
          e.target.value = '';
        }}
      />
      {confirmDialog}
      {list.error && !list.data && <ErrorState error={list.error} onRetry={() => list.refetch()} />}
      {list.isLoading && <Skeleton className="h-40" />}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-2">
          {list.data?.map((r) => (
            <Card key={r.id} className={cn('transition-[border-color,box-shadow] duration-200 hover:border-primary/40', activeId === r.id && 'border-primary shadow-lift')}>
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <button type="button" onClick={() => setSelected(r.id)} className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <p className="truncate font-medium">{r.fileName}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(r.createdAt)}</p>
                  <span className="mt-2 flex flex-wrap gap-1">
                    {r.active && r.status === 'PARSED' && <Badge variant="default">Active</Badge>}
                    {(r.status === 'PARSING' || r.status === 'UPLOADED') && (
                      <Badge variant="secondary">
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" /> Reading…
                      </Badge>
                    )}
                    {r.status === 'FAILED' && <Badge variant="destructive">Couldn’t read it</Badge>}
                  </span>
                  {r.status === 'FAILED' && r.errorMessage && <p className="mt-1 text-xs text-destructive">{r.errorMessage}</p>}
                </button>
                <div className="flex items-center">
                  {r.healthScore != null && <ScoreRing score={r.healthScore} size={44} label={undefined} />}
                  {!r.active && r.status === 'PARSED' && (
                    <Button size="icon" variant="ghost" title="Use for matching" aria-label={`Use ${r.fileName} for matching`} onClick={() => action.mutate({ id: r.id, op: 'activate' })}>
                      <Star />
                    </Button>
                  )}
                  {(r.active || r.status === 'FAILED') && (
                    <Button size="icon" variant="ghost" title="Read it again" aria-label={`Read ${r.fileName} again`} disabled={action.isPending} onClick={() => action.mutate({ id: r.id, op: 'reparse' })}>
                      <RefreshCw />
                    </Button>
                  )}
                  <Button size="icon" variant="ghost" title="Download" aria-label={`Download ${r.fileName}`} onClick={() => downloadResume(r.id, r.fileName)}>
                    <Download />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Delete"
                    aria-label={`Delete ${r.fileName}`}
                    onClick={async () =>
                      (await confirm({ title: 'Delete this resume?', description: `${r.fileName} is removed for good.${r.active ? ' It is the one your matches are based on.' : ''}`, confirm: 'Delete resume', destructive: true })) &&
                      action.mutate({ id: r.id, op: 'delete' })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {parsed && detail.data && (
          <div className="space-y-4 lg:col-span-3">
            <Card>
              <CardHeader>
                <CardTitle>{parsed.fullName ?? 'Your profile'}</CardTitle>
                <CardDescription>{parsed.headline}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Skills ({parsed.skills.length})</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {parsed.skills.map((s) => (
                      <Badge key={s} variant="secondary">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div>
                  <h4 className="mb-2 text-sm font-semibold">Experience</h4>
                  <ul className="space-y-1 text-sm">
                    {parsed.experience.map((e, i) => (
                      <li key={i}>
                        <span className="font-medium">{e.title}</span> · {e.company}{' '}
                        <span className="text-muted-foreground">
                          ({monthYear(e.startDate)} – {e.current ? 'now' : monthYear(e.endDate)})
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="grid gap-4 sm:grid-cols-3 text-sm">
                  {parsed.education.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-semibold">Education</h4>
                    {parsed.education.map((e, i) => (
                      <p key={i}>{[e.degree, e.institution].filter(Boolean).join(', ')}</p>
                    ))}
                  </div>
                  )}
                  {parsed.projects.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-semibold">Projects</h4>
                    {parsed.projects.map((p) => <p key={p.name}>{p.name}</p>)}
                  </div>
                  )}
                  {parsed.certifications.length > 0 && (
                  <div>
                    <h4 className="mb-1 font-semibold">Certifications</h4>
                    {parsed.certifications.map((c) => <p key={c.name}>{c.name}</p>)}
                  </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {detail.data.healthReport && (
              <Card>
                <CardHeader>
                  <CardTitle>Resume health · {detail.data.healthReport.score}/100</CardTitle>
                  <CardDescription>The open items are what would help most.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {detail.data.healthReport.checks.map((c) => (
                    <div key={c.id} className="flex items-start gap-2 text-sm">
                      {c.passed ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />}
                      <div>
                        <p className="font-medium">{c.label}</p>
                        {!c.passed && <p className="text-muted-foreground">{c.tip}</p>}
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </>
  );
}
