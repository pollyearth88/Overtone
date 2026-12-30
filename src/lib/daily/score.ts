/**
 * Reading and scoring a daily submission.
 *
 * Pure, and used on both sides: the server's result is the one that counts,
 * and the screen uses the same function to show a score to someone who isn't
 * signed in.
 */

import { median } from '../learning/adaptive';
import type { Question } from '../modes/types';
import { MAX_RESPONSE_MS, minimumResponseMs } from './timing';

export const POINTS_PER_QUESTION = 100;
/** The share of a question's points for being right. The rest is for speed. */
export const ACCURACY_POINTS = 70;

/** Full speed bonus up to this long after the question is answerable, per scored part. */
export const FULL_SPEED_MS = 1000;
/** No speed bonus from here on, per scored part. */
export const NO_SPEED_MS = 8000;

export interface DailyAnswer {
  /** One id per scored part, in order. */
  chosen: readonly string[];
  /** From when the question began to sound. */
  responseMs: number;
}

export interface DailySubmission {
  date: string;
  answers: DailyAnswer[];
}

export class InvalidSubmissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSubmissionError';
  }
}

function invalid(message: string): never {
  throw new InvalidSubmissionError(message);
}

function record(value: unknown, what: string, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    invalid(`${what} must be an object`);
  }
  // Refused, not ignored: a request carrying a `score` or a `correct` is not
  // one this app sends.
  const extra = Object.keys(value).find((key) => !keys.includes(key));
  if (extra !== undefined) invalid(`${what} has an unexpected field "${extra}"`);
  return value as Record<string, unknown>;
}

/** Checks the shape of a request body. Whether the answers are *possible* is `scoreDaily`'s job. */
export function parseSubmission(body: unknown): DailySubmission {
  const input = record(body, 'The submission', ['date', 'answers']);
  const { date, answers } = input;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) invalid('date is not a date');
  if (!Array.isArray(answers) || answers.length > 50) invalid('answers must be a list');

  return {
    date,
    answers: answers.map((raw: unknown, index) => {
      const answer = record(raw, `Answer ${index + 1}`, ['chosen', 'responseMs']);
      const { chosen, responseMs } = answer;
      if (
        !Array.isArray(chosen) ||
        chosen.length > 16 ||
        !chosen.every((id): id is string => typeof id === 'string' && id.length <= 32)
      ) {
        invalid(`Answer ${index + 1} has no valid choices`);
      }
      if (typeof responseMs !== 'number' || !Number.isInteger(responseMs)) {
        invalid(`Answer ${index + 1} has no valid time`);
      }
      return { chosen, responseMs };
    }),
  };
}

export interface DailyScore {
  /** 0 to 1000 for ten questions. */
  score: number;
  /** 0-1, over scored parts. */
  accuracy: number;
  medianMs: number;
  /** Fraction of each question that was right, for the result row and share text. */
  marks: number[];
}

/** 1 at a quick answer, falling evenly to 0 at a slow one. */
function speedFactor(question: Question, responseMs: number, parts: number): number {
  const thinking = responseMs - minimumResponseMs(question);
  const full = FULL_SPEED_MS * parts;
  const none = NO_SPEED_MS * parts;
  return Math.max(0, Math.min(1, (none - thinking) / (none - full)));
}

/**
 * Grades answers against freshly generated questions.
 *
 * Speed only pays on a question that is entirely right, so racing through on
 * guesses never beats listening. Throws `InvalidSubmissionError` for anything
 * that could not have come from playing: a missing answer, a choice that was
 * not offered, or a time before the last note had sounded.
 */
export function scoreDaily(
  questions: readonly Question[],
  answers: readonly DailyAnswer[],
): DailyScore {
  if (answers.length !== questions.length) invalid('Every question needs an answer');

  let score = 0;
  let right = 0;
  let total = 0;
  const marks: number[] = [];

  questions.forEach((question, index) => {
    const answer = answers[index];
    if (!answer) invalid('Every question needs an answer');
    const correct = question.parts?.map((part) => part.correctChoiceId) ?? [
      question.correctChoiceId,
    ];

    if (answer.chosen.length !== correct.length) {
      invalid(`Answer ${index + 1} has the wrong number of parts`);
    }
    for (const id of answer.chosen) {
      if (!question.choices.some((choice) => choice.id === id)) {
        invalid(`Answer ${index + 1} was not one of the choices`);
      }
    }
    if (answer.responseMs < minimumResponseMs(question) || answer.responseMs > MAX_RESPONSE_MS) {
      invalid(`Answer ${index + 1} has an impossible time`);
    }

    const hits = correct.filter((id, part) => id === answer.chosen[part]).length;
    const mark = hits / correct.length;
    const speed = mark === 1 ? speedFactor(question, answer.responseMs, correct.length) : 0;

    score += Math.round(ACCURACY_POINTS * mark + (POINTS_PER_QUESTION - ACCURACY_POINTS) * speed);
    right += hits;
    total += correct.length;
    marks.push(mark);
  });

  return {
    score,
    accuracy: total === 0 ? 0 : right / total,
    medianMs: Math.round(median(answers.map((answer) => answer.responseMs)) ?? 0),
    marks,
  };
}
