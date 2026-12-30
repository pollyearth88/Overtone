import type { Metadata } from 'next';
import Link from 'next/link';

import { Wordmark } from '@/components/Wordmark';

export const metadata: Metadata = { title: 'Page not found — Overtone' };

export default function NotFound() {
  return (
    <main id="main" className="flex flex-col items-start gap-4 pt-6">
      <Wordmark />
      <h1 className="text-2xl font-semibold tracking-tight">There’s nothing here</h1>
      <p className="text-muted text-sm">
        The link might be old or mistyped. Your progress is fine.
      </p>
      <Link
        href="/"
        className="bg-primary text-primary-fg rounded-control flex min-h-11 items-center px-4 font-medium"
      >
        Go to Home
      </Link>
    </main>
  );
}
