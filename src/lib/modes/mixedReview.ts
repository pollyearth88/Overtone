/**
 * Mixed review: one session drawing from every mode the user has started,
 * leaning hard on whatever spaced review says is due.
 *
 * The spec's "blocked, then mixed": a level drills one thing; mixed review
 * pulls everything unlocked back together so skills are retrieved out of
 * context, which is what makes them stick.
 *
 * Only ear-training modes take part. Self-graded Chord Flashcards has no
 * generator and is never in `availableModes()`, so it cannot get in.
 */

import type { DataStore, SkillProgress } from '../data/types';
import { newSkillProgress, setLevel } from '../learning/progress';
import { createRng, type Rng } from '../rng';
import { availableModes, type ModeDefinition } from './registry';
import type { GeneratorSettings, ModeId, Question } from './types';

export const MIXED_REVIEW_QUESTION_COUNT = 20;

/** Mixed review exists to bring due items back, so it leans on them harder than practice. */
export const MIXED_DUE_WEIGHT = 0.9;

export interface MixedModePlan {
  mode: ModeId;
  level: number;
  unlockedChoiceIds: readonly string[];
  dueItemKeys: readonly string[];
}

/**
 * How many questions each mode gets: one each to start, the rest shared in
 * proportion to how much is due (plus one, so a mode with nothing due still
 * gets a fair share). Largest remainder, so the total is exact.
 */
export function allocateQuestions(plans: readonly MixedModePlan[], count: number): number[] {
  if (plans.length === 0) return [];
  const base: number[] = plans.map(() => (count >= plans.length ? 1 : 0));
  let remaining = count - base.reduce((sum, value) => sum + value, 0);
  if (count < plans.length) {
    // Fewer questions than modes: the most-due modes get one each.
    const order = plans
      .map((plan, index) => ({ index, due: plan.dueItemKeys.length }))
      .sort((a, b) => b.due - a.due || a.index - b.index);
    for (const { index } of order.slice(0, count)) base[index] = 1;
    return base;
  }

  const weights = plans.map((plan) => plan.dueItemKeys.length + 1);
  const total = weights.reduce((sum, value) => sum + value, 0);
  const shares = weights.map((weight) => (weight / total) * remaining);
  const floors = shares.map(Math.floor);
  const out = base.map((value, index) => value + (floors[index] ?? 0));
  remaining -= floors.reduce((sum, value) => sum + value, 0);

  const byRemainder = shares
    .map((share, index) => ({ index, rest: share - Math.floor(share) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRemainder.slice(0, remaining)) out[index] = (out[index] ?? 0) + 1;
  return out;
}

/** Shuffles, then nudges apart any two neighbours from the same mode where it can. */
function interleave(rng: Rng, questions: readonly Question[]): Question[] {
  const out = rng.shuffle(questions);
  for (let i = 1; i < out.length; i += 1) {
    if (out[i]?.mode !== out[i - 1]?.mode) continue;
    const swap = out.findIndex(
      (candidate, j) =>
        j > i && candidate.mode !== out[i - 1]?.mode && out[j - 1]?.mode !== out[i]?.mode,
    );
    if (swap > i) {
      const [a, b] = [out[i], out[swap]];
      if (a && b) {
        out[i] = b;
        out[swap] = a;
      }
    }
  }
  return out;
}

/** Pure: plans in, questions out. Same seed, same session. */
export function planMixedReview(input: {
  seed: string;
  count: number;
  plans: readonly MixedModePlan[];
  settings: GeneratorSettings;
  modes?: readonly ModeDefinition[];
}): Question[] {
  const definitions = input.modes ?? availableModes();
  const counts = allocateQuestions(input.plans, input.count);

  const all = input.plans.flatMap((plan, index) => {
    const definition = definitions.find((mode) => mode.id === plan.mode);
    const count = counts[index] ?? 0;
    if (!definition || count === 0) return [];
    return definition.generator.generate({
      seed: `${input.seed}:${plan.mode}`,
      level: plan.level,
      count,
      kind: 'practice',
      dueItemKeys: plan.dueItemKeys,
      dueWeight: MIXED_DUE_WEIGHT,
      settings: { ...input.settings, unlockedChoiceIds: plan.unlockedChoiceIds },
    }).questions;
  });

  // Re-id after mixing: each generator numbers from q0, and ids must be
  // unique within the session.
  return interleave(createRng(`${input.seed}:mix`), all).map((question, index) => ({
    ...question,
    id: `m${index}`,
  }));
}

export interface PreparedMixedReview {
  questions: Question[];
  progressByMode: Partial<Record<ModeId, SkillProgress>>;
  /** Modes taking part, for the screen to name. */
  modes: ModeId[];
}

/**
 * Reads what each mode has unlocked and what is due, then plans the session.
 * Modes the user has started take part; with none started yet, every mode
 * joins at level 1 so the button is never a dead end.
 */
export async function prepareMixedReview(
  store: DataStore,
  seed: string,
  settings: GeneratorSettings,
  count: number = MIXED_REVIEW_QUESTION_COUNT,
): Promise<PreparedMixedReview> {
  const definitions = availableModes();
  const stored = await Promise.all(definitions.map((mode) => store.getSkillProgress(mode.id)));
  const started = definitions.filter((_, index) => stored[index] !== null);
  const taking = started.length > 0 ? started : definitions;

  const plans: MixedModePlan[] = [];
  const progressByMode: Partial<Record<ModeId, SkillProgress>> = {};

  for (const definition of taking) {
    const existing = stored[definitions.indexOf(definition)] ?? newSkillProgress(definition.id);
    const level = Math.min(existing.level, definition.generator.maxLevel);
    const carried = definition.carriesForward(level, existing.masteredLevels);
    const progress = setLevel(existing, level, definition.starterCount(level, carried));
    progressByMode[definition.id] = progress;
    plans.push({
      mode: definition.id,
      level,
      unlockedChoiceIds: definition.unlockedChoiceIds(level, progress.unlockedChoices, carried),
      dueItemKeys: await store.getDueItemKeys(definition.id),
    });
  }

  return {
    questions: planMixedReview({ seed, count, plans, settings, modes: definitions }),
    progressByMode,
    modes: plans.map((plan) => plan.mode),
  };
}
