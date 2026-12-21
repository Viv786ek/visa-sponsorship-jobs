'use client';

import {
  BarChart3,
  Bookmark,
  Briefcase,
  FileSearch,
  KanbanSquare,
  LineChart,
  LogOut,
  Menu,
  MessageSquareQuote,
  Radar,
  Settings,
  Trash2,
  UserRound,
} from 'lucide-react';
import * as D from '@radix-ui/react-dialog';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LOCAL_MODE, useAppSession } from '@/lib/session';
import { useEffect, useState } from 'react';
import { Brand } from '@/components/app/brand';
import { NotificationBell } from '@/components/app/notifications';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const NAV: Array<{ title?: string; items: Array<{ href: string; label: string; icon: typeof BarChart3 }> }> = [
  {
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: BarChart3 },
      { href: '/discover', label: 'Discover', icon: Radar },
      { href: '/jobs', label: 'Jobs for you', icon: Briefcase },
      { href: '/saved', label: 'Saved', icon: Bookmark },
      { href: '/applications', label: 'Applications', icon: KanbanSquare },
      { href: '/insights', label: 'Insights', icon: LineChart },
    ],
  },
  {
    title: 'Tools',
    items: [
      { href: '/analyzer', label: 'Check a job post', icon: FileSearch },
      { href: '/documents', label: 'Documents', icon: MessageSquareQuote },
    ],
  },
  {
    title: 'Account',
    items: [
      { href: '/resumes', label: 'Profile', icon: UserRound },
      { href: '/settings', label: 'Settings', icon: Settings },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const session = useAppSession();
  const [open, setOpen] = useState(false);
  const [confirm, confirmDialog] = useConfirm();

  // A route change (including the browser back button) always closes the mobile menu.
  useEffect(() => setOpen(false), [pathname]);

  const leave = async () => {
    if (
      LOCAL_MODE &&
      !(await confirm({
        title: 'Clear everything in this browser?',
        description: 'Your resume, saved jobs, applications, documents and Gemini key exist only here. This removes them for good.',
        confirm: 'Clear my data',
        destructive: true,
      }))
    )
      return;
    session.signOut();
  };

  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
      {NAV.map((group, gi) => (
        <div key={gi} className={cn('flex flex-col gap-0.5', gi > 0 && 'mt-5')}>
          {group.title && <p className="px-3 pb-1 text-xs font-medium text-ink-muted">{group.title}</p>}
          {group.items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-foreground',
                  active ? 'bg-ink-raised text-ink-foreground' : 'text-ink-muted hover:bg-ink-raised/60 hover:text-ink-foreground',
                )}
              >
                <span className={cn('absolute left-0 h-5 w-[3px] origin-center rounded-r-full bg-stamp transition-transform duration-300 ease-out', active ? 'scale-y-100' : 'scale-y-0')} />
                <Icon className="h-4 w-4 shrink-0" />
                {label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const footer = (
    <div className="mt-4 border-t border-ink-line pt-4">
      <div className="mb-2 min-w-0 px-3">
        <p className="truncate text-sm font-medium text-ink-foreground">{session.user?.name ?? session.user?.email ?? ' '}</p>
        {session.user?.name && <p className="truncate text-xs text-ink-muted">{session.user.email}</p>}
      </div>
      <button type="button" onClick={leave} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-ink-muted transition-colors hover:bg-ink-raised hover:text-ink-foreground">
        {LOCAL_MODE ? <Trash2 className="h-4 w-4" /> : <LogOut className="h-4 w-4" />} {LOCAL_MODE ? 'Clear my data' : 'Sign out'}
      </button>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-background/85 px-4 py-2.5 backdrop-blur lg:hidden">
        <Link href="/dashboard" aria-label="Dashboard">
          <Brand />
        </Link>
        <div className="flex">
          <ThemeToggle />
          <NotificationBell />
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open}>
            <Menu />
          </Button>
        </div>
      </header>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-40 bg-ink/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 lg:hidden" />
          <D.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-ink p-4 duration-300 ease-out data-[state=open]:animate-in data-[state=open]:slide-in-from-left data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left lg:hidden"
          >
            <D.Title className="sr-only">Menu</D.Title>
            <Brand className="mb-6 px-2 text-ink-foreground" />
            {nav}
            {footer}
          </D.Content>
        </D.Portal>
      </D.Root>
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-ink p-4 lg:flex">
        <Link href="/dashboard" className="mb-7 px-2 pt-1">
          <Brand className="text-ink-foreground" />
        </Link>
        {nav}
        {footer}
      </aside>
      {confirmDialog}
    </>
  );
}
