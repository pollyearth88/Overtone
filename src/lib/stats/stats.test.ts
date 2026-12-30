import { describe, expect, it, vi } from 'vitest';

import type { DataStore, HistoryAnswer } from '../data/types';
import { activityWeeks } from './activity';
import { labelledSlots, linePlot, nearestPoint, secondsScale } from './chart';
import { axisLabel, bucketLabel, dayLabel, itemName, rangeLabel } from './labels';
import { loadStats } from './load';
import { parseRange, readSince } from './range';

describe('ranges', () => {
  it('reads the address, and falls back on nonsense', () => {
    expect(parseRange('90d')).toBe('90d');
    expect(parseRange('all')).toBe('all');
    for (const value of [null, '', '7d', 'toString']) expect(parseRange(value)).toBe('30d');
  });

  it('reads far enough back to compare', () => {
    const now = new Date('2026-12-30T12:00:00Z');
    expect(readSince('30d', now)).toBe('2026-10-30T12:00:00.000Z');
    expect(readSince('all', now)).toBeUndefined();
  });
});

describe('activityWeeks', () => {
  it('is twelve Monday weeks ending in this one, with the future blank', () => {
    // 2026-12-30 is a Wednesday.
    const weeks = activityWeeks(
      ['2026-12-30', '2026-12-28', '2026-10-12', '2026-10-11'],
      '2026-12-30',
    );
    expect(weeks).toHaveLength(12);
    expect(weeks[0]).toMatchObject({ start: '2026-10-12', practised: 1 });
    const last = weeks[11];
    expect(last?.start).toBe('2026-12-28');
    expect(last?.days.map((day) => day?.practised ?? null)).toEqual([
      true,
      false,
      true,
      null,
      null,
      null,
      null,
    ]);
    expect(last?.days[2]?.today).toBe(true);
    expect(last?.practised).toBe(2);
  });

  it('fits a whole week when today is Sunday', () => {
    expect(activityWeeks([], '2026-12-13').at(-1)?.days.every(Boolean)).toBe(true);
  });
});

describe('charts', () => {
  const box = { left: 0, right: 100, top: 0, bottom: 50 };

  it('breaks the line at gaps instead of dropping to zero', () => {
    const { points, runs } = linePlot([null, 1, 0.5, null, 0], 1, box);
    expect(points.map(({ index }) => index)).toEqual([1, 2, 4]);
    expect(runs.map((run) => run.map(({ y }) => y))).toEqual([[0, 25], [50]]);
  });

  it('puts a lone point in the middle', () => {
    expect(linePlot([0.5], 1, box).points).toEqual([{ index: 0, value: 0.5, x: 50, y: 25 }]);
    expect(linePlot([null], 1, box)).toEqual({ points: [], runs: [] });
  });

  it('starts seconds at zero and ends on a round number', () => {
    expect(secondsScale(1.4)).toEqual({ max: 2, ticks: [0, 1, 2] });
    expect(secondsScale(2.1).max).toBe(4);
    expect(secondsScale(0).max).toBe(2);
    expect(secondsScale(5000).max).toBeGreaterThanOrEqual(5000);
  });

  it('finds the closest point', () => {
    const { points } = linePlot([1, null, null, 1], 1, box);
    expect(nearestPoint(points, 40)?.index).toBe(0);
    expect(nearestPoint(points, 60)?.index).toBe(3);
    expect(nearestPoint([], 60)).toBeNull();
  });

  it('labels the ends and a couple between', () => {
    expect(labelledSlots(30)).toEqual([0, 10, 19, 29]);
    expect(labelledSlots(2)).toEqual([0, 1]);
  });
});

describe('labels', () => {
  it('writes dates, with the year only when it isn’t this one', () => {
    expect(dayLabel('2026-12-07', '2026-12-30')).toBe('Dec 7');
    expect(rangeLabel('2026-12-28', '2027-01-03', '2027-01-03')).toBe('Dec 28, 2026 – Jan 3');
    expect(rangeLabel('2026-12-07', '2026-12-07', '2026-12-30')).toBe('Dec 7');
    const month = { start: '2026-02-01', end: '2026-02-28', totals: null };
    expect(bucketLabel(month, 'month', '2026-12-30')).toBe('Feb 2026');
    expect(axisLabel(month, 'month')).toBe('Feb ’26');
  });

  it('names items, and which way an interval goes', () => {
    expect(itemName('scaleDegrees:b7')).toBe('♭7 · Te');
    expect(itemName('intervals:M6')).toBe('M6 · Major 6th');
    expect(itemName('intervals:M6:down')).toBe('M6 · Major 6th, falling');
    expect(itemName('intervals:M6:harmonic')).toBe('M6 · Major 6th, together');
  });
});

describe('loadStats', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  const at = (answeredAt: string): HistoryAnswer => ({
    itemKey: 'chords:maj',
    chosenId: 'maj',
    correctId: 'maj',
    correct: true,
    responseMs: 900,
    answeredAt,
  });
  function storeWith(answers: Record<string, HistoryAnswer[]>, days: string[] = []) {
    const listAnswers = vi.fn(async ({ mode }: { mode: string }) => answers[mode] ?? []);
    const store = {
      listAnswers,
      listActiveDays: async () => days,
      getRecentAnswers: async ({ mode }: { mode: string }) => (answers[mode] ?? []).slice(-1),
    };
    return { store: store as unknown as DataStore, listAnswers };
  }
  const input = { mode: null, range: '30d', now, timeZone: 'UTC' } as const;

  it('knows someone new', async () => {
    const view = await loadStats(storeWith({}).store, input);
    expect(view).toMatchObject({
      brandNew: true,
      mode: 'scaleDegrees',
      history: null,
      everPractised: false,
    });
  });

  it('opens on the mode practised last, whatever format its date is in', async () => {
    const { store } = storeWith({
      intervals: [at('2026-12-29T23:00:00.000Z')],
      chords: [at('2026-12-30T01:00:00+00:00')],
    });
    const view = await loadStats(store, input);
    expect(view).toMatchObject({ mode: 'chords', brandNew: false, everPractised: true });
    expect(view.history?.totals.seen).toBe(1);
  });

  it('tells an empty range from an empty mode', async () => {
    const { store } = storeWith({ chords: [at('2026-01-05T12:00:00Z')] });
    expect(await loadStats(store, { ...input, mode: 'chords' })).toMatchObject({
      history: null,
      everPractised: true,
    });
    expect(await loadStats(store, { ...input, mode: 'intervals' })).toMatchObject({
      history: null,
      everPractised: false,
      brandNew: false,
    });
  });

  it('isn’t new after a daily challenge, which saves a day but no answers', async () => {
    const view = await loadStats(storeWith({}, ['2026-12-30']).store, input);
    expect(view.brandNew).toBe(false);
    expect(view.streaks).toHaveLength(1);
  });

  it('never reads the self-graded flashcards', async () => {
    const { store, listAnswers } = storeWith({ 'chord-flashcards': [at('2026-12-30T01:00:00Z')] });
    expect((await loadStats(store, input)).brandNew).toBe(true);
    expect(listAnswers.mock.calls.map(([query]) => query.mode)).toEqual(['scaleDegrees']);
  });
});
