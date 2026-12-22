/**
 * The question generator contract — the second of the three interfaces the spec
 * keeps swappable.
 *
 * A generator is a **pure function of its input**: `{ seed, level, settings }`
 * in, `Question[]` out, no clock and no `Math.random()`. That is what makes the
 * daily challenge work (everyone gets the same questions from the same seed),
 * what makes async head-to-head work (replay the creator's seed), and what
 * makes any of it testable.
 *
 * Every mode in the spec — scale degrees, intervals, chords, progressions,
 * dictation — implements this one interface, so the drill screen in Phase 3
 * never has to know which mode it is running.
 */

import type { AudioEvent } from '../audio/events';
import type { InstrumentId } from '../audio/instruments';
import type { Key } from '../theory/keys';

export const MODE_IDS = [
  'scaleDegrees',
  'intervals',
  'chords',
  'progressions',
  'dictation',
] as const;

export type ModeId = (typeof MODE_IDS)[number];

/**
 * Modes that store sessions and answers but have no generator, no level
 * ladder and no skill progress. Kept out of `MODE_IDS` because everything that
 * iterates "every mode" — the Learn ladder, Home's skills, mixed review — means
 * the ear-training modes.
 *
 * `chord-flashcards` is **self-graded**: the user plays a triad on their own
 * instrument and says whether they got it. Nothing checks the answer, so its
 * results must never reach a leaderboard, the daily challenge or a friend
 * challenge. The database enforces the last two (see the `chord_flashcards`
 * migrations); `isRankedMode` is what Phase 6/7 code should filter with.
 */
export const SELF_GRADED_MODE_IDS = ['chord-flashcards'] as const;

export type SelfGradedModeId = (typeof SELF_GRADED_MODE_IDS)[number];

/** Every mode the data layer can hold. Mirrors the `mode_id` enum in Postgres. */
export const RECORDED_MODE_IDS = [...MODE_IDS, ...SELF_GRADED_MODE_IDS] as const;

export type RecordedModeId = (typeof RECORDED_MODE_IDS)[number];

/** False for self-graded modes, whose scores are the user's own word. */
export function isRankedMode(mode: RecordedModeId): mode is ModeId {
  return (MODE_IDS as readonly string[]).includes(mode);
}

/** What a session is for. Tests show no feedback and gate the next level. */
export type SessionKind = 'practice' | 'test' | 'daily' | 'challenge' | 'placement' | 'listen';

/**
 * How questions are separated. The spec's "vary the sound" rule: play a short
 * noise or a silence between questions so the previous note can't be used as a
 * pitch reference.
 */
export type SeparatorKind = 'noise' | 'silence';

export const SEPARATOR_SILENCE_MS = 1500;
export const SEPARATOR_NOISE_MS = 400;

/**
 * User- and level-controlled knobs. A generator must behave sensibly when given
 * only the required fields.
 */
export interface GeneratorSettings {
  /** Instruments the drill may use. Rotated per question. */
  instruments: readonly InstrumentId[];
  /** Keys the drill may use. Defaults to the mode's own choice when omitted. */
  keys?: readonly Key[];
  /** Noise or silence between questions. */
  separator?: SeparatorKind;
  /**
   * Whether the key reference (the cadence) plays before every question. This
   * is the *user's* preference; a level may still override it to off, since
   * "no cadence replay" is itself a rung on the scale-degree ladder.
   */
  playReference?: boolean;
  /**
   * Which answer choices the user has earned, by `AnswerChoice.id`. Omitted
   * means "all of them" — which is what a level test, the daily challenge and
   * `/dev/sound` want.
   *
   * An explicit list rather than a count, because what a given amount of
   * progress unlocks depends on the level and on whether the user earned their
   * way in; working that out is the mode's job, not the generator's caller's.
   */
  unlockedChoiceIds?: readonly string[];
  /** Fix the instrument instead of rotating. Used by `/dev/sound` and Listen mode. */
  fixedInstrument?: InstrumentId;
  /** Fix the key instead of rotating. */
  fixedKey?: Key;
}

export interface GeneratorInput {
  seed: number | string;
  /** 1-based, matching the spec's level ladders. */
  level: number;
  /** How many questions to generate. */
  count: number;
  settings: GeneratorSettings;
  kind?: SessionKind;
  /**
   * `itemKey`s that spaced review says are due. A generator should favour these
   * when it can, so missed items come back sooner.
   */
  dueItemKeys?: readonly string[];
  /**
   * How hard to lean on `dueItemKeys`, 0-1. Defaults to 0.6 — due items come
   * back, but a session that only asks your worst items is demoralising.
   * Mixed review raises it, because pulling due items is its whole job.
   */
  dueWeight?: number;
}

/** The default for `GeneratorInput.dueWeight`. */
export const DEFAULT_DUE_WEIGHT = 0.6;

/**
 * One scored slot of a multi-part question: a chord of a progression, a note
 * of a dictated melody. Every part shares the question's `choices`.
 */
export interface QuestionPart {
  correctChoiceId: string;
  /** Spaced-review key for this part alone, e.g. `progressions:vi`. */
  itemKey: string;
  /** This part on its own, for "replay just this one". */
  audio: readonly AudioEvent[];
  /** Seconds from the start of `Question.audio` at which this part sounds. */
  time: number;
  /** The pitch, for parts that are single notes — lets an on-screen instrument show it. */
  note?: string;
}

export interface AnswerChoice {
  /** Stable id, compared against `Question.correctChoiceId`. */
  id: string;
  /** Primary text, e.g. `3`. */
  label: string;
  /** Secondary text under it, e.g. the solfège `Mi`. */
  sublabel?: string;
  /**
   * Shown but not yet available at this level. The drill dims these — the spec's
   * adaptive-choices rule grows the set as the user masters it.
   */
  locked?: boolean;
}

/**
 * What was rolled for a question. Stored alongside the answer, because the spec
 * records instrument and octave for every answer.
 */
export interface QuestionVoicing {
  instrument: InstrumentId;
  key: Key;
  /** Octave of the tonic (or of the chord root, for chord modes). */
  octave: number;
}

export interface Question {
  /** Unique within its session. */
  id: string;
  mode: ModeId;
  level: number;
  /** The question, e.g. "Which scale degree is that?" */
  promptText: string;
  /** The sound being tested. */
  audio: readonly AudioEvent[];
  /**
   * The cadence, tonic or chord root that frames the question.
   *
   * Populated whenever the mode has a reference, even when it will not be
   * played automatically — the drill's "Replay cadence" button needs something
   * to play, and a level that withholds the cadence is withholding it from the
   * *automatic* playback, not from a user who asks. Empty for modes with no
   * reference at all (intervals: the first note *is* the reference).
   */
  reference: readonly AudioEvent[];
  /**
   * Minimum seconds between the reference and the question when both play.
   * The user's cadence-gap setting applies on top; a progression needs more
   * air than that so it doesn't sound like the cadence continuing.
   */
  referenceGap?: number;
  /**
   * Whether the drill should play `reference` before the question without being
   * asked. False on levels that exist to take the cadence away.
   */
  autoPlayReference: boolean;
  /** Played after this question, before the next. */
  separator: readonly AudioEvent[];
  /** Replayed on answering — the target next to its reference. */
  feedbackAudio: readonly AudioEvent[];
  /**
   * For multi-part questions: seconds into `feedbackAudio` at which each part
   * sounds, so the drill can light each slot in time with the replay.
   */
  feedbackPartTimes?: readonly number[];
  /**
   * What was actually played, spelled out for the feedback bar: `C4 → G4`,
   * `E♭m — E♭ G♭ B♭`. Optional; scale degrees have nothing to add.
   */
  revealText?: string;
  /**
   * Present for questions answered in several slots. When set, the question
   * is right only if every part is, and each part is recorded and reviewed on
   * its own — the spec's "score each slot".
   */
  parts?: readonly QuestionPart[];
  choices: readonly AnswerChoice[];
  /** For multi-part questions, the part ids joined with spaces. */
  correctChoiceId: string;
  /**
   * Spaced-review key. Identifies *what was tested*, not this particular
   * question — so it is stable across keys, octaves and instruments. Two
   * questions asking about degree `b3` share an `itemKey` and therefore a
   * Leitner box.
   */
  itemKey: string;
  voicing: QuestionVoicing;
}

export interface GeneratedSession {
  mode: ModeId;
  level: number;
  /** The seed as given, so it can be stored and replayed. */
  seed: number | string;
  questions: Question[];
}

export interface Generator {
  mode: ModeId;
  /** Highest level on this mode's ladder. */
  maxLevel: number;
  /** A one-line description of what a level drills, for the Learn tab. */
  levelLabel(level: number): string;
  generate(input: GeneratorInput): GeneratedSession;
}

/** Narrowing helper for ids coming from storage or a URL. */
export function isModeId(value: string): value is ModeId {
  return (MODE_IDS as readonly string[]).includes(value);
}
