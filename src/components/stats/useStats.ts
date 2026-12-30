'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { getDataStore } from '@/lib/data/activeStore';
import type { ModeId } from '@/lib/modes/types';
import { loadStats, type StatsView } from '@/lib/stats/load';
import type { StatsRange } from '@/lib/stats/range';
import { localDay } from '@/lib/streaks/streak';

export type StatsState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      view: StatsView;
      /** A new range or mode is on its way; `view` is still the old one. */
      stale: boolean;
      /** Read from this device because the account couldn't be, or is behind. */
      deviceOnly: boolean;
    };

interface Loaded {
  request: string;
  userId: string | null;
  view: StatsView;
  deviceOnly: boolean;
}

export function useStats(
  mode: ModeId | null,
  range: StatsRange,
): StatsState & { retry: () => void } {
  const { storeReady, userId, sync } = useAuth();
  const waiting = (sync?.pending ?? 0) > 0;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const request = [userId, mode, range, waiting, attempt].join('|');
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    const deviceOnly = userId !== null && (waiting || !navigator.onLine);
    loadStats(getDataStore(), { mode, range, now: new Date() })
      .then((view) => {
        if (!cancelled) setLoaded({ request, userId, view, deviceOnly });
      })
      .catch(() => {
        if (!cancelled) setFailed(request);
      });
    return () => {
      cancelled = true;
    };
  }, [storeReady, userId, mode, range, waiting, request]);

  const loadedDay = loaded?.view.today;
  useEffect(() => {
    // A phone left on this screen overnight wakes up on a different day.
    const onVisible = () => {
      const visible = document.visibilityState === 'visible';
      if (visible && loadedDay !== undefined && loadedDay !== localDay()) retry();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', retry);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', retry);
    };
  }, [loadedDay, retry]);

  if (failed === request) return { status: 'error', retry };
  if (!loaded || loaded.userId !== userId) return { status: 'loading', retry };
  return {
    status: 'ready',
    view: loaded.view,
    stale: loaded.request !== request,
    deviceOnly: loaded.deviceOnly,
    retry,
  };
}
