import { Suspense } from 'react';
import { ResetPassword } from '../token-pages';

export const metadata = { title: 'Choose a new password', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <ResetPassword />
    </Suspense>
  );
}
