import { ArrowRight, Check, Minus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DeparturesBoard } from '@/components/marketing/departures-board';
import { LOCAL, SiteFooter, SiteHeader } from '@/components/marketing/chrome';
import { Button } from '@/components/ui/button';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = { alternates: SITE_URL ? { canonical: '/' } : undefined };

const JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Visa Sponsorship Jobs',
  url: SITE_URL || undefined,
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Any',
  description: 'AI job search for visa sponsorship, remote and relocation jobs worldwide, matched to your resume.',
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
};

const STEPS = [
  { title: 'Add your resume', body: 'A PDF, Word file, LinkedIn export or pasted text. We read your roles, years and skills, and you correct anything we got wrong.' },
  { title: 'Say where you can work', body: 'Pick the countries you want and the ones where you already have the right to work. That decides which jobs need a sponsor.' },
  { title: 'Apply to the ones that fit', body: 'Each job shows its score, the reasons, and the gaps. Tailor your resume, then track replies, interviews and follow-ups.' },
];

const EXAMPLE = [
  { ok: true, text: 'You have 6 of 7 must-have skills' },
  { ok: true, text: 'Asks for 5+ years; you have 7' },
  { ok: true, text: 'The posting says it sponsors visas' },
  { ok: false, text: 'Missing: Kafka' },
];

const FAQ = [
  ['Where do the jobs come from?', 'Public company career boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters, Recruitee, Personio) and public job feeds, refreshed every few hours. We don’t scrape LinkedIn, Indeed or Wellfound; paste a job from those sites and it is scored the same way.'],
  ['How do you know a company sponsors visas?', 'We read what the posting says, and check employers against the official UK and Dutch sponsor registers. Every label shows its evidence and how confident we are. Always confirm with the employer before you rely on it.'],
  ['Will it invent things on my resume?', 'A tailored resume is compared with your original, and skills, employers and numbers that aren’t in it are removed or flagged. Read it through before you send it.'],
  ['Does it apply for me?', 'No. It prepares the documents and answers; you submit on the employer’s own site.'],
  [
    'What happens to my resume?',
    LOCAL
      ? 'In this edition it stays in your browser. It is not uploaded to us. If you add your own Gemini key, the text is sent to Google to write documents.'
      : 'It is stored in your private account and used only to match you and write your documents. You can download everything or delete your account, files included, from Settings.',
  ],
];

export default function Landing() {
  const start = LOCAL ? '/discover' : '/register';
  return (
    <div className="min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }} />
      <div className="bg-ink text-ink-foreground">
        <SiteHeader onInk />
        <section className="container grid items-center gap-12 pb-20 pt-10 lg:grid-cols-[1.1fr_1fr] lg:pb-28 lg:pt-16">
          <div className="min-w-0">
            <h1 className="animate-rise font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Find the jobs that can sponsor your visa</h1>
            <p className="mt-6 max-w-xl animate-rise text-lg text-ink-muted" style={{ animationDelay: '80ms' }}>
              Real openings worldwide, scored against your resume and your right to work, so you spend your time on employers who can actually hire you.
            </p>
            <div className="mt-8 flex animate-rise flex-wrap items-center gap-x-5 gap-y-3" style={{ animationDelay: '160ms' }}>
              <Button size="lg" asChild className="group">
                <Link href={start}>
                  Match my resume <ArrowRight className="transition-transform duration-200 group-hover:translate-x-0.5" />
                </Link>
              </Button>
              {LOCAL && (
                <Button size="lg" variant="outline" asChild className="border-ink-line bg-transparent text-ink-foreground hover:bg-ink-raised hover:text-ink-foreground">
                  <Link href="/discover?sample=1">Try a sample resume</Link>
                </Button>
              )}
              <p className="text-sm text-ink-muted">{LOCAL ? 'Free, and no account needed' : 'Free to use'}</p>
            </div>
            <svg viewBox="0 0 480 90" className="mt-12 hidden w-full max-w-lg text-stamp sm:block" aria-hidden>
              <mask id="route">
                <path d="M14 74C120 6 330 0 462 30" pathLength={1} strokeDasharray={1} className="animate-route fill-none stroke-white" strokeWidth="8" />
              </mask>
              <path d="M14 74C120 6 330 0 462 30" mask="url(#route)" className="fill-none stroke-current" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 9" />
              <circle cx="14" cy="74" r="5" className="fill-ink-foreground" />
              <circle cx="462" cy="30" r="6" className="fill-none stroke-current" strokeWidth="3" />
            </svg>
          </div>
          <DeparturesBoard />
        </section>
      </div>

      <main>
        <section className="container py-20">
          <h2 className="max-w-xl font-display text-3xl font-semibold tracking-tight sm:text-4xl">From resume to shortlist in a few minutes</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t-2 border-foreground pt-5">
                <p className="font-display text-sm font-semibold text-primary">Step {i + 1}</p>
                <h3 className="mt-2 font-display text-xl font-semibold">{s.title}</h3>
                <p className="mt-2 text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-y bg-card">
          <div className="container grid items-center gap-12 py-20 lg:grid-cols-2">
            <div>
              <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">A score you can argue with</h2>
              <p className="mt-4 max-w-lg text-muted-foreground">
                The score is computed from your skills, experience, role, location and right to work, with the same rules for every job. You see each reason and each gap, so you can judge the match yourself.
              </p>
            </div>
            <figure className="mx-auto w-full max-w-md">
              <div className="relative rounded-xl border bg-background p-6 shadow-lift">
                <p className="font-display text-lg font-semibold">Senior Backend Engineer</p>
                <p className="text-sm text-muted-foreground">Berlin, Germany · Hybrid</p>
                <p className="mt-5 font-display text-5xl font-semibold text-success">
                  86<span className="text-xl text-muted-foreground"> / 100</span>
                </p>
                <ul className="mt-5 space-y-2 text-sm">
                  {EXAMPLE.map((r) => (
                    <li key={r.text} className="flex items-center gap-2">
                      {r.ok ? <Check className="h-4 w-4 text-success" /> : <Minus className="h-4 w-4 text-warning" />}
                      {r.text}
                    </li>
                  ))}
                </ul>
                <span className="absolute right-5 top-[5.5rem] -rotate-6 animate-stamp rounded-md border-2 border-success px-2.5 py-1 font-display text-sm font-semibold text-success">Sponsors visas</span>
              </div>
              <figcaption className="mt-3 text-center text-xs text-muted-foreground">Illustration of a match card, not a real posting</figcaption>
            </figure>
          </div>
        </section>

        <section className="container grid gap-10 py-20 md:grid-cols-2">
          {[
            { href: '/sponsors', title: 'Employers sponsoring now', body: 'Every company whose open postings offer visa sponsorship, with the sentence that says so. Filter by country.' },
            { href: '/accuracy', title: 'How often we get it right', body: 'We checked our visa labels against real postings read one by one. See the results, including the mistakes.' },
          ].map((l) => (
            <Link key={l.href} href={l.href} className="group border-t-2 border-foreground pt-5">
              <h2 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight">
                {l.title} <ArrowRight className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1" />
              </h2>
              <p className="mt-2 max-w-md text-muted-foreground">{l.body}</p>
            </Link>
          ))}
        </section>

        <section className="container grid gap-10 border-t py-20 lg:grid-cols-[1fr_1.6fr]">
          <h2 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Questions people ask first</h2>
          <div className="divide-y border-y">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden className="text-xl leading-none text-muted-foreground transition-transform duration-200 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 max-w-2xl text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="bg-ink text-ink-foreground">
          <div className="container flex flex-col items-start justify-between gap-6 py-16 sm:flex-row sm:items-center">
            <h2 className="max-w-lg font-display text-3xl font-semibold tracking-tight">See which employers can hire you today</h2>
            <Button size="lg" asChild>
              <Link href={start}>Match my resume</Link>
            </Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
