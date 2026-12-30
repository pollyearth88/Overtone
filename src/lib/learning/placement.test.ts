import { describe, expect, it } from 'vitest';

import { INSTRUMENT_IDS } from '../audio/instruments';
import { getMode } from '../modes/registry';
import { MODE_IDS } from '../modes/types';
import {
  PLACEMENT_QUESTIONS,
  PLACEMENT_TOTAL,
  applyPlacement,
  countsAsCorrect,
  createPlacementPlan,
  firstLevel,
  nextLevel,
  replayPlacement,
  suggestLevel,
  type PlacementResult,
} from './placement';
import { newSkillProgress } from './progress';

const right: PlacementResult = { correct: true };
const wrong: PlacementResult = { correct: false };

/** Runs a whole test, answering by whether the asked level is within `ability`. */
function sit(ability: number, experience: 'beginner' | 'some' | 'experienced' | null = null) {
  const plan = createPlacementPlan({ seed: 'sit', experience, instruments: INSTRUMENT_IDS });
  const results: PlacementResult[] = [];
  for (let question = plan.next(results); question; question = plan.next(results)) {
    results.push(question.level <= ability ? right : wrong);
  }
  return { plan, results, suggestions: plan.suggestions(results) };
}

describe('the staircase', () => {
  it('gets harder after a right answer and easier after a miss', () => {
    expect(nextLevel([{ level: 3, correct: false }], 3, 5)).toBe(2);
    expect(nextLevel([{ level: 3, correct: true }], 3, 5)).toBe(4);
  });

  it('jumps two on a first right answer up a long ladder, then one at a time', () => {
    const first = { level: 1, correct: true };
    expect(nextLevel([first], 1, 8)).toBe(3);
    expect(nextLevel([first, { level: 3, correct: true }], 1, 8)).toBe(4);
  });

  it('stays on the ladder', () => {
    expect(nextLevel([{ level: 1, correct: false }], 1, 5)).toBe(1);
    expect(nextLevel([{ level: 5, correct: true }], 5, 5)).toBe(5);
  });

  it('starts higher for more experience, and at 1 when it was not asked', () => {
    expect(firstLevel(8, null)).toBe(1);
    expect(firstLevel(8, 'beginner')).toBe(1);
    expect(firstLevel(8, 'some')).toBe(2);
    expect(firstLevel(8, 'experienced')).toBe(4);
  });
});

describe('scoring', () => {
  it('counts a multi-part question at three quarters right', () => {
    const parts = (...marks: boolean[]) => ({
      correct: marks.every(Boolean),
      parts: marks.map((correct) => ({ correct })),
    });
    expect(countsAsCorrect(parts(true, true, true, false))).toBe(true);
    expect(countsAsCorrect(parts(true, true, false, false))).toBe(false);
    expect(countsAsCorrect(parts(true, true, false))).toBe(false);
  });

  it('suggests the first level that was missed', () => {
    const trials = [
      { level: 1, correct: true },
      { level: 3, correct: true },
      { level: 4, correct: false },
      { level: 3, correct: true },
      { level: 4, correct: false },
    ];
    expect(suggestLevel(trials, 8)).toBe(4);
  });

  it('does not let one lucky guess carry someone up', () => {
    const trials = [
      { level: 1, correct: false },
      { level: 1, correct: false },
      { level: 1, correct: true },
      { level: 2, correct: false },
      { level: 1, correct: false },
    ];
    expect(suggestLevel(trials, 8)).toBe(1);
  });

  it('never suggests more than one level past the hardest right answer', () => {
    const trials = [1, 3, 4, 5, 6].map((level) => ({ level, correct: true }));
    expect(suggestLevel(trials, 8)).toBe(7);
  });

  it('reaches the top for someone experienced who misses nothing', () => {
    const { suggestions } = sit(99, 'experienced');
    for (const { mode, level } of suggestions) {
      expect(level).toBe(getMode(mode).generator.maxLevel);
    }
  });

  it('starts at 1 for someone who misses everything, however experienced they said they were', () => {
    expect(sit(0).suggestions.every(({ level }) => level === 1)).toBe(true);
    for (const { mode, level } of sit(0, 'experienced').suggestions) {
      expect(level).toBeLessThanOrEqual(firstLevel(getMode(mode).generator.maxLevel, 'some'));
    }
  });

  it.each([1, 2, 3, 4])('places someone who can do level %i just above it', (ability) => {
    const scaleDegrees = sit(ability).suggestions.find((s) => s.mode === 'scaleDegrees')!;
    expect(scaleDegrees.level).toBe(ability + 1);
    expect(scaleDegrees.reason).toBeTruthy();
  });
});

describe('the plan', () => {
  it('asks five per mode, three where questions are long', () => {
    const { results } = sit(2);
    expect(results).toHaveLength(PLACEMENT_TOTAL);
    expect(PLACEMENT_TOTAL).toBe(21);
    expect(PLACEMENT_QUESTIONS.progressions).toBe(3);
  });

  it('covers the five ranked modes in order, with every choice of the level open', () => {
    const plan = createPlacementPlan({ seed: 's', experience: null, instruments: ['piano'] });
    const results: PlacementResult[] = [];
    const seen: string[] = [];
    for (let q = plan.next(results); q; q = plan.next(results)) {
      if (seen[seen.length - 1] !== q.mode) seen.push(q.mode);
      expect(q.choices.every((choice) => !choice.locked)).toBe(true);
      results.push(right);
    }
    expect(seen).toEqual([...MODE_IDS]);
  });

  it('is the same test for the same seed and answers', () => {
    const make = () =>
      createPlacementPlan({ seed: 'same', experience: null, instruments: INSTRUMENT_IDS });
    expect(make().next([right, wrong])).toEqual(make().next([right, wrong]));
  });

  it('suggests level 1 for modes it never reached', () => {
    const plan = createPlacementPlan({ seed: 's', experience: null, instruments: ['piano'] });
    expect(replayPlacement([right], null).next?.mode).toBe('scaleDegrees');
    const last = plan.suggestions([right]).find((s) => s.mode === 'dictation');
    expect(last?.level).toBe(1);
  });
});

describe('applyPlacement', () => {
  const now = new Date('2026-12-29T12:00:00Z');

  it('opens a new mode at the accepted level with its starter answers', () => {
    const progress = applyPlacement(null, 'scaleDegrees', 4, now);
    expect(progress.level).toBe(4);
    expect(progress.highestUnlockedLevel).toBe(4);
    expect(progress.unlockedChoices).toBe(getMode('scaleDegrees').starterCount(4, false));
    // Only a level test masters a level.
    expect(progress.masteredLevels).toEqual([]);
  });

  it.each([1, 3, 5])('leaves someone on level 5 alone when level %i is suggested', (level) => {
    const existing = {
      ...newSkillProgress('scaleDegrees'),
      level: 5,
      unlockedChoices: 6,
      highestUnlockedLevel: 5,
      masteredLevels: [1, 2, 3, 4],
    };
    expect(applyPlacement(existing, 'scaleDegrees', level, now)).toBe(existing);
  });

  it('keeps mastered and unlocked levels when moving someone up', () => {
    const existing = {
      ...newSkillProgress('intervals'),
      level: 2,
      highestUnlockedLevel: 6,
      masteredLevels: [1, 5],
    };
    const moved = applyPlacement(existing, 'intervals', 4, now);
    expect(moved.level).toBe(4);
    expect(moved.masteredLevels).toEqual([1, 5]);
    expect(moved.highestUnlockedLevel).toBe(6);
  });
});
