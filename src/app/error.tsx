'use client';

import { useEffect } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/Button';

/** When a screen breaks. The navigation around it keeps working. */
export default function ErrorScreen({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="flex flex-col items-start gap-4 pt-6">
      <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
      <p role="alert" className="text-muted text-sm">
        This screen stopped working. Your answers so far are saved.
      </p>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link
          href="/"
          className="border-border hover:bg-track/60 rounded-control flex min-h-11 items-center border px-4 text-[15px] font-medium"
        >
          Go to Home
        </Link>
      </div>
    </main>
  );
}
