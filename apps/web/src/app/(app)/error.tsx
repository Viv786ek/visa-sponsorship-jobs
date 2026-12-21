'use client';

import { ErrorState } from '@/components/app/shared';
import { useEffect } from 'react';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return <ErrorState error={{ message: 'Something broke on this page. Your data is safe; try again, or open another page.' }} onRetry={reset} />;
}
