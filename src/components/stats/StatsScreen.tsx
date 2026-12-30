'use client';

import { useSearchParams } from 'next/navigation';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { getMode, modeBySlug } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';
import { parseRange, type StatsRange } from '@/lib/stats/range';
import { ActivityHeatmap } from './ActivityHeatmap';
import { ModeHistorySection } from './ModeHistorySection';
import { StatsBrandNew, StatsModeEmpty } from './StatsEmpty';
import { StatsPickers } from './StatsPickers';
import { StatsLoading } from './StatsLoading';
import { StreakHistory } from './StreakHistory';
import { useStats, type StatsState } from './useStats';

/**
 * Practice history from whichever store is live: this device's, or the account's.
 * The mode and range are in the address, so links and reloads keep them.
 */
export function StatsScreen() {
  const params = useSearchParams();
  const mode = modeBySlug(params.get('mode') ?? '')?.id ?? null;
  const range = parseRange(params.get('range'));
  const state = useStats(mode, range);

  // Not left to the gate, whose own placeholder is a different shape.
  if (state.status === 'loading') return <StatsLoading mode={mode} range={range} />;
  return (
    <FeatureGate feature="stats">
      <Loaded asked={mode} range={range} state={state} />
    </FeatureGate>
  );
}

function Loaded({
  asked,
  range,
  state,
}: {
  asked: ModeId | null;
  range: StatsRange;
  state: Exclude<StatsState, { status: 'loading' }> & { retry: () => void };
}) {
  if (state.status === 'ready' && state.view.brandNew && state.deviceOnly) {
    return (
      <Card>
        <h2 className="font-medium">Your stats are on your account</h2>
        <p className="text-muted mt-1 text-sm">
          There’s no practice history saved on this device. It comes back once you’re online.
        </p>
      </Card>
    );
  }

  if (state.status === 'ready' && state.view.brandNew) {
    return <StatsBrandNew definition={getMode(state.view.mode)} />;
  }

  const mode = asked ?? (state.status === 'ready' ? state.view.mode : null);
  return (
    <div className="flex flex-col gap-4">
      <StatsPickers mode={mode} range={range} />
      {state.status === 'error' ? (
        <Card className="flex flex-col gap-3">
          <p role="alert" className="text-sm">
            Your stats didn’t load. Check your connection and try again.
          </p>
          <Button variant="outline" onClick={state.retry}>
            Try again
          </Button>
        </Card>
      ) : null}
      {state.status === 'ready' ? (
        <div
          aria-busy={state.stale}
          className={cn(
            'flex flex-col gap-8 transition-opacity duration-150 lg:grid lg:grid-cols-[3fr_2fr] lg:items-start lg:gap-10',
            state.stale && 'opacity-50',
          )}
        >
          <section aria-labelledby="mode-stats" className="flex flex-col gap-3">
            <h2 id="mode-stats" className="text-base font-semibold">
              {getMode(state.view.mode).name}
            </h2>
            {state.deviceOnly ? (
              <p className="text-muted text-xs">
                Showing what’s saved on this device. The rest of your account’s history comes back
                once you’re online and synced.
              </p>
            ) : null}
            {state.view.history ? (
              <ModeHistorySection
                key={`${state.view.mode}-${state.view.range}`}
                definition={getMode(state.view.mode)}
                history={state.view.history}
                range={state.view.range}
                today={state.view.today}
              />
            ) : (
              <StatsModeEmpty
                definition={getMode(state.view.mode)}
                range={state.view.range}
                everPractised={state.view.everPractised}
              />
            )}
          </section>

          <section aria-labelledby="all-practice" className="flex flex-col gap-3">
            <div>
              <h2 id="all-practice" className="text-base font-semibold">
                All your practice
              </h2>
              <p className="text-muted text-xs">Every skill together, whatever is picked above.</p>
            </div>
            <ActivityHeatmap weeks={state.view.weeks} today={state.view.today} />
            <StreakHistory runs={state.view.streaks} today={state.view.today} />
          </section>
        </div>
      ) : null}
    </div>
  );
}
