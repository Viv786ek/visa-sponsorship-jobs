'use client';

import { useEffect, useState } from 'react';
import { ago } from '@/components/app/edition-banner';
import { API_URL } from '@/lib/api';
import { BASE_PATH, LOCAL_MODE } from '@/lib/session';

interface Stats {
  generatedAt: string | null;
  totalJobs: number;
  companies: number;
  countries: Array<{ code: string; name: string; count: number }>;
}

const SHORT: Record<string, string> = { US: 'United States', GB: 'United Kingdom', AE: 'United Arab Emirates' };

/** Live counts from the job index, shown as a departures board. No data means no numbers: nothing is invented. */
export function DeparturesBoard() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch(LOCAL_MODE ? `${BASE_PATH}/data/meta.json` : `${API_URL}/api/v1/public/stats`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setStats)
      .catch(() => setFailed(true));
  }, []);
  const rows = stats?.countries.slice(0, 8) ?? [];

  return (
    <div className="overflow-hidden rounded-2xl border border-ink-line bg-ink-raised shadow-2xl">
      <div className="flex items-baseline justify-between border-b border-ink-line px-5 py-4">
        <p className="font-display text-lg font-semibold">Open roles right now</p>
        <p className="text-xs text-ink-muted">{stats?.generatedAt ? `Updated ${ago(stats.generatedAt)}` : ''}</p>
      </div>
      <ul className="divide-y divide-ink-line/70" aria-busy={!stats && !failed}>
        {rows.map((c, i) => (
          <li key={c.code} className="flex items-center gap-4 px-5 py-3 [perspective:400px]">
            <span className="w-8 shrink-0 animate-flap font-mono text-sm text-stamp" style={{ animationDelay: `${i * 70}ms` }}>
              {c.code}
            </span>
            <span className="flex-1 animate-flap truncate" style={{ animationDelay: `${i * 70 + 60}ms` }}>
              {SHORT[c.code] ?? c.name}
            </span>
            <span className="tnum animate-flap font-mono" style={{ animationDelay: `${i * 70 + 120}ms` }}>
              {c.count.toLocaleString()}
            </span>
          </li>
        ))}
        {!stats && !failed && Array.from({ length: 8 }).map((_, i) => <li key={i} className="h-[49px]" />)}
        {(failed || (stats && !rows.length)) && <li className="px-5 py-10 text-center text-sm text-ink-muted">Counts are unavailable at the moment.</li>}
      </ul>
      {stats && rows.length > 0 && (
        <p className="tnum border-t border-ink-line px-5 py-3 text-sm text-ink-muted">
          {stats.totalJobs.toLocaleString()} jobs from {stats.companies.toLocaleString()} companies in {stats.countries.length} countries
        </p>
      )}
    </div>
  );
}
