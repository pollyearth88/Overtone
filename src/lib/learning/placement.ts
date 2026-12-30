/**
 * The placement test: a short staircase per mode, then a suggested level.
 *
 * Everything here is a pure function of the answers so far. The drill store
 * asks `next()` for each question, so the whole test is replayable from its
 * seed and its answers.
 *
 * ## Length
 *
 * The spec asks for about three minutes and five questions per mode. A
 * progression or a melody takes about 13 seconds against 5 for an interval, so
 * those two get three questions. That comes to roughly two and three quarter
 * minutes: 35s + 24s + 21s + 42s + 36s.
 */

import type { InstrumentId } from '../audio/instruments';
import type { SkillProgress } from '../data/types';
import { availableModes, getMode, type ModeDefinition } from '../modes/registry';
import { MODE_IDS, type ModeId, type Question } from '../modes/types';
import type { Experience } from '../settings/types';
import { newSkillProgress, setLevel } from './progress';

export const PLACEMENT_QUESTIONS: Record<ModeId, number> = {
  scaleDegrees: 5,
  intervals: 5,
  chords: 5,
  progressions: 3,
  dictation: 3,
};

export const PLACEMENT_TOTAL = MODE_IDS.reduce((sum, mode) => sum + PLACEMENT_QUESTIONS[mode], 0);

/**
 * How much of a multi-part question has to be right to count. Four chords or
 * five notes all perfect is a level-test standard; placement wants to know if
 * the level is within reach.
 */
export const PLACEMENT_PART_RATIO = 0.75;

/** One placement question's outcome. */
export interface PlacementTrial {
  level: number;
  correct: boolean;
}

/** The part of a drill result placement reads. */
export interface PlacementResult {
  correct: boolean;
  parts?: readonly { correct: boolean }[];
}

export function countsAsCorrect(result: PlacementResult): boolean {
  if (!result.parts || result.parts.length === 0) return result.correct;
  const right = result.parts.filter((part) => part.correct).length;
  return right / result.parts.length >= PLACEMENT_PART_RATIO;
}

/** Where the staircase starts, so an experienced player isn't asked five easy ones. */
export function firstLevel(maxLevel: number, experience: Experience | null): number {
  if (experience === 'experienced') return Math.max(1, Math.ceil(maxLevel / 2));
  if (experience === 'some') return Math.max(1, Math.ceil(maxLevel / 4));
  return 1;
}

/**
 * Up after a right answer, down after a miss. The first right answer on a long
 * ladder jumps two, or five questions could never climb eight levels.
 */
export function nextLevel(trials: readonly PlacementTrial[], start: number, maxLevel: number) {
  const last = trials[trials.length - 1];
  if (!last) return start;
  const step = trials.length === 1 && last.correct && maxLevel >= 6 ? 2 : 1;
  return Math.max(1, Math.min(maxLevel, last.level + (last.correct ? step : -step)));
}

/**
 * The level that best explains the answers: right below it, wrong at or above
 * it. Ties go to the lower level, because starting slightly easy costs one
 * session and starting too hard costs the user.
 */
export function suggestLevel(trials: readonly PlacementTrial[], maxLevel: number): number {
  let best = 1;
  let bestScore = -1;
  for (let level = 1; level <= maxLevel; level += 1) {
    const score = trials.filter((trial) => trial.correct === trial.level < level).length;
    if (score > bestScore) {
      best = level;
      bestScore = score;
    }
  }
  return best;
}

export interface PlacementSuggestion {
  mode: ModeId;
  level: number;
  /** One line on why. */
  reason: string;
}

function reasonFor(
  definition: ModeDefinition,
  trials: readonly PlacementTrial[],
  level: number,
): string {
  const label = (n: number) => definition.generator.levelLabel(n);
  const right = trials.filter((trial) => trial.correct).length;
  if (trials.length === 0) return 'Not tested, so it starts at the beginning.';
  if (right === 0) return `The first steps are the right place to build from.`;
  if (right === trials.length) return `You got all ${right} right, so start further up.`;

  const solid = trials.filter((trial) => trial.correct && trial.level < level);
  const hardest = Math.max(0, ...solid.map((trial) => trial.level));
  if (hardest === 0) return `You got ${right} of ${trials.length}, so start with the basics.`;
  return `You handled “${label(hardest)}”, and this is the next step up.`;
}

/** Splits a flat list of results back into trials per mode, in the order asked. */
export function replayPlacement(
  results: readonly PlacementResult[],
  experience: Experience | null,
): { trials: Record<ModeId, PlacementTrial[]>; next: { mode: ModeId; level: number } | null } {
  const trials = Object.fromEntries(MODE_IDS.map((mode) => [mode, []])) as unknown as Record<
    ModeId,
    PlacementTrial[]
  >;
  let cursor = 0;

  for (const mode of MODE_IDS) {
    const maxLevel = getMode(mode).generator.maxLevel;
    const start = firstLevel(maxLevel, experience);
    for (let i = 0; i < PLACEMENT_QUESTIONS[mode]; i += 1) {
      const level = nextLevel(trials[mode], start, maxLevel);
      const result = results[cursor];
      if (!result) return { trials, next: { mode, level } };
      trials[mode].push({ level, correct: countsAsCorrect(result) });
      cursor += 1;
    }
  }
  return { trials, next: null };
}

export interface PlacementPlan {
  total: number;
  /** The question after these results, or `null` when the test is over. */
  next(results: readonly PlacementResult[]): Question | null;
  suggestions(results: readonly PlacementResult[]): PlacementSuggestion[];
}

export function createPlacementPlan(input: {
  seed: string;
  experience: Experience | null;
  instruments: readonly InstrumentId[];
}): PlacementPlan {
  return {
    total: PLACEMENT_TOTAL,

    next(results) {
      const { next } = replayPlacement(results, input.experience);
      if (!next) return null;
      const question = getMode(next.mode).generator.generate({
        seed: `${input.seed}:${results.length}`,
        level: next.level,
        count: 1,
        kind: 'placement',
        settings: { instruments: input.instruments },
      }).questions[0];
      return question ? { ...question, id: `p${results.length}` } : null;
    },

    suggestions(results) {
      const { trials } = replayPlacement(results, input.experience);
      return availableModes().map((definition) => {
        const own = trials[definition.id];
        const level = own.length === 0 ? 1 : suggestLevel(own, definition.generator.maxLevel);
        return { mode: definition.id, level, reason: reasonFor(definition, own, level) };
      });
    },
  };
}

/**
 * Moves a mode to a level the user accepted. Never backwards: a level at or
 * below where they already are leaves their record untouched, and nothing
 * they have mastered or unlocked is removed.
 *
 * Placement does not mark the levels below as mastered. Only passing a level
 * test does that.
 */
export function applyPlacement(
  existing: SkillProgress | null,
  mode: ModeId,
  level: number,
  now: Date = new Date(),
): SkillProgress {
  if (existing && level <= existing.level) return existing;
  const definition = getMode(mode);
  const target = Math.max(1, Math.min(definition.generator.maxLevel, level));
  const base = existing ?? newSkillProgress(mode, now);
  const carried = definition.carriesForward(target, base.masteredLevels);
  const moved = setLevel(base, target, definition.starterCount(target, carried), now);
  return { ...moved, highestUnlockedLevel: Math.max(moved.highestUnlockedLevel, target) };
}
