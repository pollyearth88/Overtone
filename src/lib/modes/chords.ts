/**
 * The chord generator.
 *
 * The spec's ladder, one rung per level:
 *
 * | Level | Drills                                         |
 * | ----- | ---------------------------------------------- |
 * | 1     | major vs minor                                 |
 * | 2     | + diminished, augmented                        |
 * | 3     | 7th chords: maj7, 7, m7, m7♭5 (triads carried) |
 * | 4     | inversions of major and minor triads           |
 * | 5     | extended chords: maj9, 9, m9 (7ths carried)    |
 *
 * Level 4 asks a different question — *which inversion*, not which quality —
 * so its answers are `root`, `inv1`, `inv2` and nothing carries into it.
 *
 * The reference is the chord's root on its own ("Play root"), not a cadence:
 * a chord quality is heard against its own root, not against a key. Spelling
 * goes through `spelledChordPitchClasses`, which uses the Chord Flashcards'
 * `triadPitchClasses` for every triad.
 */

import { concatEvents, type AudioEvent } from '../audio/events';
import type { InstrumentId } from '../audio/instruments';
import { buildRootReference } from '../theory/cadence';
import {
  CHORD_QUALITY_SPECS,
  chordBassOffset,
  chordNotes,
  chordSpan,
  chordSymbol,
  inversionLabel,
  spelledChordPitchClasses,
  type ChordQuality,
  type Inversion,
} from '../theory/chords';
import { MAJOR_KEYS } from '../theory/keys';
import { noteLabel } from '../theory/notes';
import { createSubRng } from '../rng';
import { clampLevel, levelItems, pickFavouringDue, unlockedIds, type LadderLevel } from './ladder';
import { rollVoicing, separatorEvents } from './sound';
import {
  DEFAULT_DUE_WEIGHT,
  type AnswerChoice,
  type GeneratedSession,
  type Generator,
  type GeneratorInput,
  type Question,
} from './types';

/** The qualities the drill asks about. `sus4`, `dim7` and `mMaj7` exist in theory but not on the ladder. */
export const CHORD_DRILL_QUALITIES = [
  'maj',
  'min',
  'dim',
  'aug',
  'dom7',
  'maj7',
  'min7',
  'm7b5',
  'dom9',
  'maj9',
  'min9',
] as const satisfies readonly ChordQuality[];

export type DrillQuality = (typeof CHORD_DRILL_QUALITIES)[number];

export const INVERSION_IDS = ['root', 'inv1', 'inv2'] as const;
export type InversionId = (typeof INVERSION_IDS)[number];

export type ChordChoiceId = DrillQuality | InversionId;

/** Every answer id, in grid order. */
const CHOICE_ORDER: readonly ChordChoiceId[] = [...CHORD_DRILL_QUALITIES, ...INVERSION_IDS];

export interface ChordLevel extends LadderLevel<ChordChoiceId> {
  /** `quality` asks what kind of chord; `inversion` asks which note is in the bass. */
  asks: 'quality' | 'inversion';
}

export const CHORD_LEVELS: readonly ChordLevel[] = [
  {
    level: 1,
    label: 'Major vs minor',
    detail: 'triads',
    carried: [],
    introduces: ['maj', 'min'],
    starter: ['maj', 'min'],
    asks: 'quality',
  },
  {
    level: 2,
    label: 'Add diminished and augmented',
    detail: 'triads',
    carried: ['maj', 'min'],
    introduces: ['dim', 'aug'],
    starter: ['maj', 'min', 'dim'],
    asks: 'quality',
  },
  {
    level: 3,
    label: '7th chords',
    detail: 'maj7, 7, m7, m7♭5 with the triads',
    carried: ['maj', 'min', 'dim', 'aug'],
    introduces: ['dom7', 'maj7', 'min7', 'm7b5'],
    starter: ['maj', 'min', 'dom7'],
    asks: 'quality',
  },
  {
    level: 4,
    label: 'Inversions',
    detail: 'which note is in the bass',
    carried: [],
    introduces: ['root', 'inv1', 'inv2'],
    starter: ['root', 'inv1'],
    asks: 'inversion',
  },
  {
    level: 5,
    label: 'Extended chords',
    detail: '9ths with the 7ths',
    carried: ['dom7', 'maj7', 'min7', 'm7b5'],
    introduces: ['dom9', 'maj9', 'min9'],
    starter: ['dom7', 'maj7', 'dom9'],
    asks: 'quality',
  },
];

export const MAX_CHORD_LEVEL = CHORD_LEVELS.length;

/** Short label for the button, full name under it, one line of feel. */
export const CHORD_CHOICE_INFO: Record<
  ChordChoiceId,
  { label: string; name: string; feel: string }
> = {
  maj: { label: 'maj', name: 'Major', feel: 'Bright, settled and open.' },
  min: { label: 'min', name: 'Minor', feel: 'Darker and softer than major — the third is lower.' },
  dim: { label: 'dim', name: 'Diminished', feel: 'Tight and tense. Two minor thirds stacked.' },
  aug: { label: 'aug', name: 'Augmented', feel: 'Dreamy and unstable, like it is still rising.' },
  dom7: {
    label: '7',
    name: 'Dominant 7th',
    feel: 'Bluesy and expectant — wants to resolve somewhere.',
  },
  maj7: { label: 'maj7', name: 'Major 7th', feel: 'Lush and wistful, with a soft rub at the top.' },
  min7: { label: 'm7', name: 'Minor 7th', feel: 'Mellow and smooth. Minor, but relaxed.' },
  m7b5: {
    label: 'm7♭5',
    name: 'Half-diminished',
    feel: 'Dark and searching. A diminished triad with a minor 7th.',
  },
  dom9: { label: '9', name: 'Dominant 9th', feel: 'A dominant 7th with extra shimmer.' },
  maj9: { label: 'maj9', name: 'Major 9th', feel: 'Major 7th, airier still. Very jazz.' },
  min9: { label: 'm9', name: 'Minor 9th', feel: 'Minor 7th with a soft, open top.' },
  root: { label: 'Root', name: 'Root position', feel: 'The root in the bass. Solid and grounded.' },
  inv1: {
    label: '1st',
    name: '1st inversion',
    feel: 'The third in the bass. Lighter, less rooted.',
  },
  inv2: {
    label: '2nd',
    name: '2nd inversion',
    feel: 'The fifth in the bass. Hollow, wanting to move.',
  },
};

const INVERSION_NUMBER: Record<InversionId, Inversion> = { root: 0, inv1: 1, inv2: 2 };

const INVERTED_QUALITIES: readonly DrillQuality[] = ['maj', 'min'];

const CHORD_DURATION = 1.6;
const ARPEGGIO_STEP = 0.4;

export function chordLevelSpec(level: number): ChordLevel {
  const spec = CHORD_LEVELS[clampLevel(CHORD_LEVELS, level) - 1];
  if (!spec) throw new Error(`No chord level ${level}`);
  return spec;
}

export function chordLevelChoices(level: number): ChordChoiceId[] {
  const items = levelItems(chordLevelSpec(level));
  return CHOICE_ORDER.filter((id) => items.includes(id));
}

export function isChordChoiceId(value: string): value is ChordChoiceId {
  return (CHOICE_ORDER as readonly string[]).includes(value);
}

export function chordItemKey(id: ChordChoiceId): string {
  return `chords:${id}`;
}

export function buildChordChoices(level: number, unlocked?: readonly string[]): AnswerChoice[] {
  return chordLevelChoices(level).map((id) => ({
    id,
    label: CHORD_CHOICE_INFO[id].label,
    sublabel: CHORD_CHOICE_INFO[id].name,
    ...(unlocked === undefined || unlocked.includes(id) ? {} : { locked: true }),
  }));
}

/** Highest note above the root, once the inversion has lifted the bottom voices. */
function reachAboveRoot(quality: ChordQuality, inversion: Inversion): number {
  return chordSpan(quality, inversion) + chordBassOffset(quality, inversion);
}

/** `E♭m — E♭ G♭ B♭`, with the tones in the order they sound for an inversion. */
export function chordRevealText(
  root: string,
  quality: ChordQuality,
  inversion: Inversion = 0,
): string {
  const tones = spelledChordPitchClasses(root, quality);
  const ordered = [...tones.slice(inversion), ...tones.slice(0, inversion)];
  const symbol = noteLabel(chordSymbol(root, quality));
  const position = inversion === 0 ? '' : `, ${inversionLabel(inversion)}`;
  return `${symbol}${position} — ${ordered.map(noteLabel).join(' ')}`;
}

function chordEvents(notes: readonly string[], instrument: InstrumentId): AudioEvent[] {
  return [{ kind: 'chord', notes: [...notes], duration: CHORD_DURATION, time: 0, instrument }];
}

function arpeggioEvents(notes: readonly string[], instrument: InstrumentId): AudioEvent[] {
  return notes.map((note, index) => ({
    kind: 'note',
    note,
    // Each note rings into the next, so the arpeggio still sounds like a chord.
    duration: ARPEGGIO_STEP * (notes.length - index) + 0.4,
    time: index * ARPEGGIO_STEP,
    instrument,
  }));
}

export const chordsGenerator: Generator = {
  mode: 'chords',
  maxLevel: MAX_CHORD_LEVEL,

  levelLabel(level: number): string {
    return chordLevelSpec(level).label;
  },

  generate(input: GeneratorInput): GeneratedSession {
    const { seed, count, settings } = input;
    const spec = chordLevelSpec(input.level);
    const level = spec.level;

    const all = chordLevelChoices(level);
    const unlocked = settings.unlockedChoiceIds;
    const available = unlocked ? all.filter((id) => unlocked.includes(id)) : all;
    if (available.length === 0) throw new Error(`Chord level ${level} has nothing unlocked`);

    const due = new Set(input.dueItemKeys ?? []);
    const weight = input.dueWeight ?? DEFAULT_DUE_WEIGHT;
    const choices = buildChordChoices(level, unlocked);
    const questions: Question[] = [];

    for (let index = 0; index < count; index += 1) {
      const rng = createSubRng(seed, `q${index}`);

      const id = pickFavouringDue(
        rng,
        available,
        (choice) => due.has(chordItemKey(choice)),
        weight,
      );

      // An inversion question still needs a quality to invert; a quality
      // question is asked in root position.
      const quality: DrillQuality =
        spec.asks === 'inversion' ? rng.pick(INVERTED_QUALITIES) : (id as DrillQuality);
      const inversion: Inversion =
        spec.asks === 'inversion' ? INVERSION_NUMBER[id as InversionId] : 0;

      // The root is the "key" tonic here: rolled from the practical spellings,
      // so a chord is never built on D#.
      const voicing = rollVoicing(
        rng,
        settings,
        { above: reachAboveRoot(quality, inversion) },
        MAJOR_KEYS,
      );
      const root = voicing.key.tonic;
      const notes = chordNotes({ root, quality, octave: voicing.octave, inversion });

      const audio = chordEvents(notes, voicing.instrument);
      const feedbackAudio = concatEvents(audio, arpeggioEvents(notes, voicing.instrument), 0.3);

      questions.push({
        id: `q${index}`,
        mode: 'chords',
        level,
        promptText:
          spec.asks === 'inversion' ? 'Which inversion is that?' : 'What kind of chord is that?',
        audio,
        reference: buildRootReference(root, voicing.octave, { instrument: voicing.instrument }),
        autoPlayReference: false,
        separator: separatorEvents(settings.separator),
        feedbackAudio,
        revealText: chordRevealText(root, CHORD_QUALITY_SPECS[quality].id, inversion),
        choices,
        correctChoiceId: id,
        itemKey: chordItemKey(id),
        voicing,
      });
    }

    return { mode: 'chords', level, seed, questions };
  },
};

export function chordUnlockedChoiceIds(
  level: number,
  unlockedChoices: number | undefined,
  carriedForward: boolean,
): string[] {
  return unlockedIds(chordLevelSpec(level), unlockedChoices, carriedForward);
}
