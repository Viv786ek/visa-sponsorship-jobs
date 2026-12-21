import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(d?: string | Date | null) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function relativeDays(d?: string | Date | null) {
  if (!d) return '';
  const days = Math.round((Date.now() - new Date(d).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days}d ago`;
}

export function scoreTone(score: number) {
  if (score >= 75) return 'text-success';
  if (score >= 55) return 'text-warning';
  return 'text-destructive';
}

export function formatSalary(min?: number | null, max?: number | null, currency?: string | null) {
  if (!min && !max) return null;
  const fmt = (n: number) =>
    currency === 'INR' ? `₹${(n / 100_000).toFixed(1)}L` : `${currency ?? ''} ${Math.round(n / 1000)}k`.trim();
  return [min, max].filter(Boolean).map((n) => fmt(n as number)).join(' – ');
}

/** "2021-01" → "Jan 2021". Years and free text pass through unchanged. */
export function monthYear(d?: string | null) {
  const m = /^(\d{4})-(\d{2})/.exec(d ?? '');
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, 15).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : d || '?';
}

export function formatDateTime(d?: string | Date | null) {
  if (!d) return '—';
  return new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Local wall-clock value for <input type="datetime-local"> / <input type="date">. */
export function toLocalInput(d: string | Date | null | undefined, kind: 'date' | 'datetime' = 'datetime') {
  if (!d) return '';
  const x = new Date(d);
  return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, kind === 'date' ? 10 : 16);
}

const SOURCE_NAMES: Record<string, string> = {
  GREENHOUSE: 'Greenhouse', LEVER: 'Lever', ASHBY: 'Ashby', WORKABLE: 'Workable', SMARTRECRUITERS: 'SmartRecruiters', RECRUITEE: 'Recruitee', PERSONIO: 'Personio',
  REMOTIVE: 'Remotive', REMOTEOK: 'Remote OK', WEWORKREMOTELY: 'We Work Remotely', HIMALAYAS: 'Himalayas', JOBICY: 'Jobicy', ARBEITNOW: 'Arbeitnow', WORKINGNOMADS: 'Working Nomads',
  ADZUNA: 'Adzuna', JOOBLE: 'Jooble', REED: 'Reed', USAJOBS: 'USAJOBS', CAREER_PAGE: 'Career page', FIRECRAWL: 'Career page', MANUAL: 'Added by you',
  LINKEDIN: 'LinkedIn', NAUKRI: 'Naukri', INDEED: 'Indeed', WELLFOUND: 'Wellfound', REFERRAL: 'Referral', INSTAHYRE: 'Instahyre', HIRIST: 'Hirist', FOUNDIT: 'Foundit',
};
export const sourceName = (s: string) => SOURCE_NAMES[s] ?? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' ');

export const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'To apply', APPLIED: 'Applied', SCREENING: 'Screening', INTERVIEWING: 'Interviewing', OFFER: 'Offer', ACCEPTED: 'Accepted', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn', GHOSTED: 'No reply',
};
export const MODE_LABEL: Record<string, string> = { REMOTE: 'Remote', HYBRID: 'Hybrid', ONSITE: 'On-site' };
