import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Offline — Overtone', robots: { index: false } };

/** What the service worker shows for a page it has no copy of. */
export default function OfflinePage() {
  return (
    <main id="main" className="flex flex-col items-start gap-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">You’re offline</h1>
      <p className="text-muted text-sm">
        This page needs a connection. Practice still works, and it syncs when you’re back.
      </p>
      <Link
        href="/practice"
        className="bg-primary text-primary-fg rounded-control flex min-h-11 items-center px-4 font-medium"
      >
        Go to Practice
      </Link>
    </main>
  );
}
