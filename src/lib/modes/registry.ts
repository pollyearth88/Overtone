/**
 * Everything the generic drill, the Learn ladder, Home's skills and Practice
 * need to know about a mode, in one place.
 *
 * The spec asks for the drill screen to be generalised "so each mode just
 * supplies its generator, answer layout and feedback text". This is that
 * supply: a `ModeDefinition` per entry in `MODE_IDS`. Nothing outside this file
 * switches on a mode id to decide behaviour.
 *
 * Self-graded modes (`chord-flashcards`) are deliberately absent — they have no
 * generator and no ladder, and must never reach mixed review.
 */

import { getInstrument } from '../audio/instruments';
import { DEFAULT_SESSION_LENGTH, type SessionLength } from '../learning/mastery';
import { DEGREE_FEEL, degreeLabel, isDegree, noteToDegree, solfege } from '../theory/degrees';
import { keyLabel } from '../theory/keys';
import { INTERVAL_LABELS, isIntervalId } from '../theory/intervals';
import { carriesForward, starterCount, levelItems, type LadderLevel } from './ladder';
import {
  CHORD_CHOICE_INFO,
  CHORD_LEVELS,
  chordLevelSpec,
  chordUnlockedChoiceIds,
  chordsGenerator,
  isChordChoiceId,
} from './chords';
import {
  DICTATION_LEVELS,
  dictationGenerator,
  dictationLevelSpec,
  dictationUnlockedChoiceIds,
} from './dictation';
import {
  NUMERAL_INFO,
  PROGRESSION_LEVELS,
  isProgressionNumeral,
  numeralLabel,
  progressionLevelSpec,
  progressionUnlockedChoiceIds,
  progressionsGenerator,
} from './progressions';
import {
  INTERVAL_FEEL,
  INTERVAL_LEVELS,
  intervalLevelSpec,
  intervalUnlockedChoiceIds,
  intervalsGenerator,
} from './intervals';
import {
  SCALE_DEGREE_LEVELS,
  carriesForwardInto,
  levelChoiceCount,
  levelStarterCount,
  scaleDegreesGenerator,
  unlockedChoiceIds,
} from './scaleDegrees';
import { MODE_IDS, type Generator, type ModeId, type Question } from './types';

export interface ChoiceDescription {
  /** Primary text, e.g. `♭3` or `M6`. */
  label: string;
  /** Secondary, e.g. `Me` or `Major 6th`. */
  sublabel?: string;
  /** One line on how it sounds. */
  feel?: string;
}

export interface LevelSummary {
  level: number;
  label: string;
  detail: string;
  choiceCount: number;
}

export type ShortcutScheme = 'degrees' | 'index';

export interface ModeDefinition {
  id: ModeId;
  /** Display name. */
  name: string;
  /** URL segment under `/drill/`. */
  slug: string;
  generator: Generator;
  levels: readonly LevelSummary[];
  /** Questions per session. Every mode aims at about five minutes of practice. */
  sessionLength: SessionLength;
  /** Total choices a level has — what the adaptive rule counts up to. */
  levelChoiceCount(level: number): number;
  carriesForward(level: number, masteredLevels: readonly number[]): boolean;
  starterCount(level: number, carriedForward: boolean): number;
  unlockedChoiceIds(
    level: number,
    unlockedChoices: number | undefined,
    carriedForward: boolean,
  ): string[];
  /** How an answer id reads in feedback and summaries. */
  describe(choiceId: string): ChoiceDescription;
  /** The usual question, shown while a drill is starting. A level can ask another. */
  prompt: string;
  /** The reference button's text, or `null` when the mode has no reference. */
  referenceLabel: string | null;
  /** What the reference is, for the keyboard hint: `cadence`, `root`. */
  referenceNoun: string | null;
  /** What the replay button plays, for the keyboard hint: `note`, `interval`. */
  questionNoun: string;
  /** For multi-part questions, what one part is called: `Chord`, `Note`. */
  partName?: string;
  /** Accessible name for the big round play button. */
  replayLabel: string;
  shortcuts: ShortcutScheme;
  /** Whether answers can be entered on the piano or fretboard. */
  instrumentInput: boolean;
  /** Context chips above the question. */
  chips(question: Question): string[];
  /** The answer id a played note means, for instrument input. */
  choiceForNote?(question: Question, note: string): string | null;
  /** Listen mode exists for this mode. */
  hasListen: boolean;
}

function fromLadder(levels: readonly LadderLevel[]): LevelSummary[] {
  return levels.map((spec) => ({
    level: spec.level,
    label: spec.label,
    detail: spec.detail,
    choiceCount: levelItems(spec).length,
  }));
}

function describeDegree(id: string): ChoiceDescription {
  if (!isDegree(id)) return { label: id };
  return { label: degreeLabel(id), sublabel: solfege(id), feel: DEGREE_FEEL[id] };
}

const scaleDegrees: ModeDefinition = {
  id: 'scaleDegrees',
  name: 'Scale degrees',
  prompt: 'Which scale degree is that?',
  slug: 'scale-degrees',
  generator: scaleDegreesGenerator,
  levels: SCALE_DEGREE_LEVELS.map((spec) => ({
    level: spec.level,
    label: spec.label,
    detail: [
      spec.keys[0]?.mode === 'minor' ? 'minor keys' : 'major keys',
      spec.octaveSpan === 2 ? 'two octaves' : null,
      spec.replayCadence ? null : 'no cadence replay',
    ]
      .filter(Boolean)
      .join(' · '),
    choiceCount: levelChoiceCount(spec.level),
  })),
  sessionLength: DEFAULT_SESSION_LENGTH,
  levelChoiceCount,
  carriesForward: carriesForwardInto,
  starterCount: levelStarterCount,
  unlockedChoiceIds,
  describe: describeDegree,
  referenceLabel: 'Replay cadence',
  referenceNoun: 'cadence',
  questionNoun: 'note',
  replayLabel: 'Replay the note',
  shortcuts: 'degrees',
  instrumentInput: true,
  chips: (question) => [
    keyLabel(question.voicing.key),
    getInstrument(question.voicing.instrument).label,
  ],
  choiceForNote: (question, note) => noteToDegree(question.voicing.key, note),
  hasListen: true,
};

const intervals: ModeDefinition = {
  id: 'intervals',
  name: 'Intervals',
  prompt: 'Which interval is that?',
  slug: 'intervals',
  generator: intervalsGenerator,
  levels: fromLadder(INTERVAL_LEVELS),
  sessionLength: DEFAULT_SESSION_LENGTH,
  levelChoiceCount: (level) => levelItems(intervalLevelSpec(level)).length,
  carriesForward,
  starterCount: (level, carried) => starterCount(intervalLevelSpec(level), carried),
  unlockedChoiceIds: intervalUnlockedChoiceIds,
  describe: (id) =>
    isIntervalId(id)
      ? { label: id, sublabel: INTERVAL_LABELS[id], feel: INTERVAL_FEEL[id] }
      : { label: id },
  referenceLabel: null,
  referenceNoun: null,
  questionNoun: 'interval',
  replayLabel: 'Replay the interval',
  shortcuts: 'index',
  instrumentInput: false,
  chips: (question) => [getInstrument(question.voicing.instrument).label],
  hasListen: false,
};

const chords: ModeDefinition = {
  id: 'chords',
  name: 'Chords',
  prompt: 'What kind of chord is that?',
  slug: 'chords',
  generator: chordsGenerator,
  levels: fromLadder(CHORD_LEVELS),
  sessionLength: DEFAULT_SESSION_LENGTH,
  levelChoiceCount: (level) => levelItems(chordLevelSpec(level)).length,
  carriesForward,
  starterCount: (level, carried) => starterCount(chordLevelSpec(level), carried),
  unlockedChoiceIds: chordUnlockedChoiceIds,
  describe: (id) =>
    isChordChoiceId(id)
      ? {
          label: CHORD_CHOICE_INFO[id].label,
          sublabel: CHORD_CHOICE_INFO[id].name,
          feel: CHORD_CHOICE_INFO[id].feel,
        }
      : { label: id },
  referenceLabel: 'Play root',
  referenceNoun: 'root',
  questionNoun: 'chord',
  replayLabel: 'Replay the chord',
  shortcuts: 'index',
  instrumentInput: false,
  chips: (question) => [getInstrument(question.voicing.instrument).label],
  hasListen: false,
};

const progressions: ModeDefinition = {
  id: 'progressions',
  name: 'Progressions',
  prompt: 'Name each chord by its Roman numeral.',
  slug: 'progressions',
  generator: progressionsGenerator,
  levels: fromLadder(PROGRESSION_LEVELS),
  // Four scored chords and ~8s of audio per question, so ~21s each. Both
  // lengths still give more than the 20 scored answers the adaptive rule needs.
  sessionLength: { practice: 12, test: 10 },
  levelChoiceCount: (level) => levelItems(progressionLevelSpec(level)).length,
  carriesForward,
  starterCount: (level, carried) => starterCount(progressionLevelSpec(level), carried),
  unlockedChoiceIds: progressionUnlockedChoiceIds,
  describe: (id) =>
    isProgressionNumeral(id)
      ? { label: numeralLabel(id), sublabel: NUMERAL_INFO[id].name, feel: NUMERAL_INFO[id].feel }
      : { label: id },
  referenceLabel: 'Replay cadence',
  referenceNoun: 'cadence',
  questionNoun: 'progression',
  partName: 'Chord',
  replayLabel: 'Replay the progression',
  shortcuts: 'index',
  instrumentInput: false,
  chips: (question) => [
    keyLabel(question.voicing.key),
    getInstrument(question.voicing.instrument).label,
  ],
  hasListen: false,
};

const dictation: ModeDefinition = {
  id: 'dictation',
  name: 'Melodic dictation',
  prompt: 'Enter the notes by degree.',
  slug: 'dictation',
  generator: dictationGenerator,
  levels: fromLadder(DICTATION_LEVELS),
  // Three to five scored notes and ~6s of audio per question, so ~18s each.
  sessionLength: { practice: 15, test: 10 },
  levelChoiceCount: (level) => levelItems(dictationLevelSpec(level)).length,
  carriesForward,
  starterCount: (level, carried) => starterCount(dictationLevelSpec(level), carried),
  unlockedChoiceIds: dictationUnlockedChoiceIds,
  describe: describeDegree,
  referenceLabel: 'Replay cadence',
  referenceNoun: 'cadence',
  questionNoun: 'melody',
  partName: 'Note',
  replayLabel: 'Replay the melody',
  shortcuts: 'degrees',
  instrumentInput: true,
  chips: (question) => [
    keyLabel(question.voicing.key),
    getInstrument(question.voicing.instrument).label,
  ],
  choiceForNote: (question, note) => noteToDegree(question.voicing.key, note),
  hasListen: false,
};

const MODES: Record<ModeId, ModeDefinition> = {
  scaleDegrees,
  intervals,
  chords,
  progressions,
  dictation,
};

/** Modes that are built, in `MODE_IDS` order. */
export function availableModes(): ModeDefinition[] {
  return MODE_IDS.flatMap((id) => {
    const mode = MODES[id];
    return mode ? [mode] : [];
  });
}

export function getMode(id: ModeId): ModeDefinition {
  const mode = MODES[id];
  if (!mode) throw new Error(`Mode ${id} is not built yet`);
  return mode;
}

export function hasMode(id: ModeId): boolean {
  return MODES[id] !== undefined;
}

export function modeBySlug(slug: string): ModeDefinition | null {
  return availableModes().find((mode) => mode.slug === slug) ?? null;
}

/** Clamps a `?level=` value onto a mode's ladder. */
export function parseModeLevel(mode: ModeDefinition, value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.min(mode.generator.maxLevel, Math.trunc(parsed)));
}

/** The mode an `itemKey` belongs to — every key is `mode:…`. */
export function modeOfItemKey(itemKey: string): ModeDefinition | null {
  const prefix = itemKey.split(':')[0] ?? '';
  return (MODE_IDS as readonly string[]).includes(prefix)
    ? (MODES[prefix as ModeId] ?? null)
    : null;
}

/** The answer id an `itemKey` names: the segment after the mode. */
export function choiceIdOfItemKey(itemKey: string): string {
  return itemKey.split(':')[1] ?? itemKey;
}

/** Describes an item from its key alone — for summaries that mix modes. */
export function describeItem(itemKey: string, choiceId?: string): ChoiceDescription {
  const mode = modeOfItemKey(itemKey);
  const id = choiceId ?? choiceIdOfItemKey(itemKey);
  return mode ? mode.describe(id) : { label: id };
}
