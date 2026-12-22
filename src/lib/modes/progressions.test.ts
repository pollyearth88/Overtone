import { describe, expect, it } from 'vitest';

import { eventNotes } from '../audio/events';
import { INSTRUMENT_IDS, getInstrument } from '../audio/instruments';
import { CHORD_QUALITY_SPECS } from '../theory/chords';
import { chromaOf, midiOf } from '../theory/notes';
import { resolveNumeral } from '../theory/romanNumerals';
import {
  MAX_PROGRESSION_LEVEL,
  POP_ROCK_PATTERNS,
  PROGRESSION_LEVELS,
  numeralLabel,
  progressionLevelChoices,
  progressionUnlockedChoiceIds,
  progressionsGenerator,
} from './progressions';

const settings = { instruments: INSTRUMENT_IDS };

function generate(level: number, seed = 'pr', extra: Record<string, unknown> = {}) {
  return progressionsGenerator.generate({ seed, level, count: 30, settings, ...extra }).questions;
}

describe('the progression ladder', () => {
  it('follows the spec: I–IV–V → + vi → + ii → patterns → minor → borrowed', () => {
    expect(MAX_PROGRESSION_LEVEL).toBe(6);
    expect(progressionLevelChoices(1)).toEqual(['I', 'IV', 'V']);
    expect(progressionLevelChoices(2)).toEqual(['I', 'IV', 'V', 'vi']);
    expect(progressionLevelChoices(3)).toEqual(['I', 'ii', 'IV', 'V', 'vi']);
    expect(progressionLevelChoices(4)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'bVII']);
    expect(progressionLevelChoices(5)).toEqual(['i', 'III', 'iv', 'V', 'VI', 'VII']);
    expect(progressionLevelChoices(6)).toEqual([
      'I',
      'ii',
      'bIII',
      'IV',
      'iv',
      'V',
      'bVI',
      'vi',
      'bVII',
    ]);
  });

  it('opens the minor-key level with its starter set whether earned or not', () => {
    expect(progressionUnlockedChoiceIds(5, 0, true)).toEqual(['i', 'V', 'iv']);
    expect(progressionUnlockedChoiceIds(5, 0, false)).toEqual(['i', 'V', 'iv']);
  });

  it('only ships patterns that resolve in a major key', () => {
    for (const pattern of POP_ROCK_PATTERNS) {
      expect(pattern).toHaveLength(4);
      for (const numeral of pattern) {
        expect(() => resolveNumeral({ tonic: 'C', mode: 'major' }, numeral)).not.toThrow();
      }
    }
  });

  it('writes flats as glyphs', () => {
    expect(numeralLabel('bVII')).toBe('♭VII');
    expect(numeralLabel('IV')).toBe('IV');
  });
});

describe('the progression generator', () => {
  it('gives the same questions for the same seed', () => {
    expect(generate(3, 'same')).toEqual(generate(3, 'same'));
    expect(generate(3, 'same')).not.toEqual(generate(3, 'other'));
  });

  it('asks four slots, each scored as its own item', () => {
    for (const question of generate(2)) {
      expect(question.parts).toHaveLength(4);
      expect(question.correctChoiceId).toBe(
        question.parts?.map((part) => part.correctChoiceId).join(' '),
      );
      for (const part of question.parts ?? []) {
        expect(part.itemKey).toBe(`progressions:${part.correctChoiceId}`);
      }
    }
  });

  it('plays the chord each slot names, rooted in the bass', () => {
    for (const spec of PROGRESSION_LEVELS) {
      for (const question of generate(spec.level, `c-${spec.level}`)) {
        for (const part of question.parts ?? []) {
          const resolved = resolveNumeral(question.voicing.key, part.correctChoiceId);
          const notes = eventNotes(part.audio);
          const bass = notes.map(midiOf).sort((a, b) => a - b)[0] ?? 0;
          expect(bass % 12).toBe(chromaOf(resolved.root));
          const chromas = new Set(notes.map((note) => midiOf(note) % 12));
          const expected = CHORD_QUALITY_SPECS[resolved.quality].semitones.map(
            (offset) => (chromaOf(resolved.root) + offset) % 12,
          );
          expect(chromas).toEqual(new Set(expected));
        }
      }
    }
  });

  it('starts on the tonic and never repeats a chord back to back outside patterns', () => {
    for (const level of [1, 2, 3, 5, 6]) {
      for (const question of generate(level, `walk-${level}`)) {
        const numerals = question.parts?.map((part) => part.correctChoiceId) ?? [];
        expect(numerals[0]).toBe(level === 5 ? 'i' : 'I');
        for (let i = 1; i < numerals.length; i += 1) expect(numerals[i]).not.toBe(numerals[i - 1]);
      }
    }
  });

  it('uses real patterns on level 4', () => {
    const known = new Set(POP_ROCK_PATTERNS.map((pattern) => pattern.join(' ')));
    for (const question of generate(4)) expect(known.has(question.correctChoiceId)).toBe(true);
  });

  it('asks only unlocked numerals', () => {
    for (const question of generate(3, 'u', {
      settings: { ...settings, unlockedChoiceIds: ['I', 'V'] },
    })) {
      for (const part of question.parts ?? []) expect(['I', 'V']).toContain(part.correctChoiceId);
    }
  });

  it('uses minor keys only on the minor level', () => {
    for (const question of generate(5)) expect(question.voicing.key.mode).toBe('minor');
    for (const question of generate(6)) expect(question.voicing.key.mode).toBe('major');
  });

  it('sets the key with a cadence, then leaves room before the progression', () => {
    for (const question of generate(1)) {
      expect(question.autoPlayReference).toBe(true);
      expect(question.reference.length).toBeGreaterThan(0);
      expect(question.referenceGap).toBeGreaterThanOrEqual(0.8);
    }
  });

  it('times the feedback replay so each slot can light up with its chord', () => {
    const [question] = generate(1);
    const chordTimes = question?.feedbackAudio.map((event) => event.time);
    expect(question?.feedbackPartTimes).toEqual(chordTimes);
  });

  it('keeps every chord inside the chosen instrument’s range', () => {
    for (const spec of PROGRESSION_LEVELS) {
      for (const question of generate(spec.level, `r-${spec.level}`)) {
        const { range } = getInstrument(question.voicing.instrument);
        for (const note of eventNotes(question.audio)) {
          expect(midiOf(note)).toBeGreaterThanOrEqual(midiOf(range.low));
          expect(midiOf(note)).toBeLessThanOrEqual(midiOf(range.high));
        }
      }
    }
  });

  it('favours due numerals', () => {
    const count = (list: ReturnType<typeof generate>) =>
      list
        .flatMap((question) => question.parts ?? [])
        .filter((part) => part.correctChoiceId === 'ii').length;
    expect(count(generate(3, 'd', { dueItemKeys: ['progressions:ii'] }))).toBeGreaterThan(
      count(generate(3, 'd')),
    );
  });

  it('names the chords that were played', () => {
    const [question] = generate(1, 'reveal', {
      settings: { ...settings, fixedKey: { tonic: 'D', mode: 'major' } },
    });
    expect(question?.revealText).toMatch(/^D major: D( – (D|G|A)){3}$/);
  });
});
