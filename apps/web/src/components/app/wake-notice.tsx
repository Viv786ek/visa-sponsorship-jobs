'use client';

import { useQuery } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { API_URL } from '@/lib/api';
import { LOCAL_MODE } from '@/lib/session';

/** Free hosting puts an idle API to sleep. This wakes it as soon as a page opens, and says so if it takes a while. */
export function WakeNotice() {
  const { isSuccess } = useQuery({
    queryKey: ['api-awake'],
    queryFn: async () => {
      const res = await fetch(`${API_URL}/health`);
      if (!res.ok) throw new Error(String(res.status));
      return true;
    },
    enabled: !LOCAL_MODE,
    staleTime: Infinity,
    retry: 30,
    retryDelay: 4000,
  });
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(t);
  }, []);
  if (LOCAL_MODE || isSuccess || !slow) return null;
  return (
    <p role="status" className="mb-6 flex animate-rise items-center gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-3 text-sm text-accent-foreground">
      <LoaderCircle className="h-4 w-4 shrink-0 animate-spin" />
      The server is waking up. This can take a minute or two.
    </p>
  );
}
