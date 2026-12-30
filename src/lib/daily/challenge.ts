/**
 * The daily challenge as data: which day it is, what that day asks, and the ten
 * questions it comes to.
 */

import { MODE_IDS, type ModeId, type Question } from '../modes/types';
import { FIXED_SET_LENGTH, fixedQuestions, type FixedSet } from '../ranked/fixedSet';

export interface DailyChallenge extends FixedSet {
  /** UTC date, `YYYY-MM-DD`. */
  date: string;
}

/** Levels each mode rotates through. Mirrors `daily_challenge_spec()` in SQL. */
const LEVELS: Record<ModeId, readonly number[]> = {
  scaleDegrees: [3, 4, 2],
  intervals: [2, 3],
  chords: [2, 3],
  progressions: [1, 2, 3],
  dictation: [1, 2],
};

const DAY_MS = 86_400_000;

export function utcDate(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function dailySpec(date: string): { mode: ModeId; level: number } {
  const day = Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY_MS);
  const mode = MODE_IDS[day % MODE_IDS.length] ?? 'scaleDegrees';
  const levels = LEVELS[mode];
  const cycle = Math.floor(day / MODE_IDS.length);
  return { mode, level: levels[cycle % levels.length] ?? 1 };
}

/**
 * The challenge for an app with no Supabase project. Still the same for
 * everyone on a given day, but its scores can't be posted anywhere.
 */
export function localDailyChallenge(date: string): DailyChallenge {
  return {
    date,
    ...dailySpec(date),
    seed: `daily-${date}`,
    questionCount: FIXED_SET_LENGTH,
  };
}

export function dailyQuestions(challenge: DailyChallenge): Question[] {
  return fixedQuestions(challenge, 'daily');
}

/** Milliseconds until the next UTC midnight. */
export function msUntilReset(now: Date): number {
  return DAY_MS - (now.getTime() % DAY_MS);
}

/** `7h 24m`, or `24m` in the last hour. Rounds up, so it never reads `0m`. */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
