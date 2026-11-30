/**
 * Chord flashcards — a self-graded drill for *playing* triads on your own
 * instrument. Not an ear-training generator: there is no level ladder and
 * nothing listens to the answer, so it does not implement `Generator`. It does
 * follow the generator rules that matter: pure, no UI imports, and seeded —
 * the same seed deals the same deck.
 *
 * Three pieces, each a set of plain functions over plain data:
 *
 *  - **Cards.** One per root + quality, with the spelling, name, symbol and
 *    the pitches to draw and play.
 *  - **The deck.** Shuffled, dealt one at a time, reshuffled when empty
 *    without repeating the last card, and a missed card is put back three
 *    cards later.
 *  - **The score.** Correct / total and the current and best streak.
 */

import type { AudioEvent } from '../audio/events';
import { createSubRng } from '../rng';
import { triadPitchClasses, CHORD_QUALITY_SPECS, type TriadQuality } from '../theory/chords';
import {
  midiOf,
  noteFromMidi,
  noteLabel,
  spellAtMidi,
  type NoteName,
  type PitchClass,
} from '../theory/notes';
import type { SelfGradedModeId } from './types';

/** The `mode` stored on this drill's sessions and answers. */
export const CHORD_FLASHCARDS_MODE: SelfGradedModeId = 'chord-flashcards';

// ---------------------------------------------------------------------------
// Qualities and roots
// ---------------------------------------------------------------------------

export const FLASHCARD_QUALITIES = [
  'maj',
  'min',
  'dim',
  'aug',
] as const satisfies readonly TriadQuality[];

interface QualityInfo {
  /** Lower-case, for "E♭ minor". */
  name: string;
  /** Suffix after the root: major is the root alone. */
  symbol: string;
  /** The two stacked intervals, in half steps. */
  steps: readonly [number, number];
}

export const FLASHCARD_QUALITY_INFO: Record<TriadQuality, QualityInfo> = {
  maj: { name: 'major', symbol: '', steps: [4, 3] },
  min: { name: 'minor', symbol: 'm', steps: [3, 4] },
  dim: { name: 'diminished', symbol: '°', steps: [3, 3] },
  aug: { name: 'augmented', symbol: '+', steps: [4, 4] },
};

/**
 * Roots per quality, chosen so every spelling stays readable: no major chord
 * on D♯ (D♯–F𝄪–A♯), no diminished chord on D♭ (D♭–F♭–A𝄫). The augmented list
 * still produces E♯, B♯ and one F𝄪 — those are correct and stay.
 */
export const FLASHCARD_ROOTS: Record<TriadQuality, readonly PitchClass[]> = {
  maj: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
  min: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'],
  dim: ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'],
  aug: ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'],
};

// ---------------------------------------------------------------------------
// Modes (which qualities a deck holds)
// ---------------------------------------------------------------------------

export const FLASHCARD_MODES = [
  { id: 'major', label: 'Major', qualities: ['maj'] },
  { id: 'minor', label: 'Minor', qualities: ['min'] },
  { id: 'diminished', label: 'Diminished', qualities: ['dim'] },
  { id: 'augmented', label: 'Augmented', qualities: ['aug'] },
  { id: 'major-minor', label: 'Major/Minor', qualities: ['maj', 'min'] },
  { id: 'dim-aug', label: 'Dim/Aug', qualities: ['dim', 'aug'] },
  { id: 'all', label: 'All 4', qualities: ['maj', 'min', 'dim', 'aug'] },
] as const satisfies readonly {
  id: string;
  label: string;
  qualities: readonly TriadQuality[];
}[];

export type FlashcardModeId = (typeof FLASHCARD_MODES)[number]['id'];
export type FlashcardMode = (typeof FLASHCARD_MODES)[number];

export const DEFAULT_FLASHCARD_MODE: FlashcardModeId = 'major';

export function isFlashcardModeId(value: unknown): value is FlashcardModeId {
  return typeof value === 'string' && FLASHCARD_MODES.some((mode) => mode.id === value);
}

export function flashcardMode(id: FlashcardModeId): FlashcardMode {
  return FLASHCARD_MODES.find((mode) => mode.id === id) ?? FLASHCARD_MODES[0];
}

/**
 * Stored as the session's and answer's `level`, 1–7, so a run's deck is
 * recoverable from the row. There is no ladder; the number is only an index.
 */
export function flashcardModeLevel(id: FlashcardModeId): number {
  return FLASHCARD_MODES.findIndex((mode) => mode.id === id) + 1;
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

/** Octave the root is drawn and played in. The piano shows C4–B5. */
export const FLASHCARD_ROOT_OCTAVE = 4;

export interface ChordCard {
  /** `maj:Eb` — stable, and what each graded answer is stored under. */
  itemKey: string;
  quality: TriadQuality;
  /** ASCII spelling, `Eb`. */
  root: PitchClass;
  /** ASCII pitch classes: root, 3rd, 5th. */
  tones: readonly [PitchClass, PitchClass, PitchClass];
  /** The tones as pitches, root in `FLASHCARD_ROOT_OCTAVE`, ascending. */
  notes: readonly [NoteName, NoteName, NoteName];
  /** Display: `E♭ minor`. */
  name: string;
  /** Display: `E♭m`, `F°`, `B+`. */
  symbol: string;
  /** Display: `E♭ – G♭ – B♭`. */
  spelling: string;
  /** Display: `root + 3 + 4 half steps`. */
  formula: string;
}

export function itemKeyFor(quality: TriadQuality, root: PitchClass): string {
  return `${quality}:${root}`;
}

export function buildCard(quality: TriadQuality, root: PitchClass): ChordCard {
  const info = FLASHCARD_QUALITY_INFO[quality];
  const [r, third, fifth] = triadPitchClasses(root, quality) as [
    PitchClass,
    PitchClass,
    PitchClass,
  ];
  const rootNote = `${root}${FLASHCARD_ROOT_OCTAVE}`;
  const rootMidi = midiOf(rootNote);
  const { semitones } = CHORD_QUALITY_SPECS[quality];

  // Spelled at the exact pitch, so C♭ above F4 is `Cb5` (= B4), not `Cb4`.
  const at = (pc: PitchClass, index: number): NoteName =>
    spellAtMidi(pc, rootMidi + (semitones[index] ?? 0)) ?? noteFromMidi(rootMidi);

  const display = noteLabel(root);

  return {
    itemKey: itemKeyFor(quality, root),
    quality,
    root,
    tones: [r, third, fifth],
    notes: [rootNote, at(third, 1), at(fifth, 2)],
    name: `${display} ${info.name}`,
    symbol: `${display}${info.symbol}`,
    spelling: [r, third, fifth].map(noteLabel).join(' – '),
    formula: `root + ${info.steps[0]} + ${info.steps[1]} half steps`,
  };
}

/** Every card in a mode, in a fixed order (quality, then the root list). */
export function cardsForMode(id: FlashcardModeId): ChordCard[] {
  return flashcardMode(id).qualities.flatMap((quality) =>
    FLASHCARD_ROOTS[quality].map((root) => buildCard(quality, root)),
  );
}

export function cardFromItemKey(itemKey: string): ChordCard | null {
  const [quality, root] = itemKey.split(':');
  if (!quality || !root) return null;
  if (!(FLASHCARD_QUALITIES as readonly string[]).includes(quality)) return null;
  const q = quality as TriadQuality;
  return FLASHCARD_ROOTS[q].includes(root) ? buildCard(q, root) : null;
}

// ---------------------------------------------------------------------------
// The deck
// ---------------------------------------------------------------------------

/** A missed card comes back as the third card after it. */
export const MISS_RETURN_AFTER = 3;

export interface DeckState {
  seed: string;
  /** Passes shuffled so far. Each pass has its own seeded order. */
  pass: number;
  /** Every card the deck holds, once. */
  itemKeys: readonly string[];
  /** Still to deal, next first. */
  queue: readonly string[];
  /** The card on the table, or null before the first deal. */
  current: string | null;
}

export function createDeck(itemKeys: readonly string[], seed: string): DeckState {
  return { seed, pass: 0, itemKeys: [...itemKeys], queue: [], current: null };
}

/**
 * A fresh shuffle of every card. When its first card is the one just dealt,
 * it swaps with the second, so a reshuffle never repeats back to back.
 */
function shufflePass(deck: DeckState): { pass: number; order: string[] } {
  const pass = deck.pass + 1;
  const order = createSubRng(deck.seed, `pass:${pass}`).shuffle(deck.itemKeys);
  if (order.length > 1 && order[0] === deck.current) {
    [order[0], order[1]] = [order[1] as string, order[0] as string];
  }
  return { pass, order };
}

/** Puts the next card on the table, reshuffling first if the queue is empty. */
export function dealNext(deck: DeckState): DeckState {
  let { queue, pass } = deck;
  if (queue.length === 0) {
    ({ pass, order: queue } = shufflePass(deck));
  }
  const [current = null, ...rest] = queue;
  return { ...deck, pass, queue: rest, current };
}

/**
 * The current card was missed: put it back so it is dealt again three cards
 * from now — or last, if fewer than that remain.
 *
 * Any later copy of it is taken out first, so it comes back once, where
 * promised, and can never land right next to itself. If the pass has nothing
 * left at all, "last" would mean "next", which is just the card again; the
 * next pass is shuffled in first so it still has cards to sit behind.
 */
export function reinsertCurrent(deck: DeckState): DeckState {
  const missed = deck.current;
  if (missed === null) return deck;

  let { queue, pass } = deck;
  if (queue.length === 0) {
    ({ pass, order: queue } = shufflePass(deck));
  }

  const rest = queue.filter((key) => key !== missed);
  const at = Math.min(MISS_RETURN_AFTER - 1, rest.length);
  return { ...deck, pass, queue: [...rest.slice(0, at), missed, ...rest.slice(at)] };
}

// ---------------------------------------------------------------------------
// The score
// ---------------------------------------------------------------------------

export interface FlashcardScore {
  correct: number;
  total: number;
  /** Consecutive "Got it"s, ending at the latest grade. */
  streak: number;
  best: number;
}

export const EMPTY_SCORE: FlashcardScore = { correct: 0, total: 0, streak: 0, best: 0 };

export function gradeScore(score: FlashcardScore, correct: boolean): FlashcardScore {
  const streak = correct ? score.streak + 1 : 0;
  return {
    correct: score.correct + (correct ? 1 : 0),
    total: score.total + 1,
    streak,
    best: Math.max(score.best, streak),
  };
}

/** Whole-number percent, or null before anything has been graded. */
export function scorePercent(score: FlashcardScore): number | null {
  return score.total === 0 ? null : Math.round((score.correct / score.total) * 100);
}

/** Coerce a stored value into a valid score; anything odd becomes empty. */
export function parseScore(raw: unknown): FlashcardScore {
  if (typeof raw !== 'object' || raw === null) return EMPTY_SCORE;
  const input = raw as Record<string, unknown>;
  const count = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;

  const total = count(input.total);
  const correct = Math.min(count(input.correct), total);
  const best = Math.min(count(input.best), correct);
  const streak = Math.min(count(input.streak), best);
  return { correct, total, streak, best };
}

// ---------------------------------------------------------------------------
// Sound
// ---------------------------------------------------------------------------

const ARPEGGIO_STEP_S = 0.45;
const ARPEGGIO_NOTE_S = 0.6;
const CHORD_GAP_S = 0.35;
const CHORD_S = 1.6;

/**
 * "Hear it": root, 3rd, 5th one at a time, then all three together. No
 * instrument named, so it plays on the engine's current one.
 *
 * Pitches go to the engine in plain spelling (`F##5` → `G5`): the samplers
 * only need the pitch, and a double sharp is one more thing to parse.
 */
export function hearItEvents(card: ChordCard): AudioEvent[] {
  const notes = card.notes.map((note) => noteFromMidi(midiOf(note)));
  const arpeggio: AudioEvent[] = notes.map((note, index) => ({
    kind: 'note',
    note,
    duration: ARPEGGIO_NOTE_S,
    time: index * ARPEGGIO_STEP_S,
  }));
  const chordAt = (notes.length - 1) * ARPEGGIO_STEP_S + ARPEGGIO_NOTE_S + CHORD_GAP_S;
  return [...arpeggio, { kind: 'chord', notes, duration: CHORD_S, time: chordAt }];
}
