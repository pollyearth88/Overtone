/** The browser's half of the daily challenge: fetching it, posting it, reading the rank. */

import { getSupabaseBrowserClient } from '../supabase/client';
import { isSupabaseConfigured } from '../supabase/env';
import { localDailyChallenge, utcDate, type DailyChallenge } from './challenge';
import { toDailyChallenge } from './rows';
import type { AttemptAnswer } from '../ranked/score';

export interface DailyStanding {
  score: number;
  accuracy: number;
  medianMs: number;
  rank: number;
  players: number;
}

/** Today's challenge, created by the database if nothing has created it yet. */
export async function fetchDailyChallenge(): Promise<DailyChallenge> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return localDailyChallenge(utcDate(new Date()));
  const { data, error } = await supabase.rpc('ensure_daily_challenge');
  if (error) throw new Error(error.message);
  const challenge = data ? toDailyChallenge(data) : null;
  if (!challenge) throw new Error('No daily challenge today');
  return challenge;
}

/** Whether scores can be posted at all. False with no Supabase project. */
export function canPostScores(): boolean {
  return isSupabaseConfigured();
}

/** The signed-in user's result and rank, or `null` if they haven't posted one. */
export async function fetchStanding(date: string): Promise<DailyStanding | null> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('daily_standing', { day: date });
  if (error) throw new Error(error.message);
  const row = data?.[0];
  return row
    ? {
        score: row.score,
        accuracy: Number(row.accuracy),
        medianMs: row.median_ms,
        rank: row.rank,
        players: row.players,
      }
    : null;
}

export type PostOutcome =
  | { kind: 'posted' }
  /** Already on the server, from this device or another. */
  | { kind: 'already-played' }
  | { kind: 'closed' }
  | { kind: 'signed-out' }
  /** Refused outright. Trying again won't help. */
  | { kind: 'rejected' }
  /** Network or server trouble. Worth another try. */
  | { kind: 'failed' };

export async function postDaily(
  date: string,
  answers: readonly AttemptAnswer[],
): Promise<PostOutcome> {
  let response: Response;
  try {
    response = await fetch('/api/daily/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, answers }),
    });
  } catch {
    return { kind: 'failed' };
  }
  switch (response.status) {
    case 200:
      return { kind: 'posted' };
    case 400:
      return { kind: 'rejected' };
    case 401:
      return { kind: 'signed-out' };
    case 409:
      return { kind: 'already-played' };
    case 410:
      return { kind: 'closed' };
    default:
      return { kind: 'failed' };
  }
}
