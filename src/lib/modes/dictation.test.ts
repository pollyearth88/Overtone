import { describe, expect, it } from 'vitest';

import { eventNotes } from '../audio/events';
import { INSTRUMENT_IDS, getInstrument } from '../audio/instruments';
import { MAJOR_DEGREES, noteToDegree } from '../theory/degrees';
import { chromaOf, midiOf } from '../theory/notes';
import {
  DICTATION_LEVELS,
  MAX_DICTATION_LEVEL,
  degreeAtPosition,
  dictationGenerator,
  dictationLevelChoices,
  dictationUnlockedChoiceIds,
  semitonesAtPosition,
} from './dictation';

const settings = { instruments: INSTRUMENT_IDS };

function generate(level: number, seed = 'dc', extra: Record<string, unknown> = {}) {
  return dictationGenerator.generate({ seed, level, count: 40, settings, ...extra }).questions;
}

/** Scale positions of a melody, relative to the question's tonic octave. */
function positionsOf(question: ReturnType<typeof generate>[number]): number[] {
  const tonic = midiOf(`${question.voicing.key.tonic}${question.voicing.octave}`);
  return eventNotes(question.audio).map((note) => {
    const semitones = midiOf(note) - tonic;
    const octave = Math.floor(semitones / 12);
    const within = semitones - octave * 12;
    return octave * 7 + [0, 2, 4, 5, 7, 9, 11].indexOf(within);
  });
}

describe('the dictation ladder', () => {
  it('follows the spec: 3 by step → 4–5 with skips → two octaves → rhythm', () => {
    expect(MAX_DICTATION_LEVEL).toBe(4);
    expect(DICTATION_LEVELS.map((level) => level.label)).toEqual([
      '3 notes, steps only',
      '4–5 notes with skips',
      'Two octaves',
      'Rhythm added',
    ]);
  });

  it('answers in the seven major degrees', () => {
    for (const spec of DICTATION_LEVELS) {
      expect(dictationLevelChoices(spec.level)).toEqual([...MAJOR_DEGREES]);
    }
  });

  it('starts level 1 on the tonic trichord', () => {
    expect(dictationUnlockedChoiceIds(1, 0, true)).toEqual(['1', '2', '3']);
  });

  it('maps scale positions across octaves', () => {
    expect(degreeAtPosition(0)).toBe('1');
    expect(degreeAtPosition(7)).toBe('1');
    expect(degreeAtPosition(-3)).toBe('5');
    expect(semitonesAtPosition(-3)).toBe(-5);
    expect(semitonesAtPosition(7)).toBe(12);
    expect(semitonesAtPosition(14)).toBe(24);
  });
});

describe('the dictation generator', () => {
  it('gives the same melodies for the same seed', () => {
    expect(generate(2, 'same')).toEqual(generate(2, 'same'));
    expect(generate(2, 'same')).not.toEqual(generate(2, 'other'));
  });

  it('makes melodies of the right length', () => {
    for (const question of generate(1)) expect(question.parts).toHaveLength(3);
    for (const level of [2, 3, 4]) {
      for (const question of generate(level, `len-${level}`)) {
        expect(question.parts?.length).toBeGreaterThanOrEqual(4);
        expect(question.parts?.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('moves only by step on level 1, and never repeats a note', () => {
    for (const question of generate(1, 'steps')) {
      const positions = positionsOf(question);
      for (let i = 1; i < positions.length; i += 1) {
        expect(Math.abs((positions[i] ?? 0) - (positions[i - 1] ?? 0))).toBe(1);
      }
    }
  });

  it('keeps moves within each level’s largest skip', () => {
    for (const spec of DICTATION_LEVELS) {
      for (const question of generate(spec.level, `move-${spec.level}`)) {
        const positions = positionsOf(question);
        for (let i = 1; i < positions.length; i += 1) {
          const move = Math.abs((positions[i] ?? 0) - (positions[i - 1] ?? 0));
          expect(move).toBeGreaterThanOrEqual(1);
          expect(move).toBeLessThanOrEqual(Math.max(spec.maxMove, 7));
        }
        for (const position of positions) {
          expect(position).toBeGreaterThanOrEqual(spec.positions.low);
          expect(position).toBeLessThanOrEqual(spec.positions.high);
        }
      }
    }
  });

  it('actually uses the second octave on the two-octave level', () => {
    const highest = Math.max(...generate(3, 'wide').flatMap(positionsOf));
    expect(highest).toBeGreaterThan(7);
  });

  it('has a degree for every part that matches the note played', () => {
    for (const spec of DICTATION_LEVELS) {
      for (const question of generate(spec.level, `deg-${spec.level}`)) {
        for (const part of question.parts ?? []) {
          expect(noteToDegree(question.voicing.key, part.note ?? '')).toBe(part.correctChoiceId);
          expect(part.itemKey).toBe(`dictation:${part.correctChoiceId}`);
        }
      }
    }
  });

  it('asks only unlocked degrees', () => {
    for (const question of generate(2, 'u', {
      settings: { ...settings, unlockedChoiceIds: ['1', '3', '5'] },
    })) {
      for (const part of question.parts ?? [])
        expect(['1', '3', '5']).toContain(part.correctChoiceId);
    }
  });

  it('varies note lengths only on the rhythm level', () => {
    const lengths = (level: number) =>
      new Set(
        generate(level, `r-${level}`).flatMap((question) =>
          question.audio.slice(0, -1).map((event) => (event.kind === 'note' ? event.duration : 0)),
        ),
      );
    expect(lengths(2).size).toBe(1);
    expect(lengths(4).size).toBeGreaterThan(1);
  });

  it('keeps every note in the instrument’s range', () => {
    for (const spec of DICTATION_LEVELS) {
      for (const question of generate(spec.level, `range-${spec.level}`)) {
        const { range } = getInstrument(question.voicing.instrument);
        for (const note of eventNotes(question.audio)) {
          expect(midiOf(note)).toBeGreaterThanOrEqual(midiOf(range.low));
          expect(midiOf(note)).toBeLessThanOrEqual(midiOf(range.high));
        }
      }
    }
  });

  it('sets the key with a cadence and times each note for the replay', () => {
    for (const question of generate(2)) {
      expect(question.autoPlayReference).toBe(true);
      expect(question.feedbackPartTimes).toEqual(question.parts?.map((part) => part.time));
      expect(question.feedbackPartTimes).toEqual(question.audio.map((event) => event.time));
    }
  });

  it('lets any single note be replayed on its own', () => {
    for (const part of generate(1)[0]?.parts ?? []) {
      const [note] = eventNotes(part.audio);
      expect(chromaOf(note ?? '')).toBe(chromaOf(part.note ?? ''));
    }
  });

  it('favours due degrees', () => {
    const count = (list: ReturnType<typeof generate>) =>
      list
        .flatMap((question) => question.parts ?? [])
        .filter((part) => part.correctChoiceId === '6').length;
    expect(count(generate(2, 'due', { dueItemKeys: ['dictation:6'] }))).toBeGreaterThan(
      count(generate(2, 'due')),
    );
  });
});
