/**
 * The melodic dictation generator.
 *
 * A cadence sets the key, then a short melody plays; the user enters each
 * note's degree — on the buttons, the piano or the fretboard. Each note is
 * scored and reviewed on its own.
 *
 * | Level | Melody                                   | Range                     |
 * | ----- | ---------------------------------------- | ------------------------- |
 * | 1     | 3 notes, steps only                      | tonic to the octave       |
 * | 2     | 4–5 notes, skips up to a fifth           | from 5 below to the octave|
 * | 3     | 4–5 notes, leaps up to an octave         | tonic to two octaves up   |
 * | 4     | 4–5 notes with skips, rhythm varied      | from 5 below to the octave|
 *
 * Melodies move by **scale position**, not semitone: position 0 is the tonic,
 * 7 the tonic an octave up, -3 the 5 below. That is what "by step" means to a
 * musician, and it keeps every note diatonic to the major key.
 *
 * Answers are degrees, so a note an octave up is still its degree — the same
 * call scale degrees makes on its two-octave rung. On the rhythm rung the
 * rhythm is something to hear through, not something graded: entering
 * durations would need a different input entirely.
 */

import type { AudioEvent } from '../audio/events';
import { MAJOR_DEGREES, degreeLabel, degreeToNote, solfege, type Degree } from '../theory/degrees';
import { MAJOR_KEYS, keyLabel } from '../theory/keys';
import { noteLabel } from '../theory/notes';
import { createSubRng, type Rng } from '../rng';
import { clampLevel, levelItems, pickFavouringDue, unlockedIds, type LadderLevel } from './ladder';
import { buildKeyReference } from './scaleDegrees';
import { rollVoicing, separatorEvents } from './sound';
import {
  DEFAULT_DUE_WEIGHT,
  type AnswerChoice,
  type GeneratedSession,
  type Generator,
  type GeneratorInput,
  type Question,
  type QuestionPart,
} from './types';

export interface DictationLevel extends LadderLevel<Degree> {
  /** Melody length, inclusive. */
  length: { min: number; max: number };
  /** Lowest and highest scale position. */
  positions: { low: number; high: number };
  /** Largest move between neighbours, in scale steps (1 = step). */
  maxMove: number;
  rhythm: boolean;
}

/** The major degrees in the order dictation earns them: tonic trichord first. */
const EARNED: readonly Degree[] = ['1', '2', '3', '4', '5', '6', '7'];

export const DICTATION_LEVELS: readonly DictationLevel[] = [
  {
    level: 1,
    label: '3 notes, steps only',
    detail: 'one octave',
    carried: [],
    introduces: EARNED,
    starter: ['1', '2', '3'],
    length: { min: 3, max: 3 },
    positions: { low: 0, high: 7 },
    maxMove: 1,
    rhythm: false,
  },
  {
    level: 2,
    label: '4–5 notes with skips',
    detail: 'skips up to a fifth',
    carried: EARNED,
    introduces: [],
    starter: ['1', '2', '3', '5'],
    length: { min: 4, max: 5 },
    positions: { low: -3, high: 7 },
    maxMove: 4,
    rhythm: false,
  },
  {
    level: 3,
    label: 'Two octaves',
    detail: 'leaps up to an octave',
    carried: EARNED,
    introduces: [],
    starter: ['1', '2', '3', '5'],
    length: { min: 4, max: 5 },
    // Tonic to two octaves up: 24 semitones, which the piano holds in every
    // key. Adding the fifth below as well would be 29 — wider than any
    // instrument's sampled range.
    positions: { low: 0, high: 14 },
    maxMove: 7,
    rhythm: false,
  },
  {
    level: 4,
    label: 'Rhythm added',
    detail: 'notes of different lengths',
    carried: EARNED,
    introduces: [],
    starter: ['1', '2', '3', '5'],
    length: { min: 4, max: 5 },
    positions: { low: -3, high: 7 },
    maxMove: 4,
    rhythm: true,
  },
];

export const MAX_DICTATION_LEVEL = DICTATION_LEVELS.length;

/** Seconds per beat. */
const BEAT = 0.62;
/** Beat lengths the rhythm rung draws from; quarters are commonest. */
const RHYTHM_BEATS = [0.5, 1, 1, 1, 1.5, 2] as const;
const NOTE_FILL = 0.9;
const REFERENCE_GAP = 0.8;

/** Semitones above the tonic for each scale position 0-6. */
const MAJOR_SEMITONES = [0, 2, 4, 5, 7, 9, 11] as const;

export function dictationLevelSpec(level: number): DictationLevel {
  const spec = DICTATION_LEVELS[clampLevel(DICTATION_LEVELS, level) - 1];
  if (!spec) throw new Error(`No dictation level ${level}`);
  return spec;
}

export function dictationLevelChoices(level: number): Degree[] {
  const items = levelItems(dictationLevelSpec(level));
  return MAJOR_DEGREES.filter((degree) => items.includes(degree));
}

/** The degree at a scale position: -3 is `5`, 7 is `1`. */
export function degreeAtPosition(position: number): Degree {
  return MAJOR_DEGREES[((position % 7) + 7) % 7] ?? '1';
}

/** Semitones above the tonic for a scale position. */
export function semitonesAtPosition(position: number): number {
  const octave = Math.floor(position / 7);
  return octave * 12 + (MAJOR_SEMITONES[((position % 7) + 7) % 7] ?? 0);
}

export function dictationItemKey(degree: Degree): string {
  return `dictation:${degree}`;
}

export function buildDictationChoices(level: number, unlocked?: readonly string[]): AnswerChoice[] {
  return dictationLevelChoices(level).map((degree) => ({
    id: degree,
    label: degreeLabel(degree),
    sublabel: solfege(degree),
    ...(unlocked === undefined || unlocked.includes(degree) ? {} : { locked: true }),
  }));
}

/**
 * A melody as scale positions. Each next note moves 1..`maxMove` steps up or
 * down to a position whose degree is unlocked; a note never repeats its
 * neighbour. If a walk paints itself into a corner it simply goes the other
 * way — with the tonic always unlocked, some move always exists.
 */
function melodyPositions(
  rng: Rng,
  spec: DictationLevel,
  allowed: ReadonlySet<Degree>,
  isDue: (degree: Degree) => boolean,
  weight: number,
): number[] {
  const inRange: number[] = [];
  for (let position = spec.positions.low; position <= spec.positions.high; position += 1) {
    if (allowed.has(degreeAtPosition(position))) inRange.push(position);
  }

  const length = rng.int(spec.length.min, spec.length.max + 1);
  // Start inside the first octave, so the melody begins near the key it was given.
  const starts = inRange.filter((position) => position >= 0 && position < 7);
  const first = pickFavouringDue(
    rng,
    starts.length > 0 ? starts : inRange,
    (position) => isDue(degreeAtPosition(position)),
    weight,
  );
  const out = [first];

  while (out.length < length) {
    const previous = out[out.length - 1] ?? 0;
    const options = inRange.filter((position) => {
      const move = Math.abs(position - previous);
      return move >= 1 && move <= spec.maxMove;
    });
    // Nothing reachable (a sparse unlocked set on the step-only rung): widen
    // to the nearest allowed positions rather than repeating a note.
    const pool =
      options.length > 0
        ? options
        : [...inRange]
            .filter((position) => position !== previous)
            .sort((a, b) => Math.abs(a - previous) - Math.abs(b - previous))
            .slice(0, 2);
    out.push(
      pickFavouringDue(
        rng,
        pool.length > 0 ? pool : [previous],
        (position) => isDue(degreeAtPosition(position)),
        weight / 2,
      ),
    );
  }
  return out;
}

export const dictationGenerator: Generator = {
  mode: 'dictation',
  maxLevel: MAX_DICTATION_LEVEL,

  levelLabel(level: number): string {
    return dictationLevelSpec(level).label;
  },

  generate(input: GeneratorInput): GeneratedSession {
    const { seed, count, settings } = input;
    const spec = dictationLevelSpec(input.level);
    const level = spec.level;

    const all = dictationLevelChoices(level);
    const unlocked = settings.unlockedChoiceIds;
    const available = unlocked ? all.filter((degree) => unlocked.includes(degree)) : all;
    if (available.length === 0) throw new Error(`Dictation level ${level} has nothing unlocked`);

    const allowed = new Set<Degree>(available);
    const due = new Set(input.dueItemKeys ?? []);
    const weight = input.dueWeight ?? DEFAULT_DUE_WEIGHT;
    const choices = buildDictationChoices(level, unlocked);
    const lowestSemitones = Math.min(0, semitonesAtPosition(spec.positions.low));
    const highestSemitones = semitonesAtPosition(spec.positions.high);
    const questions: Question[] = [];

    for (let index = 0; index < count; index += 1) {
      const rng = createSubRng(seed, `q${index}`);
      const voicing = rollVoicing(
        rng,
        settings,
        { below: -lowestSemitones, above: highestSemitones },
        MAJOR_KEYS,
      );

      const positions = melodyPositions(
        rng,
        spec,
        allowed,
        (degree) => due.has(dictationItemKey(degree)),
        weight,
      );

      const beats = positions.map((_, position) =>
        spec.rhythm
          ? position === positions.length - 1
            ? 2
            : rng.pick(RHYTHM_BEATS)
          : position === positions.length - 1
            ? 1.5
            : 1,
      );

      let clock = 0;
      const parts: QuestionPart[] = [];
      const audio: AudioEvent[] = [];
      const notes: string[] = [];

      for (const [position, scalePosition] of positions.entries()) {
        const degree = degreeAtPosition(scalePosition);
        const octave = voicing.octave + Math.floor(scalePosition / 7);
        const note = degreeToNote(voicing.key, degree, octave);
        const seconds = (beats[position] ?? 1) * BEAT;
        const duration = Math.max(0.25, seconds * NOTE_FILL);

        audio.push({ kind: 'note', note, duration, time: clock, instrument: voicing.instrument });
        parts.push({
          correctChoiceId: degree,
          itemKey: dictationItemKey(degree),
          audio: [{ kind: 'note', note, duration: 0.9, time: 0, instrument: voicing.instrument }],
          time: clock,
          note,
        });
        notes.push(note);
        clock += seconds;
      }

      const degrees = parts.map((part) => part.correctChoiceId);

      questions.push({
        id: `q${index}`,
        mode: 'dictation',
        level,
        promptText: `Enter the ${parts.length} notes by degree.`,
        audio,
        reference: buildKeyReference(voicing.key),
        referenceGap: REFERENCE_GAP,
        autoPlayReference: true,
        separator: separatorEvents(settings.separator),
        feedbackAudio: audio,
        feedbackPartTimes: parts.map((part) => part.time),
        revealText: `${keyLabel(voicing.key)}: ${notes.map(noteLabel).join(' ')}`,
        choices,
        correctChoiceId: degrees.join(' '),
        itemKey: `dictation:${degrees.join('-')}`,
        parts,
        voicing,
      });
    }

    return { mode: 'dictation', level, seed, questions };
  },
};

export function dictationUnlockedChoiceIds(
  level: number,
  unlockedChoices: number | undefined,
  carriedForward: boolean,
): string[] {
  return unlockedIds(dictationLevelSpec(level), unlockedChoices, carriedForward);
}
