'use client';

import { APPLICATION_STATUSES } from '@copilot/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, ExternalLink, Loader2, MailCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, useConfirm } from '@/components/ui/dialog';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useApi } from '@/lib/api';
import type { Application } from '@/lib/types';
import { formatDate, formatDateTime, sourceName, STATUS_LABEL, toLocalInput } from '@/lib/utils';

const SOURCES = ['LINKEDIN', 'INDEED', 'WELLFOUND', 'NAUKRI', 'INSTAHYRE', 'HIRIST', 'FOUNDIT', 'CAREER_PAGE', 'REFERRAL', 'MANUAL'];
const OUTCOMES: Record<string, string> = { PENDING: 'Waiting to hear', PASSED: 'Passed', FAILED: 'Not passed' };

export const followUpDue = (a: Application) => !!a.followUpAt && new Date(a.followUpAt) <= new Date() && ['APPLIED', 'SCREENING'].includes(a.status);

function Field({ label, name, className, ...props }: { label: string; name: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={`space-y-1.5 ${className ?? ''}`}>
      <Label htmlFor={`app-${name}`}>{label}</Label>
      <Input id={`app-${name}`} name={name} {...props} />
    </div>
  );
}

/** One application: its details, interviews and follow-up. `app` null means a new one. */
export function ApplicationSheet({ app, open, onClose }: { app: Application | null; open: boolean; onClose: () => void }) {
  const api = useApi();
  const qc = useQueryClient();
  const [confirm, confirmDialog] = useConfirm();
  const refresh = () => ['applications', 'dashboard', 'notifications'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
  const onError = (e: Error) => toast.error(e.message);

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(app ? `/applications/${app.id}` : '/applications', { method: app ? 'PATCH' : 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      refresh();
      toast.success(app ? 'Changes saved' : 'Application added');
      onClose();
    },
    onError,
  });
  const act = useMutation({
    mutationFn: ({ path, method, body }: { path: string; method: string; body?: unknown; done: string }) => api(path, { method, ...(body ? { body: JSON.stringify(body) } : {}) }),
    onSuccess: (_r, v) => {
      refresh();
      toast.success(v.done);
    },
    onError,
  });

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const entries = Object.entries(Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>).map(([k, v]) => [k, v.trim()] as const);
    // Editing: an emptied field is cleared. New: empty fields are left out.
    const body = Object.fromEntries(app ? entries.map(([k, v]) => [k, v === '' ? null : v]) : entries.filter(([, v]) => v !== ''));
    if (app) {
      // Send only what changed, so moving to a new status can still set its own dates.
      const was: Record<string, unknown> = { ...app, appliedAt: toLocalInput(app.appliedAt, 'date') || null, followUpAt: toLocalInput(app.followUpAt, 'date') || null };
      for (const k of Object.keys(body)) if ((was[k] ?? null) === body[k]) delete body[k];
      if (!Object.keys(body).length) return onClose();
    }
    // Midday keeps the chosen calendar day in every timezone.
    for (const k of ['appliedAt', 'followUpAt']) if (body[k]) body[k] = new Date(`${body[k]}T12:00`).toISOString();
    save.mutate(body);
  }

  async function remove() {
    if (!app || !(await confirm({ title: 'Delete this application?', description: `${app.role} at ${app.company}, with its interviews and notes, will be removed for good.`, confirm: 'Delete application', destructive: true }))) return;
    act.mutate({ path: `/applications/${app.id}`, method: 'DELETE', done: 'Application deleted' }, { onSuccess: onClose });
  }

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(o) => !o && onClose()}
        title={app ? app.role : 'Add an application'}
        description={app ? app.company : undefined}
        footer={
          <>
            {app && (
              <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={remove}>
                <Trash2 /> Delete
              </Button>
            )}
            <Button type="submit" form="application-form" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" />} {app ? 'Save changes' : 'Add application'}
            </Button>
          </>
        }
      >
        {app && (app.jobId || app.jobUrl) && (
          <div className="mb-5 flex flex-wrap gap-2">
            {app.jobId && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/jobs/view?id=${app.jobId}`}>Match and documents</Link>
              </Button>
            )}
            {app.jobUrl && (
              <Button size="sm" variant="outline" asChild>
                <a href={app.jobUrl} target="_blank" rel="noopener noreferrer">
                  Original posting <ExternalLink />
                </a>
              </Button>
            )}
          </div>
        )}

        {app && followUpDue(app) && (
          <div className="mb-5 flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm sm:flex-row sm:items-center">
            <p className="flex-1">
              Follow-up was due {formatDate(app.followUpAt)}. {app.recruiterName ? `Write to ${app.recruiterName}` : 'Write to the recruiter'}, then mark it here.
            </p>
            <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ path: `/applications/${app.id}/follow-up-sent`, method: 'POST', done: 'Noted. We’ll remind you again in a week.' })}>
              <MailCheck /> I followed up
            </Button>
          </div>
        )}

        <form id="application-form" key={app ? `${app.id}:${app.updatedAt}` : 'new'} onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field label="Role" name="role" required maxLength={200} defaultValue={app?.role} />
          <Field label="Company" name="company" required maxLength={200} defaultValue={app?.company} />
          <div className="space-y-1.5">
            <Label htmlFor="app-status">Status</Label>
            <NativeSelect id="app-status" name="status" defaultValue={app?.status ?? 'APPLIED'}>
              {APPLICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app-source">Where you found it</Label>
            <NativeSelect id="app-source" name="source" defaultValue={app?.source ?? 'LINKEDIN'}>
              {[...new Set([...(app ? [app.source] : []), ...SOURCES])].map((s) => (
                <option key={s} value={s}>
                  {sourceName(s)}
                </option>
              ))}
            </NativeSelect>
          </div>
          <Field label="Applied on" name="appliedAt" type="date" defaultValue={toLocalInput(app?.appliedAt, 'date')} />
          <Field label="Follow up on" name="followUpAt" type="date" defaultValue={toLocalInput(app?.followUpAt, 'date')} />
          <Field label="Recruiter" name="recruiterName" maxLength={100} defaultValue={app?.recruiterName ?? ''} />
          <Field label="Recruiter email" name="recruiterEmail" type="email" defaultValue={app?.recruiterEmail ?? ''} />
          <Field label="Link to the posting" name="jobUrl" type="url" className="sm:col-span-2" defaultValue={app?.jobUrl ?? ''} />
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="app-notes">Notes</Label>
            <Textarea id="app-notes" name="notes" rows={4} maxLength={5000} defaultValue={app?.notes ?? ''} />
          </div>
        </form>

        {app && (
          <section className="mt-8">
            <h3 className="font-display font-semibold">Interviews</h3>
            <ul className="mt-3 space-y-2">
              {app.interviews.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{i.round}</p>
                    <p className="text-muted-foreground">{formatDateTime(i.scheduledAt)}</p>
                  </div>
                  {new Date(i.scheduledAt) > new Date() ? (
                    <Badge variant="secondary">Upcoming</Badge>
                  ) : (
                    <NativeSelect
                      aria-label={`Outcome of ${i.round}`}
                      className="h-9 w-40"
                      value={i.outcome ?? 'PENDING'}
                      onChange={(e) => act.mutate({ path: `/applications/interviews/${i.id}`, method: 'PATCH', body: { outcome: e.target.value }, done: 'Outcome saved' })}
                    >
                      {Object.entries(OUTCOMES).map(([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                  <Button size="icon" variant="ghost" aria-label={`Remove ${i.round}`} onClick={() => act.mutate({ path: `/applications/interviews/${i.id}`, method: 'DELETE', done: 'Interview removed' })}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
            <form
              className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const f = new FormData(form);
                act.mutate(
                  { path: `/applications/${app.id}/interviews`, method: 'POST', body: { round: f.get('round'), scheduledAt: new Date(String(f.get('when'))).toISOString() }, done: 'Interview added' },
                  { onSuccess: () => form.reset() },
                );
              }}
            >
              <Field label="Round" name="round" required maxLength={100} placeholder="Technical interview" />
              <Field label="Date and time" name="when" type="datetime-local" required />
              <Button type="submit" variant="outline" disabled={act.isPending}>
                <CalendarPlus /> Add
              </Button>
            </form>
          </section>
        )}
      </Sheet>
      {confirmDialog}
    </>
  );
}
