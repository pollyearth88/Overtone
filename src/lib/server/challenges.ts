/**
 * Creating and scoring friend challenges, with the database passed in so the
 * rules can be tested without one. `app/api/challenges` supplies the real thing.
 *
 * The rules about who may play what live in the database functions these call.
 * What happens here is what the database can't do: checking a level against the
 * mode's ladder, and grading.
 */

import { fixedQuestions, type FixedSet } from '../ranked/fixedSet';
import {
  InvalidSubmissionError,
  parseAnswers,
  scoreAttempt,
  strictRecord,
  type AttemptAnswer,
} from '../ranked/score';
import { getMode } from '../modes/registry';
import { isModeId, type ModeId } from '../modes/types';

type Refusal = { status: 400 | 401 | 403 | 404 | 409 | 410 | 429; body: { code: string } };

export type CreateResponse = { status: 201; body: { id: string } } | Refusal;
export type SubmitResponse =
  { status: 200; body: { score: number; accuracy: number; medianMs: number } } | Refusal;

function refuse(status: Refusal['status'], code: string): Refusal {
  return { status, body: { code } };
}

/** The status each refusal from the database becomes. */
const REFUSALS: Record<string, Refusal['status']> = {
  'no-username': 403,
  unavailable: 403,
  'not-friends': 403,
  'not-found': 404,
  duplicate: 409,
  expired: 410,
  limit: 429,
};

function refusal(outcome: string): Refusal {
  const status = REFUSALS[outcome];
  if (status === undefined) throw new Error(`Unexpected outcome from the database: ${outcome}`);
  return refuse(status, outcome);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isChallengeId(value: string): boolean {
  return UUID.test(value);
}

export interface CreateDeps {
  /** The verified user, or `null`. Never taken from the request body. */
  userId(): Promise<string | null>;
  create(input: {
    creator: string;
    mode: ModeId;
    level: number;
    opponent: string | null;
  }): Promise<{ status: string; id: string | null }>;
}

export async function createChallenge(body: unknown, deps: CreateDeps): Promise<CreateResponse> {
  const creator = await deps.userId();
  if (creator === null) return refuse(401, 'signed-out');

  try {
    const { mode, level, opponent } = strictRecord(body, 'The challenge', [
      'mode',
      'level',
      'opponent',
    ]);
    // Also keeps out the self-graded flashcards, which aren't a ModeId.
    if (typeof mode !== 'string' || !isModeId(mode)) return refuse(400, 'invalid');
    if (typeof level !== 'number' || !Number.isInteger(level)) return refuse(400, 'invalid');
    if (level < 1 || level > getMode(mode).generator.maxLevel) return refuse(400, 'invalid');
    if (opponent !== undefined && typeof opponent !== 'string') return refuse(400, 'invalid');

    const made = await deps.create({ creator, mode, level, opponent: opponent ?? null });
    if (made.status !== 'created' || made.id === null) return refusal(made.status);
    return { status: 201, body: { id: made.id } };
  } catch (cause) {
    if (cause instanceof InvalidSubmissionError) return refuse(400, 'invalid');
    throw cause;
  }
}

export interface ChallengeResultInput {
  challengeId: string;
  player: string;
  score: number;
  accuracy: number;
  medianMs: number;
  answers: readonly AttemptAnswer[];
}

export interface SubmitDeps {
  userId(): Promise<string | null>;
  /** The set to grade against, read with the server's own access. */
  challenge(id: string): Promise<FixedSet | null>;
  /** Stores the result if this player may have one, and says what happened. */
  record(input: ChallengeResultInput): Promise<string>;
}

export async function submitChallenge(
  id: string,
  body: unknown,
  deps: SubmitDeps,
): Promise<SubmitResponse> {
  const player = await deps.userId();
  if (player === null) return refuse(401, 'signed-out');
  if (!isChallengeId(id)) return refuse(404, 'not-found');

  try {
    const answers = parseAnswers(strictRecord(body, 'The submission', ['answers']).answers);
    const challenge = await deps.challenge(id);
    if (!challenge) return refuse(404, 'not-found');

    const { score, accuracy, medianMs } = scoreAttempt(
      fixedQuestions(challenge, 'challenge'),
      answers,
    );
    const outcome = await deps.record({
      challengeId: id,
      player,
      score,
      accuracy,
      medianMs,
      answers,
    });
    if (outcome !== 'saved') return refusal(outcome);
    return { status: 200, body: { score, accuracy, medianMs } };
  } catch (cause) {
    if (cause instanceof InvalidSubmissionError) return refuse(400, 'invalid');
    throw cause;
  }
}
