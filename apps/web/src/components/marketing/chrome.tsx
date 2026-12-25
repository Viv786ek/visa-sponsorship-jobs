import Link from 'next/link';
import { Brand } from '@/components/app/brand';
import { Button } from '@/components/ui/button';

// Read directly (not from the client-only session module) because these are server components.
export const LOCAL = process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';

export function SiteHeader({ onInk = false }: { onInk?: boolean }) {
  return (
    <header className="container flex items-center justify-between py-5">
      <Link href="/" aria-label="Job Copilot home">
        <Brand />
      </Link>
      <div className="flex items-center gap-1.5">
        {!LOCAL && (
          <Button variant="ghost" asChild className={onInk ? 'text-ink-foreground hover:bg-ink-raised hover:text-ink-foreground' : ''}>
            <Link href="/login">Sign in</Link>
          </Button>
        )}
        <Button asChild className={onInk ? 'bg-ink-foreground text-ink hover:bg-ink-foreground/90' : ''}>
          <Link href={LOCAL ? '/dashboard' : '/register'}>{LOCAL ? 'Open the app' : 'Create account'}</Link>
        </Button>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="container flex flex-col gap-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>© {new Date().getFullYear()} Job Copilot</p>
        <nav aria-label="Footer" className="flex flex-wrap gap-5">
          <Link className="hover:text-foreground" href="/sponsors">
            Sponsoring employers
          </Link>
          <Link className="hover:text-foreground" href="/accuracy">
            Accuracy
          </Link>
          <Link className="hover:text-foreground" href="/privacy">
            Privacy
          </Link>
          <Link className="hover:text-foreground" href="/terms">
            Terms
          </Link>
          <a className="hover:text-foreground" href="https://github.com/Viv786ek/visa-sponsorship-jobs" target="_blank" rel="noopener noreferrer">
            Source code
          </a>
        </nav>
      </div>
    </footer>
  );
}

export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="container max-w-3xl pb-24 pt-10">
        <h1 className="font-display text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
        <div className="mt-10 space-y-4 leading-relaxed [&_h2]:pt-6 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-2">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
