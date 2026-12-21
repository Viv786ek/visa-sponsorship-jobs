import { Suspense } from 'react';
import { TokenAction } from '../token-pages';

export const metadata = { title: 'Unsubscribe', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <TokenAction
        path="/account/unsubscribe"
        title="Stop match emails"
        description="You’ll still see new matches in the app."
        button="Unsubscribe"
        doneTitle="You’re unsubscribed"
        doneText="No more match emails. You can turn them back on in Settings."
        next={{ href: '/settings', label: 'Open settings' }}
      />
    </Suspense>
  );
}
