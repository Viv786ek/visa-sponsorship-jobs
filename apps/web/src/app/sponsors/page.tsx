import type { Metadata } from 'next';
import { SiteFooter, SiteHeader } from '@/components/marketing/chrome';
import { SponsorDirectory } from '@/components/marketing/sponsor-directory';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = {
  title: 'Companies sponsoring visas right now',
  description: 'Employers whose open job postings offer visa sponsorship, by country, with the sentence that says so. Updated every few hours.',
  alternates: SITE_URL ? { canonical: '/sponsors/' } : undefined,
};

export default function SponsorsPage() {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="container pb-24 pt-10">
        <h1 className="max-w-2xl font-display text-4xl font-semibold tracking-tight">Companies sponsoring visas right now</h1>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          Each employer here has an open posting that offers sponsorship in its own words, quoted below. A company can sponsor one role and not another, so confirm before you rely on it.
        </p>
        <SponsorDirectory />
      </main>
      <SiteFooter />
    </div>
  );
}
