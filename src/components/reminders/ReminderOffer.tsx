'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useReminders } from '@/lib/push/useReminders';

const KEY = 'overtone:reminder-offer';

function wasDismissed(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return true;
  }
}

/** One offer on Home, after a first finished session. Saying no is remembered. */
export function ReminderOffer() {
  const { support, eligible, signedIn, hour } = useReminders();
  const [dismissed, setDismissed] = useState(false);

  // `support` is only set on the client, so localStorage is safe to read by then.
  const possible = support === 'ready' || support === 'needs-install';
  if (!possible || !eligible || !signedIn || hour !== null || dismissed || wasDismissed()) {
    return null;
  }

  const dismiss = () => {
    try {
      localStorage.setItem(KEY, 'no');
    } catch {
      // It stays hidden until the next visit, at least.
    }
    setDismissed(true);
  };

  return (
    <Card>
      <h2 className="font-medium">Want a daily reminder?</h2>
      <p className="text-muted mt-1 text-sm">
        One notification at a time you choose. None on days you’ve already practised.
      </p>
      <div className="mt-3 flex gap-2">
        <Link
          href="/settings#reminders"
          onClick={dismiss}
          className="bg-primary text-primary-fg rounded-control inline-flex min-h-11 flex-1 items-center justify-center px-4 text-[15px] font-medium"
        >
          Choose a time
        </Link>
        <Button variant="outline" className="flex-1" onClick={dismiss}>
          No thanks
        </Button>
      </div>
    </Card>
  );
}
