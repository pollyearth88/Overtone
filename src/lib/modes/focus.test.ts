import { describe, expect, it } from 'vitest';

import { INSTRUMENT_IDS } from '../audio/instruments';
import { focusHref, parseFocusItems, planFocus } from './focus';
import { availableModes, getMode } from './registry';
import type { ModeId, Question } from './types';

const settings = { instruments: INSTRUMENT_IDS };
const items = (question: Question) =>
  question.parts?.map((part) => part.itemKey) ?? [question.itemKey];

function plan(mode: ModeId, itemKeys: string[], level = 1, seed = 'focus') {
  const definition = getMode(mode);
  return planFocus(definition, {
    itemKeys,
    seed,
    count: definition.sessionLength.practice,
    settings,
    level,
    unlockedChoiceIds: definition.unlockedChoiceIds(level, undefined, false),
  });
}

describe('planFocus', () => {
  it('asks only the chosen items, about equally often', () => {
    const questions = plan('scaleDegrees', ['scaleDegrees:2', 'scaleDegrees:7'], 4);
    expect(questions).toHaveLength(20);
    const twos = questions.filter((q) => q.itemKey === 'scaleDegrees:2').length;
    expect(questions.every((q) => ['2', '7'].includes(q.correctChoiceId))).toBe(true);
    expect(twos).toBe(10);
    // Not a pattern anyone could answer from.
    const order = (seed: string) =>
      plan('scaleDegrees', ['scaleDegrees:2', 'scaleDegrees:7'], 4, seed)
        .map((q) => q.correctChoiceId)
        .join('');
    expect(order('a')).not.toBe(order('b'));
  });

  it('still offers the other answers, so the question is a real one', () => {
    const [question] = plan('scaleDegrees', ['scaleDegrees:2'], 4);
    expect(question!.choices.filter((choice) => !choice.locked).length).toBeGreaterThan(1);
  });

  it('finds items on other levels', () => {
    // Falling and harmonic intervals are asked further up the ladder.
    const keys = ['intervals:P5:down', 'intervals:M3:harmonic'];
    const questions = plan('intervals', keys, 1);
    expect(new Set(questions.map((q) => q.itemKey))).toEqual(new Set(keys));
  });

  it.each(['progressions', 'dictation'] as const)(
    'puts a chosen item in every %s question',
    (mode) => {
      const key = mode === 'progressions' ? 'progressions:IV' : 'dictation:3';
      const questions = plan(mode, [key], 1);
      expect(questions).toHaveLength(getMode(mode).sessionLength.practice);
      expect(questions.every((question) => items(question).includes(key))).toBe(true);
    },
  );

  it('plays the cadence first even on the level that otherwise withholds it', () => {
    const questions = plan('scaleDegrees', ['scaleDegrees:6'], 8);
    expect(questions[0]?.autoPlayReference).toBe(true);
  });

  it('gives the same session for the same seed, with unique ids', () => {
    const once = plan('chords', ['chords:min', 'chords:maj'], 1);
    expect(plan('chords', ['chords:min', 'chords:maj'], 1)).toEqual(once);
    expect(plan('chords', ['chords:min', 'chords:maj'], 1, 'other')).not.toEqual(once);
    expect(new Set(once.map((q) => q.id)).size).toBe(once.length);
  });

  it('has nothing to ask for items that don’t exist', () => {
    expect(plan('chords', ['chords:nonsense'])).toEqual([]);
    expect(plan('chords', [])).toEqual([]);
  });

  it('can reach every item every level asks', () => {
    for (const definition of availableModes()) {
      for (const { level } of definition.levels) {
        const { questions } = definition.generator.generate({
          seed: 'all',
          level,
          count: 40,
          settings,
        });
        const key = items(questions[7]!)[0]!;
        const planned = plan(definition.id, [key], 1);
        expect(planned.length, `${key} from level ${level}`).toBeGreaterThan(0);
        expect(planned.every((question) => items(question).includes(key))).toBe(true);
      }
    }
  });
});

describe('the link', () => {
  it('survives a round trip', () => {
    const definition = getMode('intervals');
    const keys = ['intervals:m3', 'intervals:TT:down'];
    const url = new URL(focusHref(definition, keys), 'https://x.test');
    expect(url.pathname).toBe('/drill/focus');
    expect(parseFocusItems(definition, url.searchParams.get('items')!)).toEqual(keys);
  });

  it('drops items from other modes and junk', () => {
    const definition = getMode('chords');
    expect(parseFocusItems(definition, 'chords:maj,intervals:P5,,<script>')).toEqual([
      'chords:maj',
    ]);
    expect(parseFocusItems(definition, undefined)).toEqual([]);
  });
});
