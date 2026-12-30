/**
 * This device's attempt at the daily challenge. See `lib/ranked/attempt.ts`.
 *
 * One at a time: yesterday's is overwritten by today's. A finished one waits
 * here until it can be posted, which is how someone who played signed out keeps
 * their score when they sign in.
 */

import { readAttempt, writeAttempt, type Attempt } from '../ranked/attempt';
import type { DailyChallenge } from './challenge';

export { isFinished, toAnswers } from '../ranked/attempt';

const KEY = 'overtone:daily';

export interface DailyAttempt extends Attempt {
  date: string;
}

export function newAttempt(challenge: DailyChallenge, userId: string | null): DailyAttempt {
  return { date: challenge.date, seed: challenge.seed, userId, results: [], posted: false };
}

/**
 * A signed-out visitor sees whatever was played on this device; a different
 * account does not.
 */
export function loadAttempt(challenge: DailyChallenge, userId: string | null): DailyAttempt | null {
  const attempt = readAttempt<DailyAttempt>(KEY, challenge.seed, userId);
  return attempt?.date === challenge.date ? attempt : null;
}

export function saveAttempt(attempt: DailyAttempt): void {
  writeAttempt(KEY, attempt);
}
