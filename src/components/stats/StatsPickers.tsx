import Link from 'next/link';

import { cn } from '@/lib/cn';
import { availableModes, getMode } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';
import { RANGE_LABEL, STATS_RANGES, type StatsRange } from '@/lib/stats/range';

export function statsHref(mode: ModeId | null, range: StatsRange): string {
  const query = new URLSearchParams({ ...(mode ? { mode: getMode(mode).slug } : {}), range });
  return `/stats?${query.toString()}`;
}

/** Both are links, so a reload or a shared address opens the same view. */
export function StatsPickers({ mode, range }: { mode: ModeId | null; range: StatsRange }) {
  return (
    <div className="flex flex-col gap-2">
      <nav aria-label="Time range" className="border-border bg-surface rounded-control flex border">
        {STATS_RANGES.map((option) => (
          <Link
            key={option}
            href={statsHref(mode, option)}
            replace
            scroll={false}
            aria-current={option === range ? 'true' : undefined}
            className={cn(
              'rounded-control flex min-h-11 flex-1 items-center justify-center px-2 text-sm transition-colors duration-150',
              option === range ? 'bg-primary text-primary-fg font-medium' : 'hover:bg-track/60',
            )}
          >
            {RANGE_LABEL[option]}
          </Link>
        ))}
      </nav>
      <nav aria-label="Skills" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1">
        {availableModes().map((option) => (
          <Link
            key={option.id}
            href={statsHref(option.id, range)}
            replace
            scroll={false}
            aria-current={option.id === mode ? 'true' : undefined}
            className={cn(
              'flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors duration-150',
              option.id === mode
                ? 'bg-primary text-primary-fg border-primary'
                : 'bg-surface border-border hover:border-primary/40',
            )}
          >
            {option.name}
          </Link>
        ))}
      </nav>
    </div>
  );
}
