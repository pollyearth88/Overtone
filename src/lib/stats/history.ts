/**
 * One mode's answers turned into what the Stats tab shows. Pure: the clock and
 * the time zone come in as arguments.
 */

import type { HistoryAnswer } from '../data/types';
import { accuracyOf, median } from '../learning/adaptive';
import { itemBreakdown, type ItemBreakdown } from '../learning/mastery';
import { addDays, daysBetween, localDay, startOfWeek } from '../streaks/streak';
import { RANGE_DAYS, type StatsRange } from './range';

export interface Totals {
  seen: number;
  /** 0-1. */
  accuracy: number;
  medianMs: number;
}

/** What one point on a chart covers. */
export type Grain = 'day' | 'week' | 'month';

export interface Bucket {
  /** First and last local days, both included. */
  start: string;
  end: string;
  /** `null` when nothing was answered: a gap, not a zero. */
  totals: Totals | null;
}

export interface Change {
  /** Percentage points, positive for better. */
  accuracyPoints: number;
  /** Negative for faster. */
  medianMs: number;
}

export interface ModeHistory {
  totals: Totals;
  /** Against the same number of days before. `null` when there is too little to compare. */
  change: Change | null;
  grain: Grain;
  buckets: Bucket[];
  weakest: ItemBreakdown[];
  /** Whether any item came up often enough to judge. */
  enoughToJudge: boolean;
}

/** Below this an item's accuracy says more about luck than about the item. */
export const MIN_ATTEMPTS = 4;
export const WEAKEST_COUNT = 5;
/** Answers each period needs before the two are compared. */
export const MIN_COMPARABLE = 10;

const QUARTER_HOUR_MS = 900_000;

/**
 * `localDay` for many timestamps. Every time zone's offset is a multiple of 15
 * minutes, so one lookup per quarter hour is enough, and it's a slow lookup.
 */
function dayReader(timeZone: string | undefined): (iso: string) => string {
  const known = new Map<number, string>();
  return (iso) => {
    const slot = Math.floor(Date.parse(iso) / QUARTER_HOUR_MS);
    const day = known.get(slot) ?? localDay(new Date(slot * QUARTER_HOUR_MS), timeZone);
    known.set(slot, day);
    return day;
  };
}

export function totalsOf(answers: readonly HistoryAnswer[]): Totals | null {
  const accuracy = accuracyOf(answers);
  const medianMs = median(answers.map((answer) => answer.responseMs));
  if (accuracy === null || medianMs === null) return null;
  return { seen: answers.length, accuracy, medianMs };
}

function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

function startOfNext(day: string, grain: Grain): string {
  if (grain === 'day') return addDays(day, 1);
  if (grain === 'week') return addDays(startOfWeek(day), 7);
  return startOfMonth(addDays(startOfMonth(day), 31));
}

function grainFor(range: StatsRange, span: number): Grain {
  if (range === '30d') return 'day';
  if (range === '90d') return 'week';
  if (span <= 30) return 'day';
  return span <= 182 ? 'week' : 'month';
}

/** Weeks run Monday to Sunday and months are calendar months, cut off at both ends of the range. */
function emptyBuckets(from: string, to: string, grain: Grain): Bucket[] {
  const buckets: Bucket[] = [];
  for (let start = from; start <= to; start = startOfNext(start, grain)) {
    const end = addDays(startOfNext(start, grain), -1);
    buckets.push({ start, end: end < to ? end : to, totals: null });
  }
  return buckets;
}

/**
 * The items most worth practising: missed at least once, least accurate first,
 * then slowest. Grouped by item rather than by answer, because a falling sixth
 * and a rising one are different skills with the same answer.
 */
export function weakestOf(answers: readonly HistoryAnswer[]): {
  weakest: ItemBreakdown[];
  enoughToJudge: boolean;
} {
  const judged = itemBreakdown(
    answers.map((answer) => ({ ...answer, correctId: answer.itemKey })),
  ).filter((item) => item.seen >= MIN_ATTEMPTS);
  return {
    enoughToJudge: judged.length > 0,
    weakest: judged
      .filter((item) => item.accuracy < 1)
      .sort((a, b) => a.accuracy - b.accuracy || b.medianMs - a.medianMs)
      .slice(0, WEAKEST_COUNT),
  };
}

/** `null` when nothing was answered in the range. */
export function modeHistory(
  answers: readonly HistoryAnswer[],
  range: StatsRange,
  today: string,
  timeZone?: string,
): ModeHistory | null {
  const dayOf = dayReader(timeZone);
  const dated = answers
    .map((answer) => ({ answer, day: dayOf(answer.answeredAt) }))
    .filter(({ day }) => day <= today)
    .sort((a, b) => a.day.localeCompare(b.day));

  const days = RANGE_DAYS[range];
  const from = days === null ? dated[0]?.day : addDays(today, 1 - days);
  if (from === undefined) return null;

  const inRange = dated.filter(({ day }) => day >= from);
  const totals = totalsOf(inRange.map(({ answer }) => answer));
  if (!totals) return null;

  const grain = grainFor(range, daysBetween(from, today) + 1);
  const buckets = emptyBuckets(from, today, grain);
  let next = 0;
  for (const bucket of buckets) {
    const first = next;
    while ((inRange[next]?.day ?? '9999') <= bucket.end) next += 1;
    bucket.totals = totalsOf(inRange.slice(first, next).map(({ answer }) => answer));
  }

  let change: Change | null = null;
  if (days !== null) {
    const before = addDays(from, -days);
    const previous = totalsOf(
      dated.filter(({ day }) => day >= before && day < from).map(({ answer }) => answer),
    );
    if (previous && previous.seen >= MIN_COMPARABLE && totals.seen >= MIN_COMPARABLE) {
      change = {
        accuracyPoints: Math.round(totals.accuracy * 100) - Math.round(previous.accuracy * 100),
        medianMs: totals.medianMs - previous.medianMs,
      };
    }
  }

  return { totals, change, grain, buckets, ...weakestOf(inRange.map(({ answer }) => answer)) };
}
