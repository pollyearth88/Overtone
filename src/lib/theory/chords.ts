/**
 * Chord qualities and inversions, covering the spec's chord ladder:
 * major vs minor -> + diminished, augmented -> 7ths -> inversions -> extended.
 *
 * Chords are defined by their semitone offsets above the root rather than by
 * `tonal` chord names, because the offsets are what both the audio and the
 * range checks need, and they make inversion arithmetic obvious.
 */

import {
  chromaOf,
  midiOf,
  noteFromMidi,
  spellAtMidi,
  type NoteName,
  type PitchClass,
} from './notes';
import { Chord } from 'tonal';

export const TRIAD_QUALITIES = ['maj', 'min', 'dim', 'aug', 'sus4'] as const;
export const SEVENTH_QUALITIES = ['maj7', 'dom7', 'min7', 'm7b5', 'dim7', 'minMaj7'] as const;
export const EXTENDED_QUALITIES = ['maj9', 'dom9', 'min9'] as const;

export const CHORD_QUALITIES = [
  ...TRIAD_QUALITIES,
  ...SEVENTH_QUALITIES,
  ...EXTENDED_QUALITIES,
] as const;

export type ChordQuality = (typeof CHORD_QUALITIES)[number];

export interface ChordQualitySpec {
  id: ChordQuality;
  /** Full name, for answer buttons and feedback. */
  label: string;
  /** Suffix after the root, e.g. `m7b5` in `Cm7b5`. */
  symbol: string;
  /** Semitones above the root, ascending, root first. */
  semitones: readonly number[];
  /** `tonal`'s name for this chord type, used only for canonical spelling. */
  tonalType: string;
}

export const CHORD_QUALITY_SPECS: Record<ChordQuality, ChordQualitySpec> = {
  maj: { id: 'maj', label: 'Major', symbol: '', semitones: [0, 4, 7], tonalType: 'M' },
  min: { id: 'min', label: 'Minor', symbol: 'm', semitones: [0, 3, 7], tonalType: 'm' },
  dim: { id: 'dim', label: 'Diminished', symbol: 'dim', semitones: [0, 3, 6], tonalType: 'dim' },
  aug: { id: 'aug', label: 'Augmented', symbol: 'aug', semitones: [0, 4, 8], tonalType: 'aug' },
  sus4: {
    id: 'sus4',
    label: 'Suspended 4th',
    symbol: 'sus4',
    semitones: [0, 5, 7],
    tonalType: 'sus4',
  },

  maj7: {
    id: 'maj7',
    label: 'Major 7th',
    symbol: 'maj7',
    semitones: [0, 4, 7, 11],
    tonalType: 'maj7',
  },
  dom7: {
    id: 'dom7',
    label: 'Dominant 7th',
    symbol: '7',
    semitones: [0, 4, 7, 10],
    tonalType: '7',
  },
  min7: { id: 'min7', label: 'Minor 7th', symbol: 'm7', semitones: [0, 3, 7, 10], tonalType: 'm7' },
  m7b5: {
    id: 'm7b5',
    label: 'Half-diminished',
    symbol: 'm7b5',
    semitones: [0, 3, 6, 10],
    tonalType: 'm7b5',
  },
  dim7: {
    id: 'dim7',
    label: 'Diminished 7th',
    symbol: 'dim7',
    semitones: [0, 3, 6, 9],
    tonalType: 'dim7',
  },
  minMaj7: {
    id: 'minMaj7',
    label: 'Minor-major 7th',
    symbol: 'mMaj7',
    semitones: [0, 3, 7, 11],
    tonalType: 'mMaj7',
  },

  maj9: {
    id: 'maj9',
    label: 'Major 9th',
    symbol: 'maj9',
    semitones: [0, 4, 7, 11, 14],
    tonalType: 'maj9',
  },
  dom9: {
    id: 'dom9',
    label: 'Dominant 9th',
    symbol: '9',
    semitones: [0, 4, 7, 10, 14],
    tonalType: '9',
  },
  min9: {
    id: 'min9',
    label: 'Minor 9th',
    symbol: 'm9',
    semitones: [0, 3, 7, 10, 14],
    tonalType: 'm9',
  },
};

/** `0` is root position, `1` first inversion, and so on. */
export type Inversion = 0 | 1 | 2 | 3 | 4;

export const INVERSION_LABELS = [
  'Root position',
  '1st inversion',
  '2nd inversion',
  '3rd inversion',
  '4th inversion',
] as const;

export interface ChordSpec {
  root: PitchClass;
  quality: ChordQuality;
  /** Octave of the root in root position. */
  octave: number;
  inversion?: Inversion;
}

export function isChordQuality(value: string): value is ChordQuality {
  return (CHORD_QUALITIES as readonly string[]).includes(value);
}

export function chordQualitySpec(quality: ChordQuality): ChordQualitySpec {
  return CHORD_QUALITY_SPECS[quality];
}

export function chordSize(quality: ChordQuality): number {
  return CHORD_QUALITY_SPECS[quality].semitones.length;
}

/** The highest inversion that still has a different note in the bass. */
export function maxInversion(quality: ChordQuality): Inversion {
  return (chordSize(quality) - 1) as Inversion;
}

export function inversionLabel(inversion: Inversion): string {
  return INVERSION_LABELS[inversion] ?? `Inversion ${inversion}`;
}

/** `C`, `Cm7`, `Cm7b5`. */
export function chordSymbol(root: PitchClass, quality: ChordQuality): string {
  return `${root}${CHORD_QUALITY_SPECS[quality].symbol}`;
}

/**
 * Canonical pitch-class spellings from `tonal`, aligned to the quality's
 * semitone offsets. Falls back to plain semitone spelling for anything `tonal`
 * does not recognise.
 *
 * These are the theoretically correct names, which means a diminished 7th comes
 * back with a `Bbb` in it. That is intentional — `simplifyNote` exists for
 * where a UI would rather show `A`.
 */
export function chordPitchClasses(root: PitchClass, quality: ChordQuality): PitchClass[] {
  const spec = CHORD_QUALITY_SPECS[quality];
  const notes = Chord.getChord(spec.tonalType, root).notes;
  const rootMidi = midiOf(`${root}4`);

  return spec.semitones.map((offset, index) => {
    const named = notes[index];
    if (named) return named;
    // `tonal` did not recognise the type: spell it from the semitone offset.
    return noteFromMidi(rootMidi + offset).replace(/-?\d+$/, '');
  });
}

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;

/** Accidentals for -2..+2 semitones of alteration. */
const ACCIDENTALS: Record<number, string> = { [-2]: 'bb', [-1]: 'b', 0: '', 1: '#', 2: '##' };

/**
 * Spells the note `letterSteps` letters and `semitones` half steps above
 * `root` — the rule a theory textbook uses. A 3rd is always two letters up and
 * a 5th four, whatever accidental that forces, which is why F diminished is
 * F–A♭–C♭ and not F–A♭–B.
 *
 * Throws when the interval would need more than a double accidental.
 */
export function spellByLetter(
  root: PitchClass,
  letterSteps: number,
  semitones: number,
): PitchClass {
  const rootLetter = root.charAt(0).toUpperCase();
  const rootIndex = LETTERS.indexOf(rootLetter as (typeof LETTERS)[number]);
  if (rootIndex < 0) throw new Error(`"${root}" is not a pitch class`);

  const letter = LETTERS[(rootIndex + letterSteps) % 7] as string;
  const target = (chromaOf(root) + semitones) % 12;
  // Signed distance from the natural letter to the target, folded into -6..5.
  const alteration = ((((target - chromaOf(letter)) % 12) + 18) % 12) - 6;
  const accidental = ACCIDENTALS[alteration];
  if (accidental === undefined) {
    throw new Error(`${root} + ${semitones} cannot be spelled on ${letter}`);
  }
  return `${letter}${accidental}`;
}

/** Letters above the root for each triad tone: root, 3rd, 5th. */
const TRIAD_LETTER_STEPS = [0, 2, 4] as const;

export type TriadQuality = Extract<ChordQuality, 'maj' | 'min' | 'dim' | 'aug'>;

/** Whether a spelling is right by the letter rule — what `tonal`'s output is checked against. */
function isLetterSpelled(root: PitchClass, quality: TriadQuality, notes: readonly string[]) {
  const { semitones } = CHORD_QUALITY_SPECS[quality];
  return (
    notes.length === 3 &&
    TRIAD_LETTER_STEPS.every(
      (steps, index) => notes[index] === spellByLetter(root, steps, semitones[index] ?? 0),
    )
  );
}

/**
 * Root, 3rd and 5th of a triad, spelled correctly: `Eb` minor is `Eb Gb Bb`,
 * `B` augmented is `B D# F##`.
 *
 * `tonal` gives the right answer for every triad the flashcards use, so it is
 * the first choice — but it is checked against the letter rule rather than
 * trusted, and the letter rule wins on any disagreement. `chordPitchClasses`
 * falls back to semitone spelling, which is fine for audio and wrong on paper.
 */
export function triadPitchClasses(root: PitchClass, quality: TriadQuality): PitchClass[] {
  const fromTonal = Chord.getChord(CHORD_QUALITY_SPECS[quality].tonalType, root).notes;
  if (isLetterSpelled(root, quality, fromTonal)) return [...fromTonal];

  const { semitones } = CHORD_QUALITY_SPECS[quality];
  return TRIAD_LETTER_STEPS.map((steps, index) =>
    spellByLetter(root, steps, semitones[index] ?? 0),
  );
}

/**
 * The chord's notes as actual pitches, ascending.
 *
 * Inversions move the lowest `inversion` voices up an octave, which is what
 * inversion means in practice and keeps the result ascending.
 */
export function chordNotes(spec: ChordSpec): NoteName[] {
  const { root, quality, octave, inversion = 0 } = spec;
  const { semitones } = CHORD_QUALITY_SPECS[quality];
  const pitchClasses = chordPitchClasses(root, quality);
  const rootMidi = midiOf(`${root}${octave}`);

  const midis = semitones.map((offset, index) =>
    index < inversion ? rootMidi + offset + 12 : rootMidi + offset,
  );

  const indexed = midis.map((midi, index) => ({ midi, pc: pitchClasses[index] }));
  indexed.sort((a, b) => a.midi - b.midi);

  return indexed.map(({ midi, pc }) => (pc ? spellAtMidi(pc, midi) : null) ?? noteFromMidi(midi));
}

/** Semitones from the lowest to the highest note — what a range check needs. */
export function chordSpan(quality: ChordQuality, inversion: Inversion = 0): number {
  const { semitones } = CHORD_QUALITY_SPECS[quality];
  const midis = semitones.map((offset, index) => (index < inversion ? offset + 12 : offset));
  return Math.max(...midis) - Math.min(...midis);
}

/**
 * Semitones from the chord's root pitch to its lowest sounding note. Negative
 * is impossible; inversions raise voices rather than lowering the root, so the
 * bass of a first-inversion C major (`E`) is 4 semitones above the root `C`.
 */
export function chordBassOffset(quality: ChordQuality, inversion: Inversion = 0): number {
  const { semitones } = CHORD_QUALITY_SPECS[quality];
  const midis = semitones.map((offset, index) => (index < inversion ? offset + 12 : offset));
  return Math.min(...midis);
}

/**
 * Letters above the root for each chord tone, per quality: a 3rd is two
 * letters up, a 5th four, a 7th six, a 9th one (eight, folded into the
 * octave). `sus4` swaps the 3rd for a 4th, three letters up.
 */
const LETTER_STEPS: Record<ChordQuality, readonly number[]> = {
  maj: TRIAD_LETTER_STEPS,
  min: TRIAD_LETTER_STEPS,
  dim: TRIAD_LETTER_STEPS,
  aug: TRIAD_LETTER_STEPS,
  sus4: [0, 3, 4],
  maj7: [0, 2, 4, 6],
  dom7: [0, 2, 4, 6],
  min7: [0, 2, 4, 6],
  m7b5: [0, 2, 4, 6],
  dim7: [0, 2, 4, 6],
  minMaj7: [0, 2, 4, 6],
  maj9: [0, 2, 4, 6, 1],
  dom9: [0, 2, 4, 6, 1],
  min9: [0, 2, 4, 6, 1],
};

function isTriadQuality(quality: ChordQuality): quality is TriadQuality {
  return quality === 'maj' || quality === 'min' || quality === 'dim' || quality === 'aug';
}

/**
 * Every tone of any chord quality, spelled by the letter rule: `C dim7` is
 * `C Eb Gb Bbb`, `F# aug` is `F# A# C##`.
 *
 * Triads go through `triadPitchClasses` — the same spelling the Chord
 * Flashcards show — so a chord heard in the Chords drill and the same chord on
 * a flashcard are always written identically. Larger chords apply the same
 * rule one tone further.
 */
export function spelledChordPitchClasses(root: PitchClass, quality: ChordQuality): PitchClass[] {
  if (isTriadQuality(quality)) return triadPitchClasses(root, quality);
  const { semitones } = CHORD_QUALITY_SPECS[quality];
  const steps = LETTER_STEPS[quality];
  return semitones.map((offset, index) => spellByLetter(root, steps[index] ?? 0, offset));
}
