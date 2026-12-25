import { EditionBanner } from '@/components/app/edition-banner';
import { NotificationBell } from '@/components/app/notifications';
import { SampleBanner } from '@/components/app/sample-banner';
import { Sidebar } from '@/components/app/sidebar';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { VerifyEmailBanner } from '@/components/app/verify-email-banner';
import { WakeNotice } from '@/components/app/wake-notice';

// Each screen's layout.tsx names its browser tab.
export const metadata = { title: { template: '%s · Job Copilot', default: 'Job Copilot' } };

// Access control lives in middleware.ts (Auth.js `authorized` callback), so this layout
// stays static-renderable for the GitHub Pages build. The API checks every request on its own.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <Sidebar />
      <main id="main" className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-5">
        <div className="mx-auto max-w-6xl">
          <div className="mb-5 flex items-center gap-2 lg:mb-6">
            <div className="min-w-0 flex-1">
              <EditionBanner />
            </div>
            <div className="hidden lg:flex">
              <ThemeToggle />
              <NotificationBell />
            </div>
          </div>
          <WakeNotice />
          <VerifyEmailBanner />
          <SampleBanner />
          {children}
        </div>
      </main>
    </div>
  );
}
