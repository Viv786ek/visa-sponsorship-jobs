import type { Metadata } from 'next';
import results from '@copilot/shared/eval/results.json';
import { SiteFooter, SiteHeader } from '@/components/marketing/chrome';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'How accurate are the visa labels?',
  description: 'Visa detection measured on real job postings, with precision, recall and known weaknesses.',
  alternates: SITE_URL ? { canonical: '/accuracy/' } : undefined,
};

const REPO = 'https://github.com/Viv786ek/visa-sponsorship-jobs/tree/main';
const t = results.test;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const ROWS = [
  { name: 'Offers sponsorship', ...t.labels.sponsors },
  { name: 'Refuses, or needs existing work rights', ...t.labels.refuses },
  { name: 'Says nothing about it', ...t.labels.silent },
];

export default function AccuracyPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="container max-w-3xl pb-24 pt-10">
        <h1 className="font-display text-4xl font-semibold tracking-tight">How accurate are the visa labels?</h1>
        <p className="mt-4 text-lg text-muted-foreground">
          On {t.postings} real postings kept aside for testing, the label was right <b className="font-semibold text-foreground">{pct(t.correct / t.postings)}</b> of the time.{' '}
          {t.refusalsShownAsSponsoring === 0 ? 'None of the refusals was shown as an offer to sponsor.' : `${t.refusalsShownAsSponsoring} refusals were shown as offers to sponsor.`}
        </p>

        <div className="mt-10 overflow-x-auto">
          <table className="tnum w-full min-w-[30rem] text-left text-sm">
            <thead className="border-b-2 border-foreground">
              <tr>
                <th className="py-3 pr-4 font-medium">What the posting says</th>
                <th className="py-3 pr-4 font-medium">Postings</th>
                <th className="py-3 pr-4 font-medium">Label is right</th>
                <th className="py-3 font-medium">Cases found</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ROWS.map((r) => (
                <tr key={r.name}>
                  <td className="py-3 pr-4">{r.name}</td>
                  <td className="py-3 pr-4">{r.labelled}</td>
                  <td className="py-3 pr-4">{pct(r.precision)}</td>
                  <td className="py-3">{pct(r.recall)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">“Label is right” is precision: when we show this label, how often it is true. “Cases found” is recall: of the postings that say this, how many we catch.</p>

        <div className="mt-10 space-y-4 leading-relaxed [&_h2]:pt-6 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">
          <h2>How we tested</h2>
          <p>
            We drew 440 postings at random from the live index, one per company: 240 that touch on visas, sponsorship or work rights in any way, and 200 that name visas or immigration directly. Each was labelled by reading the lines on the subject. Half were used to improve the rules. The other half is reported here, and we did not look at its mistakes.
          </p>
          <h2>What to keep in mind</h2>
          <ul>
            <li>The set is small, and only {t.labels.sponsors.labelled} of the test postings offer sponsorship. Expect real accuracy to differ by several points.</li>
            <li>The labels came from one AI-assisted pass by the same author as the rules, not from independent reviewers. 25 unclear postings were left out.</li>
            <li>When we miss, it is usually by saying “not mentioned”. Read the posting before you rule a job in or out.</li>
            <li>Postings that never mention the subject are not in the test, and neither are languages other than English in any number.</li>
            <li>A posting is not a promise. Confirm sponsorship with the employer.</li>
          </ul>
          <h2>Check it yourself</h2>
          <p>
            The{' '}
            <a className="text-primary underline underline-offset-4" href={`${REPO}/packages/shared/eval`}>
              labelled postings and the scoring script
            </a>{' '}
            are public. The test runs on every change and fails if accuracy drops.
          </p>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
