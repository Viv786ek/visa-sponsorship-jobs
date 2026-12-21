import { Suspense } from 'react';
import { TokenAction } from '../token-pages';

export const metadata = { title: 'Confirm your email', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <TokenAction
        path="/auth/verify-email"
        title="Confirm your email"
        description="One click and you’re set to receive match emails."
        button="Confirm my email"
        doneTitle="Email confirmed"
        doneText="You’ll get your best new matches by email. Change how often in Settings."
        next={{ href: '/dashboard', label: 'Open the app' }}
      />
    </Suspense>
  );
}
