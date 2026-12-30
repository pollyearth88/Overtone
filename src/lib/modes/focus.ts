/**
 * "Practice these": an ordinary practice session of chosen items and nothing
 * else, for the Stats tab's weakest items.
 *
 * The generators already know how to lean on particular items but not how to ask
 * only those, and changing them would change every seeded set, today's daily
 * included. So this asks a generator for more than it needs and keeps the
 * questions that qualify.
 *
 * In the modes whose questions have several parts, a question qualifies if any
 * part is a chosen item: there is no progression made only of `vi`.
 */

import type { DataStore, SkillProgress } from '../data/types';
import { newSkillProgress } from '../learning/progress';
import { createRng } from '../rng';
import type { ModeDefinition } from './registry';
import type { GeneratorSettings, ModeId, Question } from './types';

/** Questions drawn while looking for the level that asks an item. */
const PROBE = 40;
/** Questions drawn per question needed. Every item is drawn at least this often at weight 1. */
const SURPLUS = 12;

function itemsOf(question: Question): string[] {
  return question.parts?.map((part) => part.itemKey) ?? [question.itemKey];
}

/**
 * The level to ask each item at: the one being practised if it has the item,
 * otherwise the nearest below, otherwise the nearest above. Items no level asks
 * are left out.
 */
function levelsFor(
  definition: ModeDefinition,
  itemKeys: readonly string[],
  current: number,
  settings: GeneratorSettings,
): Map<number, string[]> {
  const max = definition.generator.maxLevel;
  const order = [
    ...Array.from({ length: current }, (_, i) => current - i),
    ...Array.from({ length: max - current }, (_, i) => current + 1 + i),
  ];
  const found = new Map<number, string[]>();
  let looking = [...new Set(itemKeys)];
  for (const level of order) {
    if (looking.length === 0) break;
    const asked = new Set(
      definition.generator
        .generate({
          seed: 'focus-probe',
          level,
          count: PROBE,
          settings,
          dueItemKeys: looking,
          dueWeight: 1,
        })
        .questions.flatMap(itemsOf),
    );
    const here = looking.filter((key) => asked.has(key));
    if (here.length > 0) found.set(level, here);
    looking = looking.filter((key) => !asked.has(key));
  }
  return found;
}

export interface FocusInput {
  itemKeys: readonly string[];
  seed: string;
  count: number;
  settings: GeneratorSettings;
  /** The level being practised. */
  level: number;
  /** The choices earned on that level. Other levels show all of theirs. */
  unlockedChoiceIds: readonly string[];
}

/** Pure: the same input gives the same session. Empty when no item can be asked. */
export function planFocus(definition: ModeDefinition, input: FocusInput): Question[] {
  const { seed, count, settings } = input;
  const byLevel = levelsFor(definition, input.itemKeys, input.level, settings);
  const wanted = [...byLevel.values()].flat();
  if (wanted.length === 0) return [];

  /** Candidates per item, so a rare one isn't crowded out by a common one. */
  const pools = new Map<string, Question[]>(wanted.map((key) => [key, []]));
  for (const [level, keys] of byLevel) {
    // Choices the user has, plus whatever the items need.
    const answers = keys.map((key) => key.split(':')[1] ?? '');
    const unlocked =
      level === input.level ? [...new Set([...input.unlockedChoiceIds, ...answers])] : undefined;
    const { questions } = definition.generator.generate({
      seed: `${seed}:${level}`,
      level,
      count: count * SURPLUS,
      kind: 'practice',
      settings: { ...settings, ...(unlocked ? { unlockedChoiceIds: unlocked } : {}) },
      dueItemKeys: keys,
      dueWeight: 1,
    });
    for (const question of questions) {
      const items = itemsOf(question);
      // To whichever of its items has the fewest candidates so far.
      const key = keys
        .filter((candidate) => items.includes(candidate))
        .sort((a, b) => (pools.get(a)?.length ?? 0) - (pools.get(b)?.length ?? 0))[0];
      if (key) pools.get(key)?.push(question);
    }
  }

  // Take turns for an even spread, then shuffle, or the order would give the
  // answers away.
  const chosen: Question[] = [];
  while (chosen.length < count && [...pools.values()].some((pool) => pool.length > 0)) {
    for (const key of wanted) {
      const next = chosen.length < count ? pools.get(key)?.shift() : undefined;
      if (next) chosen.push(next);
    }
  }

  return createRng(`${seed}:order`)
    .shuffle(chosen)
    .map((question, index) => ({
      ...question,
      id: `f${index}`,
      // A level that plays the cadence once plays it on the first question, which
      // may not be one that was kept.
      autoPlayReference:
        question.autoPlayReference || (index === 0 && question.reference.length > 0),
    }));
}

/** Reads where the user is in this mode, then plans the session. */
export async function prepareFocus(
  store: DataStore,
  definition: ModeDefinition,
  input: { itemKeys: readonly string[]; seed: string; settings: GeneratorSettings },
): Promise<{
  questions: Question[];
  level: number;
  progressByMode: Partial<Record<ModeId, SkillProgress>>;
}> {
  const progress = (await store.getSkillProgress(definition.id)) ?? newSkillProgress(definition.id);
  const level = Math.min(progress.level, definition.generator.maxLevel);
  const carried = definition.carriesForward(level, progress.masteredLevels);
  return {
    questions: planFocus(definition, {
      ...input,
      count: definition.sessionLength.practice,
      level,
      unlockedChoiceIds: definition.unlockedChoiceIds(level, progress.unlockedChoices, carried),
    }),
    level,
    progressByMode: { [definition.id]: progress },
  };
}

/** `/drill/focus?mode=intervals&items=…`. Keys contain colons and commas don't appear in them. */
export function focusHref(definition: ModeDefinition, itemKeys: readonly string[]): string {
  const query = new URLSearchParams({ mode: definition.slug, items: itemKeys.join(',') });
  return `/drill/focus?${query.toString()}`;
}

/** What `focusHref` wrote. Anything that isn't one of this mode's items is dropped. */
export function parseFocusItems(definition: ModeDefinition, value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .filter((key) => key.startsWith(`${definition.id}:`) && key.length <= 64)
    .slice(0, 20);
}
