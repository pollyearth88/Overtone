/**
 * What happens to a submitted daily attempt, with the database passed in so the
 * rules can be tested without one. `app/api/daily/submit/route.ts` supplies the
 * real thing.
 */

import { dailyQuestions, utcDate, type DailyChallenge } from '../daily/challenge';
import { parseSubmission } from '../daily/submission';
import { InvalidSubmissionError, scoreAttempt, type AttemptAnswer } from '../ranked/score';

/** An attempt started before midnight UTC can still be posted this long after. */
export const GRACE_MS = 60 * 60 * 1000;

export interface DailyResultRow {
  date: string;
  userId: string;
  score: number;
  accuracy: number;
  medianMs: number;
  answers: readonly AttemptAnswer[];
}

export interface DailySubmitDeps {
  now(): Date;
  /** The verified user, or `null`. Never taken from the request body. */
  userId(): Promise<string | null>;
  challenge(date: string): Promise<DailyChallenge | null>;
  /** `'duplicate'` when the primary key already has this user and day. */
  insert(row: DailyResultRow): Promise<'inserted' | 'duplicate'>;
}

export type DailySubmitResponse =
  | { status: 200; body: { score: number; accuracy: number; medianMs: number } }
  | { status: 400 | 401 | 409 | 410; body: { error: string; code: string } };

function refuse(status: 400 | 401 | 409 | 410, code: string, error: string): DailySubmitResponse {
  return { status, body: { code, error } };
}

export async function submitDaily(
  body: unknown,
  deps: DailySubmitDeps,
): Promise<DailySubmitResponse> {
  const userId = await deps.userId();
  if (userId === null) return refuse(401, 'signed-out', 'Sign in to post your score.');

  try {
    const { date, answers } = parseSubmission(body);

    const now = deps.now();
    const open = [utcDate(now), utcDate(new Date(now.getTime() - GRACE_MS))];
    if (!open.includes(date)) {
      return refuse(410, 'closed', 'That day’s challenge has closed.');
    }

    const challenge = await deps.challenge(date);
    if (!challenge) return refuse(410, 'closed', 'There is no challenge for that day.');

    const { score, accuracy, medianMs } = scoreAttempt(dailyQuestions(challenge), answers);
    const outcome = await deps.insert({ date, userId, score, accuracy, medianMs, answers });
    if (outcome === 'duplicate') {
      return refuse(409, 'already-played', 'You’ve already played today’s challenge.');
    }
    return { status: 200, body: { score, accuracy, medianMs } };
  } catch (cause) {
    if (cause instanceof InvalidSubmissionError) return refuse(400, 'invalid', cause.message);
    throw cause;
  }
}
