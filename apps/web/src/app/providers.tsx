'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SessionProvider } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { LOCAL_MODE } from '@/lib/session';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  const app = (
    <QueryClientProvider client={client}>
      {children}
      <ThemedToaster />
    </QueryClientProvider>
  );
  // The static demo has no Auth.js endpoint to talk to.
  return LOCAL_MODE ? app : <SessionProvider>{app}</SessionProvider>;
}

/** Toasts follow the theme toggle, which switches a class on <html>. */
function ThemedToaster() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains('dark'));
    read();
    const o = new MutationObserver(read);
    o.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => o.disconnect();
  }, []);
  return <Toaster richColors theme={dark ? 'dark' : 'light'} position="top-right" />;
}
