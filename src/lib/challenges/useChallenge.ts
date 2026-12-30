'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import type { Attempt } from '../ranked/attempt';
import { loadChallengeAttempt } from './attempt';
import { fetchChallenge, rememberChallenge, type Challenge } from './client';

type Loaded =
  | { status: 'error' }
  /** No such challenge, or not one this person may see. */
  | { status: 'missing' }
  | {
      status: 'ready';
      challenge: Challenge;
      /** What this device has of an attempt the server doesn't have yet. */
      attempt: Attempt | null;
    };

export type ChallengeStatus = { status: 'loading' } | Loaded;

async function load(id: string, userId: string | null): Promise<Loaded> {
  try {
    const challenge = await fetchChallenge(id);
    if (!challenge) return { status: 'missing' };
    const { seed, played, isCreator, expired } = challenge;
    if (userId === null || seed === null || played) {
      return { status: 'ready', challenge, attempt: null };
    }
    if (!isCreator && !expired) void rememberChallenge(id).catch(() => undefined);
    return { status: 'ready', challenge, attempt: loadChallengeAttempt(id, seed, userId) };
  } catch {
    return { status: 'error' };
  }
}

/** One challenge as this person sees it. Waits for auth, which decides most of it. */
export function useChallenge(id: string): ChallengeStatus & { retry(): void; refresh(): void } {
  const { status: auth, ready, userId, needsUsername, refreshProfile } = useAuth();
  const viewer = userId ?? 'visitor';
  const [loaded, setLoaded] = useState<(Loaded & { viewer: string }) | null>(null);
  const [version, setVersion] = useState(0);

  /** Reloads without taking down what's on screen. */
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const retry = useCallback(() => {
    setLoaded(null);
    refresh();
    // Signed in but offline, this will have failed as well.
    void refreshProfile().catch(() => undefined);
  }, [refresh, refreshProfile]);

  const settled = auth === 'signedOut' || (auth === 'signedIn' && !needsUsername);
  useEffect(() => {
    if (!settled) return;
    let cancelled = false;
    void load(id, userId).then((next) => {
      if (!cancelled) setLoaded({ ...next, viewer });
    });
    return () => {
      cancelled = true;
    };
  }, [id, settled, userId, viewer, version]);

  const current = loaded?.viewer === viewer ? loaded : null;
  // An error shows even without a profile, or being offline would load forever.
  const show = current !== null && (auth !== 'signedIn' || ready || current.status === 'error');
  return { ...(show ? current : { status: 'loading' as const }), retry, refresh };
}
