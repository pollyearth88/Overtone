import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import './globals.css';
import { AppShell } from '@/components/AppShell';
import { AuthProvider } from '@/components/auth/AuthProvider';
import { ThemeProvider } from '@/components/ThemeProvider';

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-space-grotesk',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
});

const DESCRIPTION =
  'Train your ear the way musicians use it. Short daily practice in scale degrees, intervals, chords, progressions and melodies.';

export const metadata: Metadata = {
  // Vercel sets this to the production domain. Share images need a full address.
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'http://localhost:3000',
  ),
  title: 'Overtone — ear training for musicians',
  description: DESCRIPTION,
  applicationName: 'Overtone',
  appleWebApp: { capable: true, title: 'Overtone' },
  // Titles and descriptions follow each page's own. The picture is
  // opengraph-image.png, beside this file.
  openGraph: { type: 'website', siteName: 'Overtone', locale: 'en_US' },
  twitter: { card: 'summary_large_image' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F3EA' },
    { media: '(prefers-color-scheme: dark)', color: '#14171C' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The font variables go on <html> because the theme reads them on :root.
    <html
      lang="en"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body>
        <ThemeProvider>
          {/*
            AuthProvider wraps the whole app, not just the signed-in parts. It
            is what swaps the DataStore from LocalStore to SyncedStore, and the
            drill reads the store outside React — so it has to be mounted
            before any screen that records an answer, which is all of them.
          */}
          <AuthProvider>
            <a
              href="#main"
              className="bg-surface text-text focus:ring-primary sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:px-3 focus:py-2"
            >
              Skip to content
            </a>
            <AppShell>{children}</AppShell>
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
