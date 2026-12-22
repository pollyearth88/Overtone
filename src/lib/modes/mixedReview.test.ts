import { describe, expect, it } from 'vitest';

import { INSTRUMENT_IDS } from '../audio/instruments';
import {
  MIXED_REVIEW_QUESTION_COUNT,
  allocateQuestions,
  planMixedReview,
  type MixedModePlan,
} from './mixedReview';
import { availableModes } from './registry';
import { SELF_GRADED_MODE_IDS } from './types';

const settings = { instruments: INSTRUMENT_IDS };

function plan(mode: MixedModePlan['mode'], due: string[] = []): MixedModePlan {
  const definition = availableModes().find((candidate) => candidate.id === mode)!;
  return {
    mode,
    level: 1,
    unlockedChoiceIds: definition.unlockedChoiceIds(1, undefined, true),
    dueItemKeys: due,
  };
}

const EVERY_MODE = availableModes().map((mode) => plan(mode.id));

describe('allocateQuestions', () => {
  it('gives every mode at least one question and adds up exactly', () => {
    const counts = allocateQuestions(EVERY_MODE, 20);
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(20);
    for (const count of counts) expect(count).toBeGreaterThanOrEqual(1);
  });

  it('gives more questions to modes with more due', () => {
    const counts = allocateQuestions(
      [plan('scaleDegrees', ['a', 'b', 'c', 'd', 'e', 'f']), plan('intervals'), plan('chords')],
      20,
    );
    expect(counts[0]).toBeGreaterThan(counts[1] ?? 0);
    expect(counts.reduce((sum, value) => sum + value, 0)).toBe(20);
  });

  it('copes with fewer questions than modes', () => {
    const counts = allocateQuestions(
      [plan('scaleDegrees'), plan('intervals', ['x']), plan('chords')],
      1,
    );
    expect(counts).toEqual([0, 1, 0]);
  });
});

describe('planMixedReview', () => {
  const questions = planMixedReview({
    seed: 'mix',
    count: MIXED_REVIEW_QUESTION_COUNT,
    plans: EVERY_MODE,
    settings,
  });

  it('pulls from every mode it was given', () => {
    expect(questions).toHaveLength(MIXED_REVIEW_QUESTION_COUNT);
    expect(new Set(questions.map((question) => question.mode))).toEqual(
      new Set(EVERY_MODE.map((entry) => entry.mode)),
    );
  });

  it('never includes Chord Flashcards', () => {
    const modes: string[] = questions.map((question) => question.mode);
    for (const id of SELF_GRADED_MODE_IDS) expect(modes).not.toContain(id);
  });

  it('gives every question a unique id', () => {
    expect(new Set(questions.map((question) => question.id)).size).toBe(questions.length);
  });

  it('is the same session for the same seed', () => {
    const again = planMixedReview({ seed: 'mix', count: 20, plans: EVERY_MODE, settings });
    expect(again).toEqual(questions);
  });

  it('rarely puts two questions from the same mode side by side', () => {
    const repeats = questions.filter(
      (question, index) => question.mode === questions[index - 1]?.mode,
    );
    expect(repeats.length).toBeLessThanOrEqual(2);
  });

  it('leans hard on what is due', () => {
    const due = planMixedReview({
      seed: 'due',
      count: 20,
      plans: [
        { ...plan('intervals'), unlockedChoiceIds: ['P5', 'P8'], dueItemKeys: ['intervals:P8'] },
      ],
      settings,
    });
    const share = due.filter((question) => question.correctChoiceId === 'P8').length / due.length;
    expect(share).toBeGreaterThan(0.75);
  });

  it('asks only what each mode has unlocked', () => {
    const narrow = planMixedReview({
      seed: 'narrow',
      count: 10,
      plans: [{ ...plan('scaleDegrees'), level: 4, unlockedChoiceIds: ['1', '5', '7'] }],
      settings,
    });
    for (const question of narrow) expect(['1', '5', '7']).toContain(question.correctChoiceId);
  });
});
