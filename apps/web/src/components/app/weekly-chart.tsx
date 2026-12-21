'use client';

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const week = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export default function WeeklyChart({ data }: { data: Array<{ week: string; applied: number; responses: number }> }) {
  const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <div className="h-64 text-xs">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} maxBarSize={28}>
          <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="week" tickFormatter={week} tickLine={false} axisLine={false} tick={{ fill: 'hsl(var(--muted-foreground))' }} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={28} tick={{ fill: 'hsl(var(--muted-foreground))' }} />
          <Tooltip
            labelFormatter={(w) => `Week of ${week(String(w))}`}
            cursor={{ fill: 'hsl(var(--secondary))', opacity: 0.6 }}
            contentStyle={{ background: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8, color: 'hsl(var(--foreground))' }}
            itemStyle={{ color: 'hsl(var(--foreground))' }}
          />
          <Legend formatter={(v) => <span style={{ color: 'hsl(var(--foreground))' }}>{v}</span>} />
          <Bar dataKey="applied" name="Applied" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} isAnimationActive={!still} />
          <Bar dataKey="responses" name="Replies" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} isAnimationActive={!still} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
