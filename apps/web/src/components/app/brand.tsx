import { cn } from '@/lib/utils';

/** A route: where you are, where you are going. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('h-8 w-8', className)} aria-hidden>
      <rect width="32" height="32" rx="9" className="fill-primary" />
      <path d="M8 22C9 12 17 8 24 10" className="fill-none stroke-primary-foreground" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="0.1 4" />
      <circle cx="8" cy="22" r="3" className="fill-primary-foreground" />
      <circle cx="24" cy="10" r="3.2" className="fill-none stroke-primary-foreground" strokeWidth="2.2" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5 font-display text-base font-semibold tracking-tight', className)}>
      <BrandMark /> Job Copilot
    </span>
  );
}
