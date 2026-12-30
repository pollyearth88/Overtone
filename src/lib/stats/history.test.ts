import { describe, expect, it } from 'vitest';

import type { HistoryAnswer } from '../data/types';
import { MIN_ATTEMPTS, modeHistory, weakestOf } from './history';

function answer(answeredAt: string, extra: Partial<HistoryAnswer> = {}): HistoryAnswer {
  return {
    itemKey: 'scaleDegrees:3',
    chosenId: '3',
    correctId: '3',
    correct: true,
    responseMs: 1000,
    answeredAt,
    ...extra,
  };
}
const wrong = { correct: false, chosenId: '4' };
const times = (count: number, make: (index: number) => HistoryAnswer) =>
  Array.from({ length: count }, (_, index) => make(index));

const UTC = 'UTC';
const TODAY = '2026-12-30';

describe('modeHistory', () => {
  it('is null with nothing to show, in every range', () => {
    for (const range of ['30d', '90d', 'all'] as const) {
      expect(modeHistory([], range, TODAY, UTC)).toBeNull();
    }
    expect(modeHistory([answer('2026-10-01T12:00:00Z')], '30d', TODAY, UTC)).toBeNull();
  });

  it('handles a single answer', () => {
    const history = modeHistory([answer('2026-12-30T12:00:00Z', wrong)], 'all', TODAY, UTC);
    expect(history).toMatchObject({
      totals: { seen: 1, accuracy: 0, medianMs: 1000 },
      change: null,
      grain: 'day',
      weakest: [],
      enoughToJudge: false,
    });
    expect(history?.buckets).toHaveLength(1);
  });

  it('gives 30 days a point a day, with gaps where there was no practice', () => {
    const history = modeHistory(
      [
        answer('2026-12-01T00:00:00Z'),
        answer('2026-12-28T12:00:00Z', { responseMs: 3000 }),
        answer('2026-12-28T13:00:00Z', { ...wrong, responseMs: 5000 }),
        answer('2026-11-30T23:59:59Z', wrong),
      ],
      '30d',
      TODAY,
      UTC,
    );
    expect(history?.buckets).toHaveLength(30);
    expect(history?.buckets[0]).toEqual({
      start: '2026-12-01',
      end: '2026-12-01',
      totals: { seen: 1, accuracy: 1, medianMs: 1000 },
    });
    expect(history?.buckets[1]?.totals).toBeNull();
    expect(history?.buckets[27]?.totals).toEqual({ seen: 2, accuracy: 0.5, medianMs: 4000 });
    expect(history?.totals.seen).toBe(3);
  });

  it('gives 90 days a point a week, Monday to Sunday, cut off at both ends', () => {
    const history = modeHistory([answer('2026-12-30T12:00:00Z')], '90d', TODAY, UTC);
    const buckets = history?.buckets ?? [];
    // 2026-10-02 is a Friday.
    expect(buckets[0]).toMatchObject({ start: '2026-10-02', end: '2026-10-04' });
    expect(buckets[1]).toMatchObject({ start: '2026-10-05', end: '2026-10-11' });
    expect(buckets.at(-1)).toMatchObject({ start: '2026-12-28', end: '2026-12-30' });
    expect(buckets.at(-1)?.totals?.seen).toBe(1);
  });

  it.each([
    ['2026-12-20', 'day'],
    ['2026-09-01', 'week'],
    ['2025-11-15', 'month'],
  ])('starts All at the first answer: from %s, by %s', (first, grain) => {
    const history = modeHistory([answer(`${first}T12:00:00Z`)], 'all', TODAY, UTC);
    expect(history?.grain).toBe(grain);
    expect(history?.buckets[0]?.start).toBe(first);
    expect(history?.buckets.at(-1)?.end).toBe(TODAY);
    expect(history?.change).toBeNull();
  });

  it('uses calendar months', () => {
    const history = modeHistory([answer('2026-01-31T12:00:00Z')], 'all', '2026-12-05', UTC);
    expect(history?.buckets.slice(0, 3).map(({ start, end }) => [start, end])).toEqual([
      ['2026-01-31', '2026-01-31'],
      ['2026-02-01', '2026-02-28'],
      ['2026-03-01', '2026-03-31'],
    ]);
    expect(history?.buckets).toHaveLength(12);
  });

  it('puts an answer on the day it was where the person is', () => {
    const late = [answer('2026-12-30T04:30:00Z')];
    const dayIn = (zone: string) =>
      modeHistory(late, '30d', TODAY, zone)?.buckets.find(({ totals }) => totals)?.start;
    expect(dayIn('America/New_York')).toBe('2026-12-29');
    expect(dayIn('Asia/Kolkata')).toBe('2026-12-30');
    // A quarter-hour offset: 18:14 and 18:15 UTC are either side of midnight.
    const nepal = modeHistory(
      [answer('2026-12-29T18:14:59Z'), answer('2026-12-29T18:15:00Z')],
      '30d',
      TODAY,
      'Asia/Kathmandu',
    );
    expect(nepal?.buckets.slice(-2).map(({ totals }) => totals?.seen)).toEqual([1, 1]);
  });

  it('has one point for each day the clocks change', () => {
    const zone = 'America/New_York';
    // 23 hours long, then 25.
    for (const [day, next] of [
      ['2026-03-08', '2026-03-09T04:00:00Z'],
      ['2026-11-01', '2026-11-02T05:00:00Z'],
    ] as const) {
      const lastMinute = new Date(Date.parse(next) - 60_000).toISOString();
      const history = modeHistory(
        [answer(`${day}T06:00:00Z`), answer(lastMinute), answer(next)],
        '30d',
        next.slice(0, 10),
        zone,
      );
      expect(history?.buckets).toHaveLength(30);
      expect(history?.buckets.slice(-2).map(({ totals }) => totals?.seen)).toEqual([2, 1]);
    }
  });

  it('compares with the same number of days before', () => {
    const answers = [
      ...times(10, (i) => answer('2026-12-15T12:00:00Z', i < 1 ? wrong : {})),
      ...times(10, (i) =>
        answer('2026-11-15T12:00:00Z', { ...(i < 4 ? wrong : {}), responseMs: 1500 }),
      ),
      // Before the earlier period.
      ...times(50, () => answer('2026-10-15T12:00:00Z', wrong)),
    ];
    expect(modeHistory(answers, '30d', TODAY, UTC)?.change).toEqual({
      accuracyPoints: 30,
      medianMs: -500,
    });
  });

  it('doesn’t compare with a handful of answers', () => {
    const answers = [
      ...times(10, () => answer('2026-12-15T12:00:00Z')),
      ...times(9, () => answer('2026-11-15T12:00:00Z', wrong)),
    ];
    expect(modeHistory(answers, '30d', TODAY, UTC)?.change).toBeNull();
  });
});

describe('weakestOf', () => {
  const item = (itemKey: string, right: number, wrongIds: string[], responseMs = 1000) => {
    const correctId = itemKey.split(':')[1] ?? '';
    const base = { itemKey, correctId, responseMs };
    return [
      ...times(right, () => answer(`${TODAY}T12:00:00Z`, { ...base, chosenId: correctId })),
      ...wrongIds.map((chosenId) =>
        answer(`${TODAY}T12:00:00Z`, { ...base, chosenId, correct: false }),
      ),
    ];
  };

  it('ranks by accuracy, then slowest first, and counts what each is confused with', () => {
    const { weakest } = weakestOf([
      ...item('scaleDegrees:2', 2, ['1', '3'], 1000),
      ...item('scaleDegrees:6', 2, ['5', '5'], 2000),
      ...item('scaleDegrees:b7', 1, ['6', '7', '6']),
      ...item('scaleDegrees:1', 9, []),
    ]);
    expect(weakest.map(({ itemKey }) => itemKey)).toEqual([
      'scaleDegrees:b7',
      'scaleDegrees:6',
      'scaleDegrees:2',
    ]);
    expect(weakest[0]).toMatchObject({
      seen: 4,
      accuracy: 0.25,
      confusedWith: [
        { id: '6', count: 2 },
        { id: '7', count: 1 },
      ],
    });
  });

  it('leaves out items that have hardly come up', () => {
    const rare = item('scaleDegrees:b2', 0, Array<string>(MIN_ATTEMPTS - 1).fill('1'));
    expect(weakestOf(rare)).toEqual({ weakest: [], enoughToJudge: false });
    expect(weakestOf(item('scaleDegrees:1', MIN_ATTEMPTS, []))).toEqual({
      weakest: [],
      enoughToJudge: true,
    });
  });

  it('keeps a falling interval apart from the same one rising', () => {
    const { weakest } = weakestOf([
      ...item('intervals:M6', 3, ['m6']),
      ...item('intervals:M6:down', 1, ['P5', 'P5', 'm6']),
    ]);
    expect(weakest.map(({ itemKey, seen }) => [itemKey, seen])).toEqual([
      ['intervals:M6:down', 4],
      ['intervals:M6', 4],
    ]);
  });

  it('counts each part of a progression as its own item', () => {
    const { weakest } = weakestOf([
      ...item('progressions:vi', 2, ['IV', 'IV']),
      ...item('progressions:I', 4, []),
    ]);
    expect(weakest).toMatchObject([
      { itemKey: 'progressions:vi', confusedWith: [{ id: 'IV', count: 2 }] },
    ]);
  });

  it('stops at five', () => {
    const all = ['1', '2', '3', '4', '5', '6'].flatMap((id) =>
      item(`scaleDegrees:${id}`, 3, ['7']),
    );
    expect(weakestOf(all).weakest).toHaveLength(5);
  });
});
