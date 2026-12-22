import { describe, expect, it } from 'vitest';

import { eventNotes } from '../audio/events';
import { INSTRUMENT_IDS, getInstrument } from '../audio/instruments';
import { intervalSemitones, isIntervalId } from '../theory/intervals';
import { midiOf } from '../theory/notes';
import { starterCount, unlockOrder } from './ladder';
import {
  INTERVAL_LEVELS,
  MAX_INTERVAL_LEVEL,
  intervalFromItemKey,
  intervalItemKey,
  intervalLevelChoices,
  intervalLevelSpec,
  intervalUnlockedChoiceIds,
  intervalsGenerator,
  parseIntervalLevel,
} from './intervals';

const settings = { instruments: INSTRUMENT_IDS };

function generate(level: number, seed = 'iv', extra: Record<string, unknown> = {}) {
  return intervalsGenerator.generate({ seed, level, count: 40, settings, ...extra }).questions;
}

describe('the interval ladder', () => {
  it('has the spec’s six rungs in order', () => {
    expect(INTERVAL_LEVELS.map((level) => level.label)).toEqual([
      'P5 vs P8',
      'Add M3 and P4',
      'All within an octave',
      'Falling',
      'Harmonic',
      'Compound',
    ]);
    expect(MAX_INTERVAL_LEVEL).toBe(6);
  });

  it('starts with P5 vs P8 and adds M3 and P4', () => {
    expect(intervalLevelChoices(1)).toEqual(['P5', 'P8']);
    expect(intervalLevelChoices(2)).toEqual(['M3', 'P4', 'P5', 'P8']);
  });

  it('covers all twelve simple intervals from level 3, and adds compounds at 6', () => {
    expect(intervalLevelChoices(3)).toHaveLength(12);
    expect(intervalLevelChoices(4)).toEqual(intervalLevelChoices(3));
    expect(intervalLevelChoices(5)).toEqual(intervalLevelChoices(3));
    expect(intervalLevelChoices(6)).toHaveLength(18);
    expect(intervalLevelChoices(3)).not.toContain('P1');
  });

  it('orders choices by size', () => {
    for (const spec of INTERVAL_LEVELS) {
      const sizes = intervalLevelChoices(spec.level).map(intervalSemitones);
      expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    }
  });

  it('keeps every starter set inside its level and never a half step apart', () => {
    for (const spec of INTERVAL_LEVELS) {
      const all = intervalLevelChoices(spec.level);
      for (const id of spec.starter) expect(all).toContain(id);
      const opening = unlockOrder(spec, false).slice(0, starterCount(spec, false));
      const sizes = opening.map(intervalSemitones).sort((a, b) => a - b);
      for (let i = 1; i < sizes.length; i += 1) {
        expect((sizes[i] ?? 0) - (sizes[i - 1] ?? 0)).toBeGreaterThan(1);
      }
    }
  });

  it('carries the earned set forward: level 3 opens with level 2’s four plus one', () => {
    expect(intervalUnlockedChoiceIds(3, 0, true)).toEqual(['P5', 'P8', 'M3', 'P4', 'm3']);
  });

  it('clamps odd level values', () => {
    expect(parseIntervalLevel('0')).toBe(1);
    expect(parseIntervalLevel('99')).toBe(6);
    expect(parseIntervalLevel(undefined)).toBe(1);
  });
});

describe('the interval generator', () => {
  it('gives the same questions for the same seed', () => {
    expect(generate(3, 'same')).toEqual(generate(3, 'same'));
    expect(generate(3, 'same')).not.toEqual(generate(3, 'other'));
  });

  it('only asks unlocked intervals', () => {
    const questions = generate(3, 'u', {
      settings: { ...settings, unlockedChoiceIds: ['P5', 'P8', 'm3'] },
    });
    for (const question of questions) {
      expect(['P5', 'P8', 'm3']).toContain(question.correctChoiceId);
      const locked = question.choices.filter((choice) => choice.locked).map((choice) => choice.id);
      expect(locked).toHaveLength(9);
    }
  });

  it('plays exactly the interval it names', () => {
    for (const spec of INTERVAL_LEVELS) {
      for (const question of generate(spec.level, `size-${spec.level}`)) {
        const notes = eventNotes(question.audio).map(midiOf);
        expect(notes).toHaveLength(2);
        const span = Math.abs((notes[1] ?? 0) - (notes[0] ?? 0));
        expect(isIntervalId(question.correctChoiceId)).toBe(true);
        expect(span).toBe(intervalSemitones(question.correctChoiceId as never));
      }
    }
  });

  it('plays rising, falling and harmonic as each level says', () => {
    const direction = (level: number) =>
      generate(level).map((question) => {
        const [first, second] = question.audio;
        if (first?.kind === 'chord') return 'harmonic';
        if (first?.kind === 'note' && second?.kind === 'note') {
          return midiOf(second.note) > midiOf(first.note) ? 'up' : 'down';
        }
        return 'other';
      });

    expect(new Set(direction(1))).toEqual(new Set(['up']));
    expect(new Set(direction(3))).toEqual(new Set(['up']));
    expect(new Set(direction(4))).toEqual(new Set(['down']));
    expect(new Set(direction(5))).toEqual(new Set(['harmonic']));
    expect(new Set(direction(6))).toEqual(new Set(['up', 'down', 'harmonic']));
  });

  it('keeps every note inside the instrument’s sampled range', () => {
    for (const spec of INTERVAL_LEVELS) {
      for (const question of generate(spec.level, `range-${spec.level}`)) {
        const { range } = getInstrument(question.voicing.instrument);
        for (const note of eventNotes([...question.audio, ...question.feedbackAudio])) {
          expect(midiOf(note)).toBeGreaterThanOrEqual(midiOf(range.low));
          expect(midiOf(note)).toBeLessThanOrEqual(midiOf(range.high));
        }
      }
    }
  });

  it('feeds back both notes one at a time and then together', () => {
    const [question] = generate(4);
    const kinds = question?.feedbackAudio.map((event) => event.kind);
    expect(kinds).toEqual(['note', 'note', 'chord']);
  });

  it('has no key reference — the first note is the reference', () => {
    for (const question of generate(2)) {
      expect(question.reference).toEqual([]);
      expect(question.autoPlayReference).toBe(false);
    }
  });

  it('keys spaced review by interval and direction', () => {
    expect(intervalItemKey('M6', 'up')).toBe('intervals:M6');
    expect(intervalItemKey('M6', 'down')).toBe('intervals:M6:down');
    expect(intervalFromItemKey('intervals:M6:harmonic')).toBe('M6');
    expect(intervalFromItemKey('scaleDegrees:3')).toBeNull();
    for (const question of generate(4)) {
      expect(question.itemKey).toBe(`intervals:${question.correctChoiceId}:down`);
    }
  });

  it('favours due items', () => {
    const due = [intervalItemKey('m2', 'up')];
    const withDue = generate(3, 'due', { dueItemKeys: due });
    const without = generate(3, 'due');
    const count = (list: typeof withDue) =>
      list.filter((question) => question.correctChoiceId === 'm2').length;
    expect(count(withDue)).toBeGreaterThan(count(without));
  });

  it('spells out what was played for the feedback bar', () => {
    const [question] = generate(1);
    expect(question?.revealText).toMatch(/^Rising · \S+ → \S+$/);
  });

  it('describes the rung for the Learn tab', () => {
    expect(intervalsGenerator.levelLabel(4)).toBe('Falling');
    expect(intervalLevelSpec(6).directions).toEqual(['up', 'down', 'harmonic']);
  });
});
