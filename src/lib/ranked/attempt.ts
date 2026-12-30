/**
 * An attempt at a fixed set, as this device remembers it.
 *
 * Saved after every answer, so closing the tab halfway resumes at the next
 * question instead of offering a second go at the ones already heard. It also
 * holds a finished attempt until it can be posted.
 *
 * The real one-attempt rule is a primary key in the database. This is what makes
 * the honest path the easy one.
 */

import type { QuestionResult } from '../session/drillStore';
import type { AttemptAnswer } from './score';

export interface Attempt {
  seed: string;
  /** Who was signed in when it was played. `null` can be claimed by whoever signs in. */
  userId: string | null;
  results: QuestionResult[];
  posted: boolean;
}

/** The attempt under `key`, if it is at this set and this person's to continue. */
export function readAttempt<T extends Attempt>(
  key: string,
  seed: string,
  userId: string | null,
): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    const attempt = JSON.parse(raw) as T;
    if (attempt.seed !== seed || !Array.isArray(attempt.results)) return null;
    if (userId !== null && attempt.userId !== null && attempt.userId !== userId) return null;
    return attempt;
  } catch {
    return null;
  }
}

export function writeAttempt(key: string, attempt: Attempt): void {
  try {
    localStorage.setItem(key, JSON.stringify(attempt));
  } catch {
    // Private mode. The attempt still finishes and posts from memory.
  }
}

export function isFinished(attempt: Attempt, set: { questionCount: number }): boolean {
  return attempt.results.length >= set.questionCount;
}

/** Only what the server needs. No correct flags: it works those out. */
export function toAnswers(results: readonly QuestionResult[]): AttemptAnswer[] {
  return results.map((result) => ({
    chosen: result.parts?.map((part) => part.chosenId) ?? [result.chosenId],
    responseMs: result.responseMs,
  }));
}
