/** The Stats tab's three time ranges. */

export const STATS_RANGES = ['30d', '90d', 'all'] as const;
export type StatsRange = (typeof STATS_RANGES)[number];

export const RANGE_LABEL: Record<StatsRange, string> = {
  '30d': '30 days',
  '90d': '90 days',
  all: 'All',
};

/** Days in a range, counting today. `null` for everything there is. */
export const RANGE_DAYS: Record<StatsRange, number | null> = { '30d': 30, '90d': 90, all: null };

/** What `?range=` says, or the shortest range if it says nothing sensible. */
export function parseRange(value: string | null | undefined): StatsRange {
  return STATS_RANGES.find((range) => range === value) ?? '30d';
}

/**
 * How far back to read: the range, the one before it to compare with, and a day
 * to spare. Which answers count is settled afterwards by calendar day, so this
 * needn't know when midnight was.
 */
export function readSince(range: StatsRange, now: Date): string | undefined {
  const days = RANGE_DAYS[range];
  if (days === null) return undefined;
  return new Date(now.getTime() - (days * 2 + 1) * 86_400_000).toISOString();
}
