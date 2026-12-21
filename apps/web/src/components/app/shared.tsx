'use client';

import { AlertTriangle, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress, Skeleton } from '@/components/ui/progress';
import { cn, scoreTone } from '@/lib/utils';

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Animates from the previous value to the next. Shows the final value at once under reduced motion. */
export function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700);
      const v = Math.round(origin + (value - origin) * (1 - Math.pow(1 - p, 3)));
      from.current = v;
      setShown(v);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <span className="tnum">
      {shown.toLocaleString()}
      {suffix}
    </span>
  );
}

export function ScoreRing({ score: raw, size = 64, label }: { score: number | null | undefined; size?: number; label?: string }) {
  const score = Math.max(0, Math.min(100, raw ?? 0));
  const stroke = size >= 80 ? 8 : 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  // Drawn from empty on mount, so the ring sweeps to its value.
  const [drawn, setDrawn] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setDrawn(score), 30);
    return () => clearTimeout(t);
  }, [score]);
  const tone = raw == null ? 'text-muted-foreground' : scoreTone(score);
  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${label ?? 'Match score'}: ${raw == null ? 'not available' : `${score} out of 100`}`}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="fill-none stroke-secondary" />
          {raw != null && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={c * (1 - drawn / 100)}
              className={cn('fill-none stroke-current transition-[stroke-dashoffset] duration-1000 ease-out', tone)}
            />
          )}
        </svg>
        <span aria-hidden className={cn('tnum absolute inset-0 flex items-center justify-center font-display font-semibold', tone)} style={{ fontSize: size / 3.3 }}>
          {raw == null ? '—' : score}
        </span>
      </div>
      {label && <span className="mt-2 text-xs text-muted-foreground">{label}</span>}
    </div>
  );
}

export function StatCard({ label, value, hint, icon }: { label: string; value: React.ReactNode; hint?: string; icon?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center justify-between text-sm text-muted-foreground">
          <span>{label}</span>
          {icon}
        </div>
        <div className="mt-2 font-display text-3xl font-semibold tracking-tight">{typeof value === 'number' ? <CountUp value={value} /> : value}</div>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const BREAKDOWN_LABELS: Record<string, string> = {
  requiredSkills: 'Must-have skills',
  preferredSkills: 'Nice-to-have skills',
  experience: 'Experience',
  title: 'Role alignment',
  semantic: 'Overall similarity',
  location: 'Location and visa',
};

export function MatchBreakdown({ breakdown }: { breakdown: Record<string, number> }) {
  return (
    <div className="space-y-3">
      {Object.entries(BREAKDOWN_LABELS)
        // -1 marks a component that did not apply to this job.
        .filter(([key]) => (breakdown[key] ?? -1) >= 0)
        .map(([key, label]) => (
          <div key={key}>
            <div className="mb-1 flex justify-between text-sm">
              <span>{label}</span>
              <span className="tnum text-muted-foreground">{breakdown[key]}%</span>
            </div>
            <Progress value={breakdown[key]} label={label} indicatorClassName={breakdown[key] >= 75 ? 'bg-success' : breakdown[key] >= 50 ? 'bg-primary' : 'bg-warning'} />
          </div>
        ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action }: { icon?: LucideIcon; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-center justify-center rounded-xl border border-dashed bg-card/50 px-6 py-14 text-center">
      {Icon && (
        <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="This didn’t load"
      description={(error as Error)?.message || 'Check your connection and try again.'}
      action={
        onRetry && (
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        )
      }
    />
  );
}

export function JobListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading jobs">
      {Array.from({ length: rows }).map((_, i) => (
        <Card key={i} className="flex gap-4 p-4">
          <Skeleton className="h-14 w-14 shrink-0 rounded-full" />
          <div className="flex-1 space-y-2.5 py-1">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        </Card>
      ))}
    </div>
  );
}
