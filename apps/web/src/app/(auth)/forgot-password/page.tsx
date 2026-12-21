import { Suspense } from 'react';
import { ForgotPassword } from '../token-pages';

export const metadata = { title: 'Reset your password', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <ForgotPassword />
    </Suspense>
  );
}
