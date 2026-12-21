import Link from 'next/link';
import { Brand } from '@/components/app/brand';
import { WakeNotice } from '@/components/app/wake-notice';

export function AuthShell({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="hidden flex-col justify-between bg-ink p-10 text-ink-foreground lg:flex">
        <Link href="/">
          <Brand />
        </Link>
        <div>
          <p className="max-w-md font-display text-4xl font-semibold leading-tight tracking-tight">Spend your time on employers who can actually hire you.</p>
          <svg viewBox="0 0 480 90" className="mt-10 w-full max-w-md text-stamp" aria-hidden>
            <path d="M14 74C120 6 330 0 462 30" className="fill-none stroke-current" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 9" />
            <circle cx="14" cy="74" r="5" className="fill-ink-foreground" />
            <circle cx="462" cy="30" r="6" className="fill-none stroke-current" strokeWidth="3" />
          </svg>
        </div>
        <p className="text-sm text-ink-muted">Every score comes with its reasons.</p>
      </div>
      <main className="flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm animate-rise">
          <Link href="/" className="mb-10 inline-block lg:hidden">
            <Brand />
          </Link>
          <WakeNotice />
          <h1 className="font-display text-3xl font-semibold tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-muted-foreground">{description}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
