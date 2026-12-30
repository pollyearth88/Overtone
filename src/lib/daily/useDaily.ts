'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { isFinished, loadAttempt, type DailyAttempt } from './attempt';
import { msUntilReset, type DailyChallenge } from './challenge';
import { fetchDailyChallenge, fetchStanding, type DailyStanding } from './client';

export type DailyState =
  | { status: 'loading' }
  | { status: 'error' }
  | {
      status: 'ready';
      challenge: DailyChallenge;
      attempt: DailyAttempt | null;
      standing: DailyStanding | null;
      /** Finished here, or posted from anywhere. */
      done: boolean;
    };

/** Today's challenge and where this person is with it. Reloads itself at UTC midnight. */
export function useDaily(): DailyState & { reload(): void } {
  const { status: auth, userId } = useAuth();
  const [state, setState] = useState<DailyState>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (auth === 'loading') return;
    let cancelled = false;

    const load = async (): Promise<DailyState> => {
      try {
        const challenge = await fetchDailyChallenge();
        // A missing rank shouldn't hide the challenge.
        const standing =
          userId === null ? null : await fetchStanding(challenge.date).catch(() => null);
        const attempt = loadAttempt(challenge, userId);
        const done = standing !== null || (attempt !== null && isFinished(attempt, challenge));
        return { status: 'ready', challenge, attempt, standing, done };
      } catch {
        return { status: 'error' };
      }
    };

    void load().then((next) => {
      if (!cancelled) setState(next);
    });

    // A second late, so the database's clock has turned over too.
    const timer = setTimeout(reload, msUntilReset(new Date()) + 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [auth, userId, version, reload]);

  // Coming back online is a good moment to look again.
  useEffect(() => {
    if (state.status !== 'error') return;
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, [state.status, reload]);

  return { ...state, reload };
}
