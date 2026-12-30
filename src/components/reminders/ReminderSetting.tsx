'use client';

import { useState } from 'react';
import Link from 'next/link';

import { InstallSteps } from './InstallSteps';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DEFAULT_REMIND_HOUR, formatHour } from '@/lib/push/client';
import { useReminders } from '@/lib/push/useReminders';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** Settings → Daily reminder. Off until asked for, and per device. */
export function ReminderSetting() {
  const reminders = useReminders();
  const [picked, setPicked] = useState<number | null>(null);
  const { support, eligible, signedIn, hour, busy, error } = reminders;
  const selected = picked ?? hour ?? DEFAULT_REMIND_HOUR;

  const body = () => {
    if (support === null) return <p className="text-muted mt-3 text-sm">Checking…</p>;
    if (!eligible) {
      return (
        <p className="text-muted mt-3 text-sm">
          Finish your first session and you can turn this on.
        </p>
      );
    }
    if (support === 'unsupported') {
      return <p className="text-muted mt-3 text-sm">Reminders aren’t available in this browser.</p>;
    }
    if (support === 'needs-install') return <InstallSteps />;
    if (!signedIn) {
      return (
        <p className="mt-3 text-sm">
          <Link href="/auth/sign-in?next=/settings" className="underline">
            Sign in
          </Link>{' '}
          to turn on reminders.
        </p>
      );
    }
    if (support === 'denied') {
      return (
        <p className="mt-3 text-sm">
          Notifications from Overtone are blocked. Allow them in your browser’s site settings, then
          reload this page.
        </p>
      );
    }

    return (
      <div className="mt-3 flex flex-col gap-3">
        <div>
          <label htmlFor="remind-hour" className="text-sm font-medium">
            Remind me at
          </label>
          <select
            id="remind-hour"
            value={selected}
            disabled={busy}
            onChange={(event) => {
              const next = Number(event.target.value);
              setPicked(next);
              // Already on: a new time saves straight away.
              if (hour !== null) void reminders.enable(next);
            }}
            className="border-border bg-bg rounded-control mt-1.5 min-h-11 w-full border px-3 text-sm"
          >
            {HOURS.map((option) => (
              <option key={option} value={option}>
                {formatHour(option)}
              </option>
            ))}
          </select>
        </div>
        {hour === null ? (
          <Button disabled={busy} onClick={() => void reminders.enable(selected)}>
            {busy ? 'Turning on…' : 'Turn on reminders'}
          </Button>
        ) : (
          <>
            <p className="text-success text-sm" role="status">
              On for this device, at {formatHour(hour)}.
            </p>
            <Button variant="outline" disabled={busy} onClick={() => void reminders.disable()}>
              {busy ? 'Saving…' : 'Turn off reminders'}
            </Button>
          </>
        )}
      </div>
    );
  };

  return (
    <Card id="reminders">
      <h2 className="font-medium">Daily reminder</h2>
      <p className="text-muted mt-1 text-sm">
        One notification a day, and none on days you’ve already practised.
      </p>
      {body()}
      {error ? (
        <p role="alert" className="text-danger mt-2 text-sm">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
