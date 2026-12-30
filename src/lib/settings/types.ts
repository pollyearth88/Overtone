/**
 * The user's drill preferences — the four knobs Phase 3 hard-coded in
 * `DEFAULT_DRILL_SETTINGS`, now owned by the Settings page.
 *
 * Stored in two places, on purpose:
 *
 *   * `localStorage`, always. Settings have to be readable synchronously
 *     before the first drill question is generated, and they have to work
 *     signed-out and offline.
 *   * `profiles.settings` (jsonb), when signed in, so a second device agrees.
 *
 * `parseUserSettings` is therefore deliberately forgiving: the jsonb column
 * accepts any object, an older client may have written a shape this one does
 * not know, and a user can edit localStorage. Anything unrecognised falls back
 * to its default rather than breaking the drill.
 */

import { INSTRUMENT_IDS, type InstrumentId } from '../audio/instruments';

/** What the piano and fretboard print on each key or fret. */
export const INSTRUMENT_LABEL_MODES = ['degrees', 'solfege', 'notes', 'none'] as const;
export type InstrumentLabelMode = (typeof INSTRUMENT_LABEL_MODES)[number];

/** How scale-degree and dictation answers are entered. */
export const ANSWER_INPUTS = ['buttons', 'piano', 'fretboard'] as const;
export type AnswerInput = (typeof ANSWER_INPUTS)[number];

/** What the user plays. Asked once at onboarding. */
export const PLAYED_INSTRUMENTS = [
  'piano',
  'guitar',
  'strings',
  'winds',
  'voice',
  'other',
] as const;
export type PlayedInstrument = (typeof PLAYED_INSTRUMENTS)[number];

/** Roughly how much ear training they have done. Sets where placement starts. */
export const EXPERIENCES = ['beginner', 'some', 'experienced'] as const;
export type Experience = (typeof EXPERIENCES)[number];

export interface UserSettings {
  /** `null` until onboarding asks (or for good, if it was skipped). */
  plays: PlayedInstrument | null;
  experience: Experience | null;
  /**
   * Instruments the drill may rotate through. A *preference*, not a
   * constraint — `rollVoicing` substitutes a wider instrument when none of
   * these can reach the question, rather than failing the session.
   */
  instruments: readonly InstrumentId[];
  /** Advance automatically after a correct answer. */
  autoAdvance: boolean;
  /** How long correct feedback is held before advancing, in ms. */
  autoAdvanceMs: number;
  /** Silence between the cadence ending and the target note, in ms. */
  cadenceGapMs: number;
  /** Labels on the on-screen piano and fretboard. */
  instrumentLabels: InstrumentLabelMode;
  /** Buttons, piano or fretboard, for the modes that allow an instrument. */
  answerInput: AnswerInput;
  /** A small buzz on answering, where the device can. */
  haptics: boolean;
}

/**
 * Both timings were set by ear in Phase 3 and are left where they were found.
 * The ranges below are what the Settings sliders offer.
 */
export const AUTO_ADVANCE_MS_RANGE = { min: 600, max: 3000, step: 100 } as const;
export const CADENCE_GAP_MS_RANGE = { min: 200, max: 1500, step: 50 } as const;

export const DEFAULT_USER_SETTINGS: UserSettings = {
  plays: null,
  experience: null,
  instruments: INSTRUMENT_IDS,
  autoAdvance: true,
  autoAdvanceMs: 1400,
  cadenceGapMs: 550,
  instrumentLabels: 'degrees',
  answerInput: 'buttons',
  haptics: true,
};

function oneOf<T extends string, F extends T | null>(
  options: readonly T[],
  value: unknown,
  fallback: F,
): T | F {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function clamp(value: number, { min, max }: { min: number; max: number }): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

function isInstrumentId(value: unknown): value is InstrumentId {
  return typeof value === 'string' && (INSTRUMENT_IDS as readonly string[]).includes(value);
}

/**
 * Coerce anything into valid settings.
 *
 * The one rule with teeth: an empty instrument list is replaced by the full
 * one. A drill with no instruments cannot generate a question at all, so
 * "unchecked everything" has to mean "no preference" rather than a session
 * that fails to start. The Settings UI also refuses to uncheck the last one,
 * but a stale localStorage value or another device's write could still get
 * here.
 */
export function parseUserSettings(raw: unknown): UserSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_USER_SETTINGS;
  }

  const input = raw as Record<string, unknown>;

  const instruments = Array.isArray(input.instruments)
    ? input.instruments.filter(isInstrumentId)
    : [];

  return {
    plays: oneOf(PLAYED_INSTRUMENTS, input.plays, null),
    experience: oneOf(EXPERIENCES, input.experience, null),
    instruments: instruments.length > 0 ? instruments : DEFAULT_USER_SETTINGS.instruments,
    autoAdvance:
      typeof input.autoAdvance === 'boolean'
        ? input.autoAdvance
        : DEFAULT_USER_SETTINGS.autoAdvance,
    autoAdvanceMs:
      typeof input.autoAdvanceMs === 'number' && Number.isFinite(input.autoAdvanceMs)
        ? clamp(input.autoAdvanceMs, AUTO_ADVANCE_MS_RANGE)
        : DEFAULT_USER_SETTINGS.autoAdvanceMs,
    cadenceGapMs:
      typeof input.cadenceGapMs === 'number' && Number.isFinite(input.cadenceGapMs)
        ? clamp(input.cadenceGapMs, CADENCE_GAP_MS_RANGE)
        : DEFAULT_USER_SETTINGS.cadenceGapMs,
    instrumentLabels: oneOf(
      INSTRUMENT_LABEL_MODES,
      input.instrumentLabels,
      DEFAULT_USER_SETTINGS.instrumentLabels,
    ),
    answerInput: oneOf(ANSWER_INPUTS, input.answerInput, DEFAULT_USER_SETTINGS.answerInput),
    haptics: typeof input.haptics === 'boolean' ? input.haptics : DEFAULT_USER_SETTINGS.haptics,
  };
}

/**
 * Settings as a plain JSON object, for the `profiles.settings` column.
 * `instruments` is readonly in the type and has to be copied, or the jsonb
 * round-trip would share the frozen default array.
 */
export function serialiseUserSettings(settings: UserSettings): {
  plays: PlayedInstrument | null;
  experience: Experience | null;
  instruments: string[];
  autoAdvance: boolean;
  autoAdvanceMs: number;
  cadenceGapMs: number;
  instrumentLabels: InstrumentLabelMode;
  answerInput: AnswerInput;
  haptics: boolean;
} {
  return {
    plays: settings.plays,
    experience: settings.experience,
    instruments: [...settings.instruments],
    autoAdvance: settings.autoAdvance,
    autoAdvanceMs: settings.autoAdvanceMs,
    cadenceGapMs: settings.cadenceGapMs,
    instrumentLabels: settings.instrumentLabels,
    answerInput: settings.answerInput,
    haptics: settings.haptics,
  };
}

/** Value equality, so a no-op save does not churn the database. */
export function sameUserSettings(a: UserSettings, b: UserSettings): boolean {
  return (
    a.plays === b.plays &&
    a.experience === b.experience &&
    a.autoAdvance === b.autoAdvance &&
    a.autoAdvanceMs === b.autoAdvanceMs &&
    a.cadenceGapMs === b.cadenceGapMs &&
    a.instrumentLabels === b.instrumentLabels &&
    a.answerInput === b.answerInput &&
    a.haptics === b.haptics &&
    a.instruments.length === b.instruments.length &&
    a.instruments.every((id) => b.instruments.includes(id))
  );
}
