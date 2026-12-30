'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { getDataStore } from '@/lib/data/activeStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import {
  currentPushSupport,
  disableReminders,
  enableReminders,
  getReminderHour,
  hasFinishedSession,
  type PushSupport,
} from './client';

export interface Reminders {
  /** `null` while it is still being worked out. */
  support: PushSupport | null;
  /** They have finished a session, so reminders may be offered. */
  eligible: boolean;
  signedIn: boolean;
  /** The hour they are set for, or `null` when off. */
  hour: number | null;
  busy: boolean;
  error: string | null;
  enable(hour: number): Promise<void>;
  disable(): Promise<void>;
}

export function useReminders(): Reminders {
  const { status, storeReady, userId } = useAuth();
  const [loaded, setLoaded] = useState<{
    support: PushSupport;
    eligible: boolean;
    hour: number | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    const load = async () => {
      const support = currentPushSupport();
      const supabase = getSupabaseBrowserClient();
      const [eligible, hour] = await Promise.all([
        hasFinishedSession(getDataStore()).catch(() => false),
        userId !== null && supabase && support === 'ready'
          ? getReminderHour(supabase).catch(() => null)
          : null,
      ]);
      if (!cancelled) setLoaded({ support, eligible, hour });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [storeReady, userId]);

  const run = useCallback(async (work: () => Promise<number | null>, failure: string) => {
    setBusy(true);
    setError(null);
    try {
      const hour = await work();
      setLoaded((state) => state && { ...state, hour, support: currentPushSupport() });
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }, []);

  const enable = useCallback(
    (hour: number) =>
      run(async () => {
        const supabase = getSupabaseBrowserClient();
        if (!supabase) return null;
        return (await enableReminders(supabase, hour)) ? hour : null;
      }, 'Reminders couldn’t be turned on. Try again in a moment.'),
    [run],
  );

  const disable = useCallback(
    () =>
      run(async () => {
        const supabase = getSupabaseBrowserClient();
        if (supabase) await disableReminders(supabase);
        return null;
      }, 'Reminders couldn’t be turned off. Try again in a moment.'),
    [run],
  );

  return {
    support: loaded?.support ?? null,
    eligible: loaded?.eligible ?? false,
    signedIn: status === 'signedIn',
    hour: loaded?.hour ?? null,
    busy,
    error,
    enable,
    disable,
  };
}
