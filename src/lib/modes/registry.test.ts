import { describe, expect, it } from 'vitest';

import { INSTRUMENT_IDS } from '../audio/instruments';
import {
  availableModes,
  describeItem,
  getMode,
  modeBySlug,
  modeOfItemKey,
  parseModeLevel,
} from './registry';
import { MODE_IDS, SELF_GRADED_MODE_IDS } from './types';

describe('the mode registry', () => {
  it('lists modes in MODE_IDS order, with unique slugs', () => {
    const modes = availableModes();
    const ids = modes.map((mode) => mode.id);
    expect(ids).toEqual(MODE_IDS.filter((id) => ids.includes(id)));
    expect(new Set(modes.map((mode) => mode.slug)).size).toBe(modes.length);
  });

  it('never includes a self-graded mode', () => {
    const ids: string[] = availableModes().map((mode) => mode.id);
    for (const id of SELF_GRADED_MODE_IDS) expect(ids).not.toContain(id);
    expect(modeBySlug('chord-flashcards')).toBeNull();
  });

  it('finds modes by slug and keeps the old scale-degree URL', () => {
    expect(modeBySlug('scale-degrees')?.id).toBe('scaleDegrees');
    expect(modeBySlug('intervals')?.id).toBe('intervals');
    expect(modeBySlug('nope')).toBeNull();
  });

  it('agrees with each generator on the ladder', () => {
    for (const mode of availableModes()) {
      expect(mode.levels).toHaveLength(mode.generator.maxLevel);
      expect(mode.generator.mode).toBe(mode.id);
      for (const level of mode.levels) {
        expect(mode.levelChoiceCount(level.level)).toBe(level.choiceCount);
        expect(mode.generator.levelLabel(level.level)).toBe(level.label);
      }
    }
  });

  it('generates a valid question at every level, with the unlocked set it reports', () => {
    for (const mode of availableModes()) {
      for (const { level } of mode.levels) {
        for (const carried of [true, false]) {
          const unlocked = mode.unlockedChoiceIds(level, 0, carried);
          expect(unlocked.length).toBe(mode.starterCount(level, carried));
          const { questions } = mode.generator.generate({
            seed: `${mode.id}-${level}`,
            level,
            count: 12,
            settings: { instruments: INSTRUMENT_IDS, unlockedChoiceIds: unlocked },
          });
          for (const question of questions) {
            const answers = question.parts
              ? question.parts.map((part) => part.correctChoiceId)
              : [question.correctChoiceId];
            for (const answer of answers) expect(unlocked).toContain(answer);
            expect(modeOfItemKey(question.itemKey)?.id).toBe(mode.id);
          }
        }
      }
    }
  });

  it('describes items from their key alone', () => {
    expect(describeItem('scaleDegrees:b3')).toMatchObject({ label: '♭3', sublabel: 'Me' });
    expect(describeItem('intervals:M6:down')).toMatchObject({ label: 'M6', sublabel: 'Major 6th' });
    expect(describeItem('mystery:x').label).toBe('x');
  });

  it('clamps a URL level onto the mode’s ladder', () => {
    const intervals = getMode('intervals');
    expect(parseModeLevel(intervals, '3')).toBe(3);
    expect(parseModeLevel(intervals, '42')).toBe(intervals.generator.maxLevel);
    expect(parseModeLevel(intervals, 'abc')).toBe(1);
  });
});
