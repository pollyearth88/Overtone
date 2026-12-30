'use client';

import { useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { getDataStore } from '@/lib/data/activeStore';
import { computeStreak, localDay, type Streak } from './streak';

/** The user's streak as of today, or `null` while loading or if it can't be read. */
export function useStreak(): Streak | null {
  const { storeReady, userId } = useAuth();
  const [streak, setStreak] = useState<Streak | null>(null);

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    const load = () =>
      void getDataStore()
        .listActiveDays()
        .then((days) => {
          if (!cancelled) setStreak(computeStreak(days, localDay()));
        })
        .catch(() => {
          if (!cancelled) setStreak(null);
        });

    load();
    // A phone left on Home overnight wakes up on a different day.
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [storeReady, userId]);

  return streak;
}
