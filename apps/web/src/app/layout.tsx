import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, Inter } from 'next/font/google';
import { THEME_SCRIPT } from '@/components/app/theme-script';
import { SITE_URL } from '@/lib/site';
import { Providers } from './providers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display' });

const title = 'Visa Sponsorship Jobs: AI Job Search for Remote & Relocation Jobs';
const description =
  'Find visa sponsorship jobs, remote jobs and relocation jobs worldwide. Free AI job search across 17,000+ real openings in the UK, US, Germany, Netherlands, UAE, Australia and 130+ countries, matched to your resume.';

export const metadata: Metadata = {
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: { default: title, template: '%s · Visa Sponsorship Jobs' },
  description,
  applicationName: 'Visa Sponsorship Jobs',
  keywords: [
    'visa sponsorship jobs',
    'jobs with visa sponsorship',
    'remote jobs',
    'relocation jobs',
    'AI job search',
    'AI job copilot',
    'skilled worker visa jobs UK',
    'H-1B jobs',
    'jobs in Germany for foreigners',
    'Netherlands highly skilled migrant jobs',
    'UAE jobs',
    'resume job match',
  ],
  openGraph: { type: 'website', siteName: 'Visa Sponsorship Jobs', title, description, url: SITE_URL || undefined },
  twitter: { card: 'summary', title, description },
  robots: { index: true, follow: true },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f9fc' },
    { media: '(prefers-color-scheme: dark)', color: '#0d101c' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${inter.variable} ${display.variable} font-sans`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
