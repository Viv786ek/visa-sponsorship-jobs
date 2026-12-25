'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ago } from '@/components/app/edition-banner';
import { Button } from '@/components/ui/button';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { API_URL } from '@/lib/api';
import { BASE_PATH, LOCAL_MODE } from '@/lib/session';

interface SponsorList {
  generatedAt: string | null;
  countries: Array<{ code: string; name: string; employers: number }>;
  employers: Array<{ company: string; roles: number; countries: Array<[code: string, roles: number]>; relocation: boolean; quote: string }>;
}
const PAGE = 30;

export function SponsorDirectory() {
  const [list, setList] = useState<SponsorList | null>(null);
  const [failed, setFailed] = useState(false);
  const [country, setCountry] = useState('');
  const [term, setTerm] = useState('');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    setCountry(new URLSearchParams(window.location.search).get('country')?.toUpperCase() ?? '');
    fetch(LOCAL_MODE ? `${BASE_PATH}/data/sponsors.json` : `${API_URL}/api/v1/public/sponsors`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setList)
      .catch(() => setFailed(true));
  }, []);

  // The country is in the address, so a filtered list can be shared.
  const pick = (code: string) => {
    setCountry(code);
    setShown(PAGE);
    window.history.replaceState(null, '', code ? `?country=${code}` : window.location.pathname);
  };
  const names = useMemo(() => new Map(list?.countries.map((c) => [c.code, c.name])), [list]);
  const rows = useMemo(() => {
    const q = term.trim().toLowerCase();
    return (list?.employers ?? [])
      .map((e) => {
        // With a country picked, count the roles there and name it first.
        const here = e.countries.filter(([c]) => c === country);
        return { ...e, shown: country ? (here[0]?.[1] ?? 0) : e.roles, codes: [...here, ...e.countries.filter(([c]) => c !== country)].map(([c]) => c) };
      })
      .filter((e) => e.shown && (!q || e.company.toLowerCase().includes(q)))
      .sort((a, b) => b.shown - a.shown);
  }, [list, country, term]);

  if (failed) return <p className="mt-12 rounded-lg border p-8 text-center text-muted-foreground">The list couldn’t be loaded. Try again in a few minutes.</p>;
  return (
    <>
      <div className="mt-8 grid max-w-2xl gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="country">Country</Label>
          <NativeSelect id="country" className="w-full" value={country} onChange={(e) => pick(e.target.value)}>
            <option value="">All countries</option>
            {country && list && !names.has(country) && <option value={country}>{country} (0)</option>}
            {list?.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.employers})
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="space-y-1">
          <Label htmlFor="company">Company</Label>
          <Input
            id="company"
            placeholder="Search by name"
            value={term}
            onChange={(e) => {
              setTerm(e.target.value);
              setShown(PAGE);
            }}
          />
        </div>
      </div>
      <p className="tnum mt-6 text-sm text-muted-foreground" aria-live="polite">
        {list ? `${rows.length.toLocaleString()} ${rows.length === 1 ? 'employer' : 'employers'}${list.generatedAt ? `, updated ${ago(list.generatedAt)}` : ''}` : 'Loading…'}
      </p>
      <ul className="mt-3 divide-y border-y">
        {rows.slice(0, shown).map((e) => (
          <li key={e.company} className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[1fr_1.6fr_auto]">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold">{e.company}</h2>
              <p className="text-sm text-muted-foreground">
                {e.codes.slice(0, 3).map((c) => names.get(c) ?? c).join(', ') || 'Location not stated'}
                {e.codes.length > 3 && ` and ${e.codes.length - 3} more`}
                {e.relocation && ' · relocation help'}
              </p>
            </div>
            <blockquote className="min-w-0 break-words text-sm leading-relaxed">“{e.quote}”</blockquote>
            <Button variant="outline" size="sm" asChild className="justify-self-start">
              <Link href={LOCAL_MODE ? `/jobs?q=${encodeURIComponent(e.company)}${country && `&countries=${country}`}` : '/register'}>
                {e.shown} {e.shown === 1 ? 'role' : 'roles'}
              </Link>
            </Button>
          </li>
        ))}
      </ul>
      {list && !rows.length && <p className="py-10 text-center text-muted-foreground">No employer matches. Try another country or clear the search.</p>}
      {rows.length > shown && (
        <Button variant="outline" className="mt-6" onClick={() => setShown(shown + PAGE)}>
          Show more
        </Button>
      )}
    </>
  );
}
