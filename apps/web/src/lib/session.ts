'use client';

import { signOut, useSession } from 'next-auth/react';
import { useSyncExternalStore } from 'react';
import { clearFilters } from './saved-filters';

/**
 * Two editions, chosen at build time:
 *  - server edition: Auth.js session + NestJS API
 *  - local edition (GitHub Pages): no server; the API runs in the browser over the harvested
 *    job index, and the user's resume/applications stay in this browser's storage.
 */
export const LOCAL_MODE = process.env.NEXT_PUBLIC_LOCAL_MODE === 'true';
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export interface AppSession {
  token: string | undefined;
  ready: boolean;
  user: { name?: string | null; email?: string | null; plan: string } | null;
  signOut: () => void;
}

function useRealSession(): AppSession {
  const { data, status } = useSession();
  return {
    token: data?.accessToken,
    ready: status === 'authenticated',
    user: data?.user ? { name: data.user.name, email: data.user.email, plan: data.user.plan ?? 'FREE' } : null,
    signOut: () => {
      clearFilters();
      void signOut({ callbackUrl: '/' });
    },
  };
}

/** "name\nemail" of the active resume. A string, so React can tell when it has not changed. */
function readLocalUser(): string {
  try {
    const s = JSON.parse(window.localStorage.getItem('job-copilot-local-v3') ?? 'null');
    const r = s?.resumes?.find((x: { id: string }) => x.id === s.activeResumeId) ?? s?.resumes?.[0];
    return `${r?.parsed?.fullName ?? ''}\n${r?.parsed?.email ?? ''}`;
  } catch {
    return '\n';
  }
}
const onOtherTab = (changed: () => void) => {
  window.addEventListener('storage', changed);
  return () => window.removeEventListener('storage', changed);
};

function useLocalSession(): AppSession {
  // The prerendered page cannot know the name, so the first paint must match it and fill the name in afterwards.
  const [name, email] = useSyncExternalStore(onOtherTab, readLocalUser, () => '\n').split('\n');
  return {
    token: 'local',
    ready: true,
    user: { name: name || 'Your workspace', email: email || 'Stored only in this browser', plan: 'LOCAL' },
    signOut: async () => {
      const { resetLocalData } = await import('./local/backend');
      const { setAiKey } = await import('./local/ai');
      resetLocalData();
      setAiKey(null);
      clearFilters();
      window.location.href = `${BASE_PATH}/`;
    },
  };
}

// Chosen once at build time, so hook order never changes between renders.
export const useAppSession = LOCAL_MODE ? useLocalSession : useRealSession;
