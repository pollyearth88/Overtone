import { describe, expect, it } from 'vitest';

import { createRng } from '../rng';
import {
  carriesForward,
  clampLevel,
  levelItems,
  pickFavouringDue,
  starterCount,
  unlockOrder,
  unlockedIds,
  type LadderLevel,
} from './ladder';

const LEVELS: LadderLevel[] = [
  { level: 1, label: 'a', detail: '', carried: [], introduces: ['a', 'b'], starter: ['a', 'b'] },
  {
    level: 2,
    label: 'b',
    detail: '',
    carried: ['a', 'b'],
    introduces: ['c', 'd'],
    starter: ['a', 'c'],
  },
  {
    level: 3,
    label: 'c',
    detail: '',
    carried: ['a', 'b', 'c', 'd'],
    introduces: [],
    starter: ['a', 'd'],
  },
];

const [one, two, three] = LEVELS as [LadderLevel, LadderLevel, LadderLevel];

describe('ladder', () => {
  it('clamps levels onto the ladder', () => {
    expect(clampLevel(LEVELS, 0)).toBe(1);
    expect(clampLevel(LEVELS, 9)).toBe(3);
    expect(clampLevel(LEVELS, Number.NaN)).toBe(1);
    expect(clampLevel(LEVELS, 2.7)).toBe(2);
  });

  it('carries forward only from a mastered level below', () => {
    expect(carriesForward(1, [])).toBe(true);
    expect(carriesForward(2, [])).toBe(false);
    expect(carriesForward(2, [1])).toBe(true);
    expect(carriesForward(3, [1])).toBe(false);
  });

  it('orders carried items first, then new ones, when earned', () => {
    expect(unlockOrder(two, true)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('puts the starter set first on a cold open', () => {
    expect(unlockOrder(two, false)).toEqual(['a', 'c', 'b', 'd']);
  });

  it('opens with everything carried plus one new item when earned', () => {
    expect(starterCount(two, true)).toBe(3);
    // Nothing new: everything carried, nothing more.
    expect(starterCount(three, true)).toBe(4);
  });

  it('opens a level that carries nothing with its starter set either way', () => {
    const fresh: LadderLevel = {
      level: 4,
      label: 'd',
      detail: '',
      carried: [],
      introduces: ['x', 'y', 'z'],
      starter: ['x', 'y', 'z'],
    };
    expect(starterCount(fresh, true)).toBe(3);
    expect(starterCount(fresh, false)).toBe(3);
    expect(unlockOrder(fresh, true)).toEqual(unlockOrder(fresh, false));
  });

  it('opens with the starter set when cold, never below two', () => {
    expect(starterCount(two, false)).toBe(2);
    expect(starterCount({ ...one, starter: ['a'] }, false)).toBe(2);
  });

  it('derives the unlocked set from a count, floored at the starter count', () => {
    expect(unlockedIds(two, 1, true)).toEqual(['a', 'b', 'c']);
    expect(unlockedIds(two, 4, true)).toEqual(['a', 'b', 'c', 'd']);
    expect(unlockedIds(two, 99, false)).toEqual(['a', 'c', 'b', 'd']);
    // No count means "everything", in unlock order — what a test asks.
    expect(unlockedIds(two, undefined, false)).toEqual(['a', 'c', 'b', 'd']);
    expect(levelItems(two)).toHaveLength(4);
  });

  it('leans toward due items without ever picking outside the pool', () => {
    const rng = createRng('due');
    const picks = Array.from({ length: 400 }, () =>
      pickFavouringDue(rng, ['a', 'b', 'c', 'd'], (id) => id === 'd', 0.6),
    );
    const share = picks.filter((id) => id === 'd').length / picks.length;
    // 0.6 + 0.4 / 4 = 0.7 expected.
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.8);
    expect(new Set(picks).size).toBe(4);
  });

  it('falls back to the whole pool when nothing is due', () => {
    const rng = createRng('none-due');
    const picks = Array.from({ length: 50 }, () =>
      pickFavouringDue(rng, ['a', 'b'], () => false, 1),
    );
    expect(new Set(picks)).toEqual(new Set(['a', 'b']));
  });
});
