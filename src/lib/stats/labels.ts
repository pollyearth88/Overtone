/** How the Stats tab writes dates, times and items. */

import { directionLabel } from '../modes/intervals';
import { describeItem } from '../modes/registry';
import type { Bucket, Grain } from './history';

function format(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}

/** `Dec 7`, with the year when it isn't this one. */
export function dayLabel(day: string, today: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return format(day, { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function weekdayLabel(day: string): string {
  return format(day, { weekday: 'short' });
}

export function monthLabel(day: string): string {
  return format(day, { month: 'short' });
}

export function rangeLabel(start: string, end: string, today: string): string {
  return start === end
    ? dayLabel(start, today)
    : `${dayLabel(start, today)} – ${dayLabel(end, today)}`;
}

/** The dates one point covers, in full. */
export function bucketLabel(bucket: Bucket, grain: Grain, today: string): string {
  return grain === 'month'
    ? format(bucket.start, { month: 'short', year: 'numeric' })
    : rangeLabel(bucket.start, bucket.end, today);
}

/** The same, short enough for under a chart. */
export function axisLabel(bucket: Bucket, grain: Grain): string {
  return grain === 'month'
    ? `${monthLabel(bucket.start)} ’${bucket.start.slice(2, 4)}`
    : format(bucket.start, { month: 'short', day: 'numeric' });
}

export function percentLabel(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

export function secondsLabel(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

/** An answer in an item's mode: `6 · La`. */
export function answerName(itemKey: string, choiceId?: string): string {
  const { label, sublabel } = describeItem(itemKey, choiceId);
  return sublabel ? `${label} · ${sublabel}` : label;
}

/** The item itself. An interval that doesn't rise says so: `M6 · Major 6th, falling`. */
export function itemName(itemKey: string): string {
  const direction = itemKey.split(':')[2];
  const name = answerName(itemKey);
  return direction === 'down' || direction === 'harmonic'
    ? `${name}, ${directionLabel(direction).toLowerCase()}`
    : name;
}
