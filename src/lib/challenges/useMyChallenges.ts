'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { fetchMyChallenges, type ChallengeListItem } from './client';

type Loaded = { status: 'error' } | { status: 'ready'; items: ChallengeListItem[] };

export type MyChallenges = { status: 'loading' } | Loaded;

/** Stays `loading` while there is nobody signed in to have any. */
export function useMyChallenges(): MyChallenges & { reload(): void } {
  const { ready, userId } = useAuth();
  // Tagged with whose they are, so the next person to sign in never sees them.
  const [loaded, setLoaded] = useState<(Loaded & { userId: string }) | null>(null);
  const [version, setVersion] = useState(0);

  const reload = useCallback(() => {
    setLoaded(null);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!ready || userId === null) return;
    let cancelled = false;
    void fetchMyChallenges()
      .then((items): Loaded => ({ status: 'ready', items }))
      .catch((): Loaded => ({ status: 'error' }))
      .then((next) => {
        if (!cancelled) setLoaded({ ...next, userId });
      });
    return () => {
      cancelled = true;
    };
  }, [ready, userId, version]);

  const current = ready && loaded?.userId === userId ? loaded : null;
  return { ...(current ?? { status: 'loading' }), reload };
}
