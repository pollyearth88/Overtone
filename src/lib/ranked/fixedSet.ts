/**
 * A fixed set: the same questions for everybody who plays it. The daily
 * challenge is one and so is every friend challenge.
 *
 * `fixedQuestions` is the one place a set becomes questions. The screen and the
 * scoring routes both call it, which is what makes "graded on the server" mean
 * the questions the user actually heard. Nothing user-specific may reach it:
 * not their instruments, not what they have unlocked.
 */

import type { InstrumentId } from '../audio/instruments';
import { getMode } from '../modes/registry';
import type { ModeId, Question } from '../modes/types';

export const FIXED_SET_LENGTH = 10;

/**
 * Written out rather than `INSTRUMENT_IDS`, so adding an instrument to the app
 * is a deliberate change to every fixed set too.
 */
export const FIXED_SET_INSTRUMENTS: readonly InstrumentId[] = [
  'piano',
  'guitar-acoustic',
  'guitar-electric',
  'cello',
  'flute',
];

export interface FixedSet {
  mode: ModeId;
  level: number;
  seed: string;
  questionCount: number;
}

export type FixedSetKind = 'daily' | 'challenge';

export function fixedQuestions(set: FixedSet, kind: FixedSetKind): Question[] {
  return getMode(set.mode).generator.generate({
    seed: set.seed,
    level: set.level,
    count: set.questionCount,
    kind,
    settings: { instruments: FIXED_SET_INSTRUMENTS },
  }).questions;
}
