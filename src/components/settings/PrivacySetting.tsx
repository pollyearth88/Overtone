'use client';

import { useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { setHiddenFromLeaderboards } from '@/lib/social/client';

/** Settings → Leaderboard privacy. Nothing to hide until there's a username. */
export function PrivacySetting() {
  const { ready, userId, profile, refreshProfile } = useAuth();
  /** What was just chosen, until the profile says the same. */
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!ready || userId === null || profile === null) return null;

  const hidden = chosen ?? profile.hideFromLeaderboards;

  const change = async (next: boolean) => {
    if (saving) return;
    setChosen(next);
    setSaving(true);
    setFailed(false);
    try {
      await setHiddenFromLeaderboards(userId, next);
    } catch {
      setChosen(null);
      setFailed(true);
      setSaving(false);
      return;
    }
    try {
      await refreshProfile();
      setChosen(null);
    } catch {
      // It saved. Only our copy of the profile is old, so `chosen` stands in.
    }
    setSaving(false);
  };

  return (
    <Card>
      <h2 className="font-medium">Leaderboard privacy</h2>
      <label className="mt-2 flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0 text-sm font-medium">Hide me from the Everyone leaderboards</span>
        <span className="flex shrink-0 items-center gap-2">
          {/* The switch says this itself to a screen reader. */}
          <span aria-hidden="true" className="text-sm">
            {hidden ? 'On' : 'Off'}
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={hidden}
            aria-disabled={saving || undefined}
            aria-describedby="privacy-help"
            onChange={(event) => void change(event.target.checked)}
            className={cn(
              'relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border transition-colors duration-150',
              'before:absolute before:top-0.5 before:left-0.5 before:size-4.5 before:rounded-full',
              'before:transition-transform before:duration-150 before:content-[""]',
              hidden
                ? 'bg-primary border-primary before:bg-primary-fg before:translate-x-5'
                : 'bg-track border-muted before:bg-muted',
            )}
          />
        </span>
      </label>
      <p id="privacy-help" className="text-muted mt-1 text-xs">
        Friends still see you on the Friends boards.
      </p>
      {failed ? (
        <p role="alert" className="text-danger mt-2 text-sm">
          That didn’t save. Check your connection and try again.
        </p>
      ) : null}
    </Card>
  );
}
