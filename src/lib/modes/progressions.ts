/**
 * The progression generator.
 *
 * A cadence sets the key, then four chords play; the user fills four slots
 * with Roman numerals. Each slot is scored and reviewed on its own — missing
 * the `vi` in `I–V–vi–IV` is a `vi` problem, not a problem with the whole
 * pattern.
 *
 * | Level | Palette                                  | Keys  |
 * | ----- | ---------------------------------------- | ----- |
 * | 1     | I, IV, V                                 | major |
 * | 2     | + vi                                     | major |
 * | 3     | + ii                                     | major |
 * | 4     | common pop/rock patterns (+ iii, ♭VII)   | major |
 * | 5     | minor keys: i, iv, V, VI, VII, III       | minor |
 * | 6     | borrowed chords: + iv, ♭VI, ♭VII, ♭III   | major |
 *
 * The spec's last rung — "minor keys and borrowed chords" — is split in two
 * here. Asked together, a minor-key question and a borrowed-chord question
 * would share one answer grid of fourteen numerals, half of which could never
 * be right for the key in front of you.
 *
 * Voicing goes through `voiceProgression`, the same smallest-motion voicer the
 * cadence uses, so a progression sounds like a keyboard player rather than a
 * stack of root-position triads.
 */

import type { AudioEvent } from '../audio/events';
import { INSTRUMENT_IDS, type InstrumentId } from '../audio/instruments';
import { chordSymbol } from '../theory/chords';
import { MAJOR_KEYS, MINOR_KEYS, keyLabel, type Key } from '../theory/keys';
import { noteLabel } from '../theory/notes';
import { resolveNumeral } from '../theory/romanNumerals';
import { voiceProgression, voicedNotes } from '../theory/voicing';
import { createSubRng, type Rng } from '../rng';
import { clampLevel, levelItems, unlockedIds, type LadderLevel } from './ladder';
import { buildKeyReference } from './scaleDegrees';
import { REFERENCE_INSTRUMENT, notesFitInstrument, separatorEvents } from './sound';
import {
  DEFAULT_DUE_WEIGHT,
  type AnswerChoice,
  type GeneratedSession,
  type Generator,
  type GeneratorInput,
  type Question,
  type QuestionPart,
} from './types';

/** Every numeral the ladder uses, in grid order: by root, diatonic before borrowed. */
export const PROGRESSION_NUMERALS = [
  'I',
  'i',
  'ii',
  'bIII',
  'III',
  'iii',
  'IV',
  'iv',
  'V',
  'bVI',
  'VI',
  'vi',
  'bVII',
  'VII',
] as const;

export type ProgressionNumeral = (typeof PROGRESSION_NUMERALS)[number];

export interface ProgressionLevel extends LadderLevel<ProgressionNumeral> {
  keys: readonly Key[];
  /** Level 4 asks real-world patterns rather than random walks. */
  usesPatterns: boolean;
}

export const PROGRESSION_LEVELS: readonly ProgressionLevel[] = [
  {
    level: 1,
    label: 'I–IV–V',
    detail: 'major keys',
    carried: [],
    introduces: ['I', 'V', 'IV'],
    starter: ['I', 'V'],
    keys: MAJOR_KEYS,
    usesPatterns: false,
  },
  {
    level: 2,
    label: 'Add vi',
    detail: 'major keys',
    carried: ['I', 'V', 'IV'],
    introduces: ['vi'],
    starter: ['I', 'V', 'vi'],
    keys: MAJOR_KEYS,
    usesPatterns: false,
  },
  {
    level: 3,
    label: 'Add ii',
    detail: 'major keys',
    carried: ['I', 'V', 'IV', 'vi'],
    introduces: ['ii'],
    starter: ['I', 'V', 'ii'],
    keys: MAJOR_KEYS,
    usesPatterns: false,
  },
  {
    level: 4,
    label: 'Pop and rock patterns',
    detail: 'the progressions songs actually use',
    carried: ['I', 'V', 'IV', 'vi', 'ii'],
    introduces: ['bVII', 'iii'],
    starter: ['I', 'V', 'IV', 'vi'],
    keys: MAJOR_KEYS,
    usesPatterns: true,
  },
  {
    level: 5,
    label: 'Minor keys',
    detail: 'with the major V',
    carried: [],
    introduces: ['i', 'V', 'iv', 'VI', 'VII', 'III'],
    starter: ['i', 'V', 'iv'],
    keys: MINOR_KEYS,
    usesPatterns: false,
  },
  {
    level: 6,
    label: 'Borrowed chords',
    detail: 'from the parallel minor',
    carried: ['I', 'V', 'IV', 'vi', 'ii'],
    introduces: ['bVII', 'iv', 'bVI', 'bIII'],
    starter: ['I', 'V', 'IV', 'bVII'],
    keys: MAJOR_KEYS,
    usesPatterns: false,
  },
];

export const MAX_PROGRESSION_LEVEL = PROGRESSION_LEVELS.length;

/** Real-world four-chord patterns for level 4, all in major. */
export const POP_ROCK_PATTERNS: readonly (readonly ProgressionNumeral[])[] = [
  ['I', 'V', 'vi', 'IV'],
  ['vi', 'IV', 'I', 'V'],
  ['I', 'vi', 'IV', 'V'],
  ['I', 'IV', 'vi', 'V'],
  ['ii', 'V', 'I', 'IV'],
  ['I', 'IV', 'I', 'V'],
  ['I', 'V', 'IV', 'I'],
  ['IV', 'I', 'V', 'vi'],
  ['I', 'bVII', 'IV', 'I'],
  ['I', 'IV', 'bVII', 'IV'],
  ['I', 'iii', 'IV', 'V'],
  ['I', 'iii', 'vi', 'IV'],
  ['vi', 'V', 'IV', 'V'],
];

export const NUMERAL_INFO: Record<ProgressionNumeral, { name: string; feel: string }> = {
  I: { name: 'Tonic', feel: 'Home. Everything resolves here.' },
  i: { name: 'Tonic', feel: 'Home, in minor. Dark but settled.' },
  ii: { name: 'Supertonic', feel: 'Soft and minor, leaning toward V.' },
  bIII: { name: 'Flat three', feel: 'A bold, borrowed major chord a minor third up.' },
  III: { name: 'Relative major', feel: 'The brighter side of a minor key.' },
  iii: { name: 'Mediant', feel: 'Gentle and in-between; shares two notes with I.' },
  IV: { name: 'Subdominant', feel: 'Open and lifting, moving away from home.' },
  iv: { name: 'Minor four', feel: 'IV gone wistful — a borrowed, bittersweet colour.' },
  V: { name: 'Dominant', feel: 'Tension that wants to go home.' },
  bVI: { name: 'Flat six', feel: 'Epic and dramatic, a borrowed major chord.' },
  VI: { name: 'Submediant', feel: 'Warm and major inside a minor key.' },
  vi: { name: 'Relative minor', feel: 'The sad side of a major key.' },
  bVII: { name: 'Flat seven', feel: 'Rock’s favourite borrowed chord. Big, not tense.' },
  VII: { name: 'Subtonic', feel: 'A major chord a step below home, pushing back up.' },
};

const SLOTS = 4;
const CHORD_SPACING = 1.1;
const CHORD_DURATION = 1.0;
const VELOCITY = 0.72;
/** Air between cadence and progression, so the two don't run together. */
const REFERENCE_GAP = 1.0;

export function progressionLevelSpec(level: number): ProgressionLevel {
  const spec = PROGRESSION_LEVELS[clampLevel(PROGRESSION_LEVELS, level) - 1];
  if (!spec) throw new Error(`No progression level ${level}`);
  return spec;
}

export function progressionLevelChoices(level: number): ProgressionNumeral[] {
  const items = levelItems(progressionLevelSpec(level));
  return PROGRESSION_NUMERALS.filter((numeral) => items.includes(numeral));
}

export function isProgressionNumeral(value: string): value is ProgressionNumeral {
  return (PROGRESSION_NUMERALS as readonly string[]).includes(value);
}

/** `bVII` → `♭VII`, for display. */
export function numeralLabel(numeral: string): string {
  return numeral.replace(/^b/, '♭');
}

export function progressionItemKey(numeral: ProgressionNumeral): string {
  return `progressions:${numeral}`;
}

export function buildProgressionChoices(
  level: number,
  unlocked?: readonly string[],
): AnswerChoice[] {
  return progressionLevelChoices(level).map((numeral) => ({
    id: numeral,
    label: numeralLabel(numeral),
    sublabel: NUMERAL_INFO[numeral].name,
    ...(unlocked === undefined || unlocked.includes(numeral) ? {} : { locked: true }),
  }));
}

/**
 * Four numerals from the palette: the tonic first, so the progression starts
 * at home, and no chord repeated back to back. When something is due and the
 * draw says lean, one later slot is set to it.
 */
function randomWalk(
  rng: Rng,
  palette: readonly ProgressionNumeral[],
  tonic: ProgressionNumeral,
  dueNumerals: readonly ProgressionNumeral[],
  weight: number,
): ProgressionNumeral[] {
  const out: ProgressionNumeral[] = [palette.includes(tonic) ? tonic : rng.pick(palette)];
  while (out.length < SLOTS) {
    const previous = out[out.length - 1];
    const options = palette.filter((numeral) => numeral !== previous);
    out.push(rng.pick(options.length > 0 ? options : palette));
  }

  const lean = rng.bool(weight);
  const slot = rng.int(1, SLOTS);
  if (lean && dueNumerals.length > 0) {
    const due = rng.pick(dueNumerals);
    if (out[slot - 1] !== due && out[slot + 1] !== due) out[slot] = due;
  }
  return out;
}

/** A pattern made only of unlocked numerals, preferring ones with a due numeral. */
function pickPattern(
  rng: Rng,
  palette: readonly ProgressionNumeral[],
  dueNumerals: readonly ProgressionNumeral[],
  weight: number,
): ProgressionNumeral[] | null {
  const playable = POP_ROCK_PATTERNS.filter((pattern) =>
    pattern.every((numeral) => palette.includes(numeral)),
  );
  if (playable.length === 0) return null;
  const lean = rng.bool(weight);
  const withDue = playable.filter((pattern) =>
    pattern.some((numeral) => dueNumerals.includes(numeral)),
  );
  return [...rng.pick(lean && withDue.length > 0 ? withDue : playable)];
}

/** Instruments that can hold every note of the voiced progression. */
function progressionInstrument(
  rng: Rng,
  allowed: readonly InstrumentId[],
  notes: readonly string[],
): InstrumentId {
  const fits = (list: readonly InstrumentId[]) =>
    list.filter((id) => notesFitInstrument(notes, id));
  const preferred = fits(allowed);
  const candidates = preferred.length > 0 ? preferred : fits(INSTRUMENT_IDS);
  return candidates.length > 0 ? rng.pick(candidates) : REFERENCE_INSTRUMENT;
}

export const progressionsGenerator: Generator = {
  mode: 'progressions',
  maxLevel: MAX_PROGRESSION_LEVEL,

  levelLabel(level: number): string {
    return progressionLevelSpec(level).label;
  },

  generate(input: GeneratorInput): GeneratedSession {
    const { seed, count, settings } = input;
    const spec = progressionLevelSpec(input.level);
    const level = spec.level;

    const all = progressionLevelChoices(level);
    const unlocked = settings.unlockedChoiceIds;
    const palette = unlocked ? all.filter((numeral) => unlocked.includes(numeral)) : all;
    if (palette.length === 0) throw new Error(`Progression level ${level} has nothing unlocked`);

    const due = new Set(input.dueItemKeys ?? []);
    const dueNumerals = palette.filter((numeral) => due.has(progressionItemKey(numeral)));
    const weight = input.dueWeight ?? DEFAULT_DUE_WEIGHT;
    const choices = buildProgressionChoices(level, unlocked);
    const tonic: ProgressionNumeral = spec.keys[0]?.mode === 'minor' ? 'i' : 'I';
    const questions: Question[] = [];

    for (let index = 0; index < count; index += 1) {
      const rng = createSubRng(seed, `q${index}`);

      const keyPool = settings.fixedKey ? [settings.fixedKey] : (settings.keys ?? spec.keys);
      const key = rng.pick(keyPool);

      const numerals =
        (spec.usesPatterns ? pickPattern(rng, palette, dueNumerals, weight) : null) ??
        randomWalk(rng, palette, tonic, dueNumerals, weight);

      const resolved = numerals.map((numeral) => resolveNumeral(key, numeral));
      const voiced = voiceProgression(resolved, { bassOctave: 3, windowLow: 'D4' });
      const instrument = settings.fixedInstrument
        ? settings.fixedInstrument
        : progressionInstrument(rng, settings.instruments, voicedNotes(voiced));

      const chordAt = (position: number, time: number): AudioEvent => ({
        kind: 'chord',
        notes: voiced[position]?.notes ?? [],
        duration: CHORD_DURATION,
        time,
        velocity: VELOCITY,
        instrument,
      });

      const times = numerals.map((_, position) => position * CHORD_SPACING);
      const audio = numerals.map((_, position) => chordAt(position, times[position] ?? 0));

      const parts: QuestionPart[] = numerals.map((numeral, position) => ({
        correctChoiceId: numeral,
        itemKey: progressionItemKey(numeral),
        audio: [chordAt(position, 0)],
        time: times[position] ?? 0,
      }));

      const symbols = resolved.map((chord) => noteLabel(chordSymbol(chord.root, chord.quality)));

      questions.push({
        id: `q${index}`,
        mode: 'progressions',
        level,
        promptText: 'Name each chord by its Roman numeral.',
        audio,
        reference: buildKeyReference(key),
        referenceGap: REFERENCE_GAP,
        autoPlayReference: true,
        separator: separatorEvents(settings.separator),
        feedbackAudio: audio,
        feedbackPartTimes: times,
        revealText: `${keyLabel(key)}: ${symbols.join(' – ')}`,
        choices,
        correctChoiceId: numerals.join(' '),
        itemKey: `progressions:${numerals.join('-')}`,
        parts,
        voicing: { instrument, key, octave: 3 },
      });
    }

    return { mode: 'progressions', level, seed, questions };
  },
};

export function progressionUnlockedChoiceIds(
  level: number,
  unlockedChoices: number | undefined,
  carriedForward: boolean,
): string[] {
  return unlockedIds(progressionLevelSpec(level), unlockedChoices, carriedForward);
}
