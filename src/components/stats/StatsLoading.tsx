import type { ModeId } from '@/lib/modes/types';
import type { StatsRange } from '@/lib/stats/range';
import { StatsPickers } from './StatsPickers';

/** The same boxes as the real thing, so nothing moves when it arrives. */
export function StatsLoading({
  mode = null,
  range = '30d',
}: {
  mode?: ModeId | null;
  range?: StatsRange;
}) {
  const block =
    'border-border bg-surface rounded-card border animate-pulse motion-reduce:animate-none';
  return (
    <div className="flex flex-col gap-4">
      <StatsPickers mode={mode} range={range} />
      <div role="status">
        <span className="sr-only">Loading your stats</span>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <div className="-mb-1 h-6" />
          <div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className={`${block} h-32`} />
              <div className={`${block} h-32`} />
            </div>
            <div className="mt-2.5 h-14" />
          </div>
          <div className={`${block} h-68`} />
          <div className={`${block} h-68`} />
          <div className={`${block} h-80`} />
        </div>
      </div>
    </div>
  );
}
