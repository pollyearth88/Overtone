import { describe, expect, it } from 'vitest';

import { MODE_IDS } from '../modes/types';
import {
  dailyQuestions,
  dailySpec,
  formatCountdown,
  localDailyChallenge,
  msUntilReset,
  utcDate,
  type DailyChallenge,
} from './challenge';
import { FIXED_SET_LENGTH } from '../ranked/fixedSet';
import { InvalidSubmissionError, scoreAttempt, type AttemptAnswer } from '../ranked/score';
import { parseSubmission } from './submission';
import { shareText } from './share';
import { HUMAN_REACTION_MS, MAX_RESPONSE_MS, minimumResponseMs } from '../ranked/timing';

/** One challenge per mode. */
const challenges: DailyChallenge[] = MODE_IDS.map((mode) => ({
  date: '2026-12-29',
  mode,
  level: 2,
  seed: 'daily-2026-12-29-abc',
  questionCount: FIXED_SET_LENGTH,
}));

function perfect(challenge: DailyChallenge, extraMs = 0): AttemptAnswer[] {
  return dailyQuestions(challenge).map((question) => ({
    chosen: question.parts?.map((part) => part.correctChoiceId) ?? [question.correctChoiceId],
    responseMs: minimumResponseMs(question) + extraMs,
  }));
}

describe('the daily seed', () => {
  it.each(challenges)('gives everyone the same ten $mode questions', (challenge) => {
    const questions = dailyQuestions(challenge);
    expect(questions).toHaveLength(10);
    // Through JSON, as the challenge itself travels.
    expect(dailyQuestions(JSON.parse(JSON.stringify(challenge)) as DailyChallenge)).toEqual(
      questions,
    );
    expect(questions.every((q) => q.choices.every((choice) => !choice.locked))).toBe(true);
  });

  it('gives a different set on a different day', () => {
    const answers = (date: string) =>
      dailyQuestions({ ...challenges[0]!, seed: `daily-${date}` }).map((q) => q.audio);
    expect(answers('2026-12-29')).not.toEqual(answers('2026-12-30'));
  });

  it('asks all five modes in any five days running', () => {
    const start = Date.parse('2026-12-29T00:00:00Z');
    const modes = Array.from({ length: 5 }, (_, i) =>
      dailySpec(utcDate(new Date(start + i * 86_400_000))),
    ).map((spec) => spec.mode);
    expect([...modes].sort()).toEqual([...MODE_IDS].sort());
  });

  it('is playable without a server', () => {
    expect(dailyQuestions(localDailyChallenge('2027-02-28'))).toHaveLength(10);
  });
});

describe('the UTC day', () => {
  it('turns over at UTC midnight wherever the user is', () => {
    expect(utcDate(new Date('2026-12-29T19:30:00-05:00'))).toBe('2026-12-30');
    expect(utcDate(new Date('2026-12-30T08:00:00+09:00'))).toBe('2026-12-29');
  });

  it('counts down to it', () => {
    expect(formatCountdown(msUntilReset(new Date('2026-12-29T16:36:00Z')))).toBe('7h 24m');
    expect(formatCountdown(msUntilReset(new Date('2026-12-29T23:59:50Z')))).toBe('1m');
    expect(formatCountdown(msUntilReset(new Date('2026-12-29T00:00:00Z')))).toBe('24h 0m');
  });
});

describe('scoreAttempt', () => {
  it.each(challenges)('gives 1000 for a perfect, quick $mode run', (challenge) => {
    const result = scoreAttempt(dailyQuestions(challenge), perfect(challenge));
    expect(result.score).toBe(1000);
    expect(result.accuracy).toBe(1);
  });

  it('pays 70 a question for right but slow', () => {
    const slow = perfect(challenges[0]!, 60_000);
    expect(scoreAttempt(dailyQuestions(challenges[0]!), slow).score).toBe(700);
  });

  it('falls evenly between quick and slow', () => {
    // Halfway from 1s to 8s.
    const middling = perfect(challenges[0]!, 4500);
    expect(scoreAttempt(dailyQuestions(challenges[0]!), middling).score).toBe(850);
  });

  it('gives nothing for a quick wrong answer', () => {
    const questions = dailyQuestions(challenges[0]!);
    const answers = perfect(challenges[0]!);
    const wrong = questions[0]!.choices.find((c) => c.id !== questions[0]!.correctChoiceId)!;
    answers[0] = { ...answers[0]!, chosen: [wrong.id] };
    const result = scoreAttempt(questions, answers);
    expect(result.score).toBe(900);
    expect(result.accuracy).toBeCloseTo(0.9);
    expect(result.marks[0]).toBe(0);
  });

  it('gives part credit, without a speed bonus, for three chords of four', () => {
    const challenge = challenges.find((c) => c.mode === 'progressions')!;
    const questions = dailyQuestions(challenge);
    const answers = perfect(challenge);
    const chosen = [...answers[0]!.chosen];
    chosen[1] = questions[0]!.choices.find((c) => c.id !== chosen[1])!.id;
    answers[0] = { ...answers[0]!, chosen };
    const result = scoreAttempt(questions, answers);
    expect(result.marks[0]).toBe(0.75);
    expect(result.score).toBe(900 + Math.round(70 * 0.75));
  });

  it('rejects impossible times', () => {
    const questions = dailyQuestions(challenges[1]!);
    const at = (responseMs: number) => {
      const answers = perfect(challenges[1]!);
      answers[3] = { ...answers[3]!, responseMs };
      return () => scoreAttempt(questions, answers);
    };
    // An interval can't be named before its second note.
    expect(minimumResponseMs(questions[3]!)).toBeGreaterThan(HUMAN_REACTION_MS);
    expect(at(0)).toThrow(/impossible time/);
    expect(at(-500)).toThrow(/impossible time/);
    expect(at(minimumResponseMs(questions[3]!) - 1)).toThrow(/impossible time/);
    expect(at(MAX_RESPONSE_MS + 1)).toThrow(/impossible time/);
    expect(at(minimumResponseMs(questions[3]!))).not.toThrow();
  });

  it('rejects missing answers, choices never offered and the wrong number of parts', () => {
    const questions = dailyQuestions(challenges[0]!);
    const answers = perfect(challenges[0]!);
    const swap = (chosen: string[]) => [{ ...answers[0]!, chosen }, ...answers.slice(1)];
    expect(() => scoreAttempt(questions, answers.slice(1))).toThrow(InvalidSubmissionError);
    expect(() => scoreAttempt(questions, swap(['nope']))).toThrow(/not one of the choices/);
    expect(() => scoreAttempt(questions, swap([]))).toThrow(/number of parts/);
  });
});

describe('parseSubmission', () => {
  const valid = { date: '2026-12-29', answers: [{ chosen: ['3'], responseMs: 900 }] };

  it('accepts exactly what the app sends', () => {
    expect(parseSubmission(valid)).toEqual(valid);
  });

  it.each([
    ['a score', { ...valid, score: 1000 }],
    ['a user id', { ...valid, userId: 'someone-else' }],
    ['a correct flag', { ...valid, answers: [{ ...valid.answers[0], correct: true }] }],
    ['a fractional time', { ...valid, answers: [{ chosen: ['3'], responseMs: 900.5 }] }],
    ['a text time', { ...valid, answers: [{ chosen: ['3'], responseMs: '900' }] }],
    ['a bare choice', { ...valid, answers: [{ chosen: '3', responseMs: 900 }] }],
    ['a bad date', { ...valid, date: 'today' }],
    ['nothing', null],
    ['a list', [valid]],
  ])('refuses %s', (_, body) => {
    expect(() => parseSubmission(body)).toThrow(InvalidSubmissionError);
  });
});

describe('shareText', () => {
  it('says how it went without saying what any answer was', () => {
    const challenge = challenges[1]!;
    const text = shareText({
      challenge,
      score: 840,
      marks: [1, 0, 0.5],
      rank: { rank: 3, players: 41 },
      url: 'https://example.test/daily',
    });
    expect(text).toBe(
      'Overtone daily · Dec 29\nIntervals · 840/1000\n●○◐\n#3 of 41 so far\nhttps://example.test/daily',
    );
    expect(text).not.toContain(challenge.seed);
  });
});
