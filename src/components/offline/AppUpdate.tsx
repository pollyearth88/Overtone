'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { Button } from '@/components/ui/Button';
import { activateAndReload, watchServiceWorker } from '@/lib/offline/register';

/** Screens where a reload would interrupt something. The offer waits until they're left. */
const BUSY = /^\/(drill|daily|placement|challenge|listen|chord-flashcards|welcome|auth)(\/|$)/;

/** Installs the service worker, and offers a refresh when a new version is ready. */
export function AppUpdate() {
  const pathname = usePathname();
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [later, setLater] = useState(false);

  useEffect(() => {
    // `next dev` rebuilds files under the same names, which a cache would hide.
    if (process.env.NODE_ENV !== 'production') return;
    // Installing it fetches every screen, which can wait until this one is done.
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      stop = watchServiceWorker((worker) => {
        setWaiting(worker);
        setLater(false);
      });
    }, 3000);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, []);

  if (!waiting || later || BUSY.test(pathname)) return null;

  return (
    <div
      role="status"
      className="bg-surface border-border rounded-card fixed inset-x-4 bottom-24 z-30 mx-auto flex max-w-[448px] items-center gap-2 border p-3 pl-4 shadow-lg lg:right-6 lg:bottom-6 lg:left-auto"
    >
      <p className="flex-1 text-sm">A new version is ready.</p>
      <Button variant="ghost" onClick={() => setLater(true)}>
        Later
      </Button>
      <Button onClick={() => activateAndReload(waiting)}>Refresh</Button>
    </div>
  );
}
