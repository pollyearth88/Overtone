/**
 * "Where is the user in this mode" — the numbers Learn, Home and Practice all
 * show, computed once from stored progress so the three screens can't disagree.
 */

import type { DataStore, SkillProgress } from '../data/types';
import { ADAPTIVE_WINDOW, adaptiveReadiness } from '../learning/adaptive';
import { levelProgress } from '../learning/mastery';
import { isLevelMastered, newSkillProgress } from '../learning/progress';
import { availableModes, type ModeDefinition } from './registry';
import type { ModeId } from './types';

export interface SkillView {
  mode: ModeId;
  name: string;
  slug: string;
  progress: SkillProgress;
  /** False when nothing has been stored for this mode yet. */
  started: boolean;
  level: number;
  levelLabel: string;
  totalChoices: number;
  /** Choices this level opened with that were carried in from the one below. */
  carriedCount: number;
  /** 0-100, the bar on Home and Learn. */
  percent: number;
  mastered: boolean;
  /** Practice has done its part and only the level test is left. The bar waits at 70% here. */
  testLeft: boolean;
  /** Spaced-review items currently due. */
  dueItemKeys: string[];
}

export async function loadSkillView(
  store: DataStore,
  definition: ModeDefinition,
): Promise<SkillView> {
  const stored = await store.getSkillProgress(definition.id);
  const progress = stored ?? newSkillProgress(definition.id);
  const level = Math.min(progress.level, definition.generator.maxLevel);

  const [recent, dueItemKeys] = await Promise.all([
    store.getRecentAnswers({
      mode: definition.id,
      level,
      since: progress.choicesUnlockedAt,
      limit: ADAPTIVE_WINDOW,
    }),
    store.getDueItemKeys(definition.id),
  ]);

  const totalChoices = definition.levelChoiceCount(level);
  const carriedForward = definition.carriesForward(level, progress.masteredLevels);
  const starterChoices = definition.starterCount(level, carriedForward);
  const mastered = isLevelMastered(progress, level);

  // A level that opens with every answer has none to earn, and would read 70%
  // before the first question. There, how practice is going fills the bar instead.
  const nothingToEarn = starterChoices >= totalChoices;
  const readiness = adaptiveReadiness({
    // getRecentAnswers is newest-first; the window wants chronological.
    answers: [...recent].reverse(),
    unlockedChoices: progress.unlockedChoices,
    totalChoices: nothingToEarn ? progress.unlockedChoices + 1 : totalChoices,
  });
  const percent =
    nothingToEarn && !mastered
      ? Math.round(readiness * 70)
      : levelProgress({
          unlockedChoices: progress.unlockedChoices,
          totalChoices,
          starterChoices,
          readiness,
          mastered,
        });

  return {
    mode: definition.id,
    name: definition.name,
    slug: definition.slug,
    progress,
    started: stored !== null,
    level,
    levelLabel: definition.generator.levelLabel(level),
    totalChoices,
    carriedCount: level > 1 && carriedForward ? Math.max(0, starterChoices - 1) : 0,
    percent,
    mastered,
    testLeft: !mastered && percent >= 70,
    dueItemKeys,
  };
}

export async function loadAllSkillViews(store: DataStore): Promise<SkillView[]> {
  return Promise.all(availableModes().map((definition) => loadSkillView(store, definition)));
}
