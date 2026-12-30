import { describe, expect, it } from 'vitest';

import { computeStreak, localDay } from './streak';

/** Every day from `from` to `to`, inclusive. */
function range(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

// Monday 2026-12-07 to Sunday 2026-12-13 is one week.
describe('counting', () => {
  it('starts at zero', () => {
    expect(computeStreak([], '2026-12-10')).toEqual({
      current: 0,
      best: 0,
      activeToday: false,
      freezeAvailable: true,
      frozenDays: [],
    });
  });

  it('counts consecutive days, including today', () => {
    const streak = computeStreak(range('2026-12-07', '2026-12-10'), '2026-12-10');
    expect(streak).toMatchObject({ current: 4, best: 4, activeToday: true });
  });

  it('does not count today against you while it is still today', () => {
    const streak = computeStreak(range('2026-12-07', '2026-12-09'), '2026-12-10');
    expect(streak).toMatchObject({ current: 3, activeToday: false, freezeAvailable: true });
  });

  it('counts a day once however often it is recorded, in any order', () => {
    const days = ['2026-12-09', '2026-12-08', '2026-12-09', '2026-12-08'];
    expect(computeStreak(days, '2026-12-09').current).toBe(2);
  });

  it('gives the same answer when an offline day arrives late', () => {
    const synced = ['2026-12-07', '2026-12-09'];
    expect(computeStreak(synced, '2026-12-09').current).toBe(2);
    expect(computeStreak([...synced, '2026-12-08'], '2026-12-09')).toMatchObject({
      current: 3,
      freezeAvailable: true,
    });
  });

  it('crosses months, years and leap days', () => {
    expect(computeStreak(range('2027-12-30', '2028-01-02'), '2028-01-02').current).toBe(4);
    expect(computeStreak(range('2028-02-27', '2028-03-01'), '2028-03-01').current).toBe(4);
  });

  it('remembers the best run after it ends', () => {
    const days = [...range('2026-11-01', '2026-11-10'), '2026-12-09', '2026-12-10'];
    expect(computeStreak(days, '2026-12-10')).toMatchObject({ current: 2, best: 10 });
  });
});

describe('freezes', () => {
  it('saves one missed day without adding to the count', () => {
    const streak = computeStreak(['2026-12-07', '2026-12-08', '2026-12-10'], '2026-12-10');
    expect(streak).toMatchObject({
      current: 3,
      frozenDays: ['2026-12-09'],
      freezeAvailable: false,
    });
  });

  it('is used as soon as the missed day is over, without waiting for a return', () => {
    const streak = computeStreak(['2026-12-07', '2026-12-08'], '2026-12-10');
    expect(streak).toMatchObject({
      current: 2,
      frozenDays: ['2026-12-09'],
      freezeAvailable: false,
    });
  });

  it('runs out: a second missed day in the week ends the streak', () => {
    expect(computeStreak(['2026-12-07', '2026-12-08'], '2026-12-11').current).toBe(0);
    const days = ['2026-12-07', '2026-12-09', '2026-12-11'];
    expect(computeStreak(days, '2026-12-11')).toMatchObject({ current: 1, best: 2 });
  });

  it('comes back on Monday', () => {
    // Misses Wednesday, then the following Tuesday.
    const days = ['2026-12-07', '2026-12-08', ...range('2026-12-10', '2026-12-14'), '2026-12-16'];
    const streak = computeStreak(days, '2026-12-16');
    expect(streak.current).toBe(8);
    expect(streak.frozenDays).toEqual(['2026-12-09', '2026-12-15']);
    expect(computeStreak(days, '2026-12-21').freezeAvailable).toBe(true);
  });

  it('covers Sunday and Monday, which are two different weeks', () => {
    const streak = computeStreak(
      [...range('2026-12-10', '2026-12-12'), '2026-12-15'],
      '2026-12-15',
    );
    expect(streak).toMatchObject({ current: 4, frozenDays: ['2026-12-13', '2026-12-14'] });
  });

  it('is not wasted on a gap it cannot cover', () => {
    const streak = computeStreak(['2026-12-07', '2026-12-11'], '2026-12-11');
    expect(streak).toMatchObject({ current: 1, freezeAvailable: true });
  });

  it('is not handed out twice in a week by starting a new streak', () => {
    // Tuesday frozen, Thursday and Friday break it, Saturday starts again, Sunday missed.
    const days = ['2026-12-07', '2026-12-09', '2026-12-12'];
    expect(computeStreak(days, '2026-12-12').current).toBe(1);
    expect(computeStreak(days, '2026-12-14').current).toBe(0);
  });
});

describe('time zones', () => {
  const instant = new Date('2026-12-30T04:30:00Z');

  it('uses the local day, not the UTC one', () => {
    expect(localDay(instant, 'UTC')).toBe('2026-12-30');
    expect(localDay(instant, 'America/Los_Angeles')).toBe('2026-12-29');
    expect(localDay(instant, 'Asia/Tokyo')).toBe('2026-12-30');
    expect(localDay(new Date('2026-12-29T10:30:00Z'), 'Pacific/Kiritimati')).toBe('2026-12-30');
    expect(localDay(new Date('2026-12-29T18:20:00Z'), 'Asia/Kolkata')).toBe('2026-12-29');
    expect(localDay(new Date('2026-12-29T18:40:00Z'), 'Asia/Kolkata')).toBe('2026-12-30');
  });

  it('keeps a streak for someone practising every evening in Los Angeles', () => {
    // 9pm local is already the next day in UTC.
    const days = [27, 28, 29].map((d) =>
      localDay(new Date(`2026-12-${d + 1}T05:00:00Z`), 'America/Los_Angeles'),
    );
    expect(days).toEqual(['2026-12-27', '2026-12-28', '2026-12-29']);
    expect(computeStreak(days, '2026-12-29').current).toBe(3);
  });

  it('ignores a day that has not arrived yet after flying west', () => {
    const days = ['2026-12-08', '2026-12-09', '2026-12-10'];
    expect(computeStreak(days, '2026-12-09')).toMatchObject({ current: 2, activeToday: true });
    expect(computeStreak(days, '2026-12-10').current).toBe(3);
  });
});

describe('daylight saving', () => {
  it.each([
    // Clocks go forward on 14 March 2027 (a 23-hour day) and back on 7 November (25 hours).
    ['spring forward', ['2027-03-14T04:30:00Z', '2027-03-15T03:30:00Z', '2027-03-16T03:30:00Z']],
    ['fall back', ['2027-11-07T03:30:00Z', '2027-11-08T04:30:00Z', '2027-11-09T04:30:00Z']],
  ])('counts three late evenings in New York across %s', (_, instants) => {
    const days = instants.map((at) => localDay(new Date(at), 'America/New_York'));
    expect(new Set(days).size).toBe(3);
    const today = days[2]!;
    expect(computeStreak(days, today)).toMatchObject({ current: 3, frozenDays: [] });
  });

  it('gives both 1:30am readings of the repeated hour the same day', () => {
    expect(localDay(new Date('2027-11-07T05:30:00Z'), 'America/New_York')).toBe('2027-11-07');
    expect(localDay(new Date('2027-11-07T06:30:00Z'), 'America/New_York')).toBe('2027-11-07');
  });

  it('spends one freeze, not two, on a missed 23-hour day', () => {
    const streak = computeStreak(['2027-03-13', '2027-03-15'], '2027-03-15');
    expect(streak).toMatchObject({ current: 2, frozenDays: ['2027-03-14'] });
  });
});
