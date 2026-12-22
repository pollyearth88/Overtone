/**
 * Guitar fretboard geometry: standard tuning, frets 0–12.
 *
 * Strings are numbered the way guitarists number them — 1 is the high E, 6 the
 * low E — and drawn in that order top to bottom, as in tab.
 */

import { midiOf } from './notes';

/** Open-string pitches, string 1 (high E) to string 6 (low E). */
export const STANDARD_TUNING = ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'] as const;

export const FRET_COUNT = 12;

/** Frets with an inlay dot; 12 gets two. */
export const INLAY_FRETS = [3, 5, 7, 9, 12] as const;

export interface FretPosition {
  /** 1 (high E) to 6 (low E). */
  string: number;
  /** 0 (open) to `FRET_COUNT`. */
  fret: number;
}

export function stringCount(): number {
  return STANDARD_TUNING.length;
}

/** The pitch at a position. */
export function fretMidi({ string, fret }: FretPosition): number {
  const open = STANDARD_TUNING[string - 1];
  if (open === undefined) throw new Error(`No string ${string}`);
  return midiOf(open) + fret;
}

/** Every position on the board, string by string. */
export function allPositions(): FretPosition[] {
  return STANDARD_TUNING.flatMap((_, index) =>
    Array.from({ length: FRET_COUNT + 1 }, (_, fret) => ({ string: index + 1, fret })),
  );
}

/** Every position sounding this pitch class — where to show "the right note". */
export function positionsOfChroma(chroma: number): FretPosition[] {
  const target = ((chroma % 12) + 12) % 12;
  return allPositions().filter((position) => fretMidi(position) % 12 === target);
}
