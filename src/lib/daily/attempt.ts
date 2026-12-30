/**
 * This device's attempt at the daily challenge.
 *
 * Saved after every answer, so closing the tab halfway resumes at the next
 * question instead of offering a second go at the ones already heard. It also
 * holds a finished attempt until it can be posted, which is how someone who
 * played signed out keeps their score when they sign in.
 *
 * The real one-attempt rule is the primary key on `daily_results`. This is what
 * makes the honest path the easy one.
 */

import type { QuestionResult } from '../session/drillStore';
import type { DailyChallenge } from './challenge';
import type { DailyAnswer } from './score';

const KEY = 'overtone:daily';

export interface DailyAttempt {
  date: string;
  seed: string;
  /** Who was signed in when it was played. `null` can be claimed by whoever signs in. */
  userId: string | null;
  results: QuestionResult[];
  posted: boolean;
}

export function newAttempt(challenge: DailyChallenge, userId: string | null): DailyAttempt {
  return { date: challenge.date, seed: challenge.seed, userId, results: [], posted: false };
}

/**
 * The saved attempt at this challenge, if it is this person's to continue. A
 * signed-out visitor sees whatever was played on this device; a different
 * account does not.
 */
export function loadAttempt(challenge: DailyChallenge, userId: string | null): DailyAttempt | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const attempt = JSON.parse(raw) as DailyAttempt;
    if (attempt.date !== challenge.date || attempt.seed !== challenge.seed) return null;
    if (!Array.isArray(attempt.results)) return null;
    if (userId !== null && attempt.userId !== null && attempt.userId !== userId) return null;
    return attempt;
  } catch {
    return null;
  }
}

export function saveAttempt(attempt: DailyAttempt): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(attempt));
  } catch {
    // Private mode. The attempt still finishes and posts from memory.
  }
}

export function isFinished(attempt: DailyAttempt, challenge: DailyChallenge): boolean {
  return attempt.results.length >= challenge.questionCount;
}

/** Only what the server needs. No correct flags: it works those out. */
export function toAnswers(results: readonly QuestionResult[]): DailyAnswer[] {
  return results.map((result) => ({
    chosen: result.parts?.map((part) => part.chosenId) ?? [result.chosenId],
    responseMs: result.responseMs,
  }));
}
