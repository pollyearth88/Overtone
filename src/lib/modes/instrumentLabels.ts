/**
 * What the on-screen piano and fretboard print on a key or fret, relative to
 * the question's key — the spec's "labels can show scale degrees, solfège,
 * note names or nothing".
 */

import {
  DEGREE_SEMITONES,
  degreeLabel,
  degreeToNote,
  isDegree,
  semitonesToDegree,
  solfege,
} from '../theory/degrees';
import type { Key } from '../theory/keys';
import { chromaOf, noteLabel, pitchClassOf } from '../theory/notes';
import type { InstrumentLabelMode } from '../settings/types';
import type { Question } from './types';

export function instrumentLabel(midi: number, key: Key, mode: InstrumentLabelMode): string | null {
  if (mode === 'none') return null;
  const degree = semitonesToDegree(midi - chromaOf(key.tonic));
  if (mode === 'degrees') return degreeLabel(degree);
  if (mode === 'solfege') return solfege(degree);
  // Spelled the way the key spells it, so degree 4 of F major reads B♭, not A♯.
  return noteLabel(pitchClassOf(degreeToNote(key, degree, 4)));
}

export const INSTRUMENT_LABEL_NAMES: Record<InstrumentLabelMode, string> = {
  degrees: 'Scale degrees',
  solfege: 'Solfège',
  notes: 'Note names',
  none: 'Nothing',
};

/** A pitch class to mark on the instrument after an answer. */
export interface ChromaMark {
  chroma: number;
  tone: 'success' | 'danger';
}

/** What a graded answer looks like, as far as the marks need to know. */
export interface MarkableResult {
  chosenId: string;
  correct: boolean;
  parts?: readonly { chosenId: string; correct: boolean }[];
}

function chromaOfDegreeId(key: Key, id: string): number | null {
  if (!isDegree(id)) return null;
  return (chromaOf(key.tonic) + DEGREE_SEMITONES[id]) % 12;
}

/**
 * Where to show right and wrong on the piano or fretboard once a question is
 * graded. A single-note question marks the target and, if it was missed, the
 * pick. A melody marks one note at a time — whichever part is sounding or was
 * last tapped — since lighting five notes at once says nothing.
 */
export function answerMarks(
  question: Question,
  result: MarkableResult,
  activePart: number | null,
): ChromaMark[] {
  const key = question.voicing.key;
  let target: string | undefined;
  let chosen: string | undefined;
  let correct: boolean;

  if (question.parts) {
    if (activePart === null) return [];
    target = question.parts[activePart]?.note;
    const part = result.parts?.[activePart];
    chosen = part?.chosenId;
    correct = part?.correct ?? false;
  } else {
    const first = question.audio.find((event) => event.kind === 'note');
    target = first?.kind === 'note' ? first.note : undefined;
    chosen = result.chosenId;
    correct = result.correct;
  }

  const marks: ChromaMark[] = [];
  if (target) marks.push({ chroma: chromaOf(target), tone: 'success' });
  if (!correct && chosen) {
    const wrong = chromaOfDegreeId(key, chosen);
    if (wrong !== null) marks.push({ chroma: wrong, tone: 'danger' });
  }
  return marks;
}
