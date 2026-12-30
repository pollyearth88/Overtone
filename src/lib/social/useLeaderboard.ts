'use client';

import { useCallback, useEffect, useState } from 'react';

import { loadBoard, type BoardQuery, type LoadedBoard } from './leaderboard';

export type LeaderboardState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: LoadedBoard };

/** The board for a query. Never shows one query's answer under another's name. */
export function useLeaderboard({ board, filter, page }: BoardQuery) {
  const key = `${board}/${filter}/${page}`;
  const [attempt, setAttempt] = useState(0);
  // Tagged with the query it answers, so changing the query reads as loading.
  const [settled, setSettled] = useState<{ key: string; data: LoadedBoard | null } | null>(null);

  useEffect(() => {
    let current = true;
    loadBoard({ board, filter, page }).then(
      (data) => {
        if (current) setSettled({ key, data });
      },
      () => {
        // A failed refresh keeps the board that's already there.
        if (current)
          setSettled((before) =>
            before?.key === key && before.data ? before : { key, data: null },
          );
      },
    );
    return () => {
      current = false;
    };
  }, [key, board, filter, page, attempt]);

  /** Fetches again behind the board on screen. */
  const refresh = useCallback(() => setAttempt((count) => count + 1), []);
  /** Fetches again from the loading state. */
  const retry = useCallback(() => {
    setSettled(null);
    setAttempt((count) => count + 1);
  }, []);

  const answer = settled?.key === key ? settled : null;
  const state: LeaderboardState = !answer
    ? { status: 'loading' }
    : answer.data
      ? { status: 'ready', data: answer.data }
      : { status: 'error' };
  return { state, refresh, retry };
}
