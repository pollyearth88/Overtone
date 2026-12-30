/**
 * The daily challenge as data: which day it is, what that day asks, and the ten
 * questions it comes to.
 *
 * `dailyQuestions` is the one place a challenge becomes questions. The screen
 * and the scoring route both call it, which is what makes "graded on the
 * server" mean the questions the user actually heard. Nothing user-specific may
 * reach it: not their instruments, not what they have unlocked.
 */

import type { InstrumentId } from '../audio/instruments';
import { getMode } from '../modes/registry';
import { MODE_IDS, type ModeId, type Question } from '../modes/types';

export const DAILY_QUESTION_COUNT = 10;

/**
 * Written out rather than `INSTRUMENT_IDS`, so adding an instrument to the app
 * is a deliberate change to the daily set too.
 */
export const DAILY_INSTRUMENTS: readonly InstrumentId[] = [
  'piano',
  'guitar-acoustic',
  'guitar-electric',
  'cello',
  'flute',
];

export interface DailyChallenge {
  /** UTC date, `YYYY-MM-DD`. */
  date: string;
  mode: ModeId;
  level: number;
  seed: string;
  questionCount: number;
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
    questionCount: DAILY_QUESTION_COUNT,
  };
}

export function dailyQuestions(challenge: DailyChallenge): Question[] {
  return getMode(challenge.mode).generator.generate({
    seed: challenge.seed,
    level: challenge.level,
    count: challenge.questionCount,
    kind: 'daily',
    settings: { instruments: DAILY_INSTRUMENTS },
  }).questions;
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
