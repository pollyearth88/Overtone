import { Card } from '@/components/ui/Card';
import type { ModeDefinition } from '@/lib/modes/registry';
import { PERCENT_SCALE, secondsScale } from '@/lib/stats/chart';
import type { Grain, ModeHistory } from '@/lib/stats/history';
import { axisLabel, bucketLabel, percentLabel, secondsLabel } from '@/lib/stats/labels';
import { RANGE_LABEL, type StatsRange } from '@/lib/stats/range';
import { LineChart, type ChartSlot } from './LineChart';
import { WeakestItems } from './WeakestItems';

const GRAIN_NAME: Record<Grain, string> = { day: 'Day', week: 'Week', month: 'Month' };

function Figure({ label, value, note }: { label: string; value: string; note: string | null }) {
  return (
    <Card>
      <dt className="text-muted text-xs">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tracking-tight">{value}</dd>
      {note ? <dd className="text-muted mt-1 text-xs">{note}</dd> : null}
    </Card>
  );
}

function accuracyNote(points: number, before: string): string {
  if (points === 0) return `Same as ${before}`;
  const size = Math.abs(points);
  return `${points > 0 ? 'Up' : 'Down'} ${size} ${size === 1 ? 'point' : 'points'} on ${before}`;
}

function speedNote(ms: number, before: string): string {
  if (Math.abs(ms) < 50) return `Same as ${before}`;
  return `${secondsLabel(Math.abs(ms))} ${ms < 0 ? 'faster' : 'slower'} than ${before}`;
}

/** What the line does, in words. */
function summarise(
  what: string,
  grain: Grain,
  overall: string,
  slots: readonly ChartSlot[],
  format: (value: number) => string,
): string {
  const drawn = slots.flatMap(({ label, value }) => (value === null ? [] : [{ label, value }]));
  const first = drawn[0];
  const last = drawn.at(-1);
  const start = `Line chart of ${what} by ${grain}, ${overall} overall.`;
  if (!first || !last) return start;
  if (first === last) return `${start} One ${grain} of practice: ${last.label}.`;
  return `${start} It goes from ${format(first.value)} (${first.label}) to ${format(last.value)} (${last.label}).`;
}

export interface ModeHistorySectionProps {
  definition: ModeDefinition;
  history: ModeHistory;
  range: StatsRange;
  today: string;
}

/** One mode over one range: the numbers, two charts and the weakest items. */
export function ModeHistorySection({ definition, history, range, today }: ModeHistorySectionProps) {
  const { totals, change, grain, buckets } = history;
  const before = `the ${RANGE_LABEL[range]} before`;
  const part = definition.partName?.toLowerCase();
  const slotsOf = (pick: (bucket: (typeof buckets)[number]) => number | null): ChartSlot[] =>
    buckets.map((bucket) => ({
      label: bucketLabel(bucket, grain, today),
      axis: axisLabel(bucket, grain),
      value: pick(bucket),
      seen: bucket.totals?.seen ?? 0,
    }));
  const accuracy = slotsOf(({ totals: point }) => point?.accuracy ?? null);
  const seconds = slotsOf(({ totals: point }) => (point ? point.medianMs / 1000 : null));
  const asSeconds = (value: number) => secondsLabel(value * 1000);
  const gaps = buckets.some(({ totals: point }) => point === null);
  const hint = `Each point is one ${grain}.${gaps ? ` Gaps are ${grain}s off.` : ''}`;
  const timeTitle = part ? `Time per ${part}` : 'Answer time';

  return (
    <div className="flex flex-col gap-4">
      <div>
        <dl className="grid grid-cols-2 gap-2.5">
          <Figure
            label="Accuracy"
            value={percentLabel(totals.accuracy)}
            note={change && accuracyNote(change.accuracyPoints, before)}
          />
          <Figure
            label={`${timeTitle} (median)`}
            value={secondsLabel(totals.medianMs)}
            note={change && speedNote(change.medianMs, before)}
          />
        </dl>
        <p className="text-muted mt-2.5 text-xs leading-relaxed">
          From {totals.seen.toLocaleString('en-US')} {totals.seen === 1 ? 'answer' : 'answers'} in
          practice and level tests. The daily challenge, friend challenges and the placement test
          aren’t counted here.
        </p>
      </div>

      <LineChart
        title="Accuracy"
        summary={summarise(
          'accuracy',
          grain,
          percentLabel(totals.accuracy),
          accuracy,
          percentLabel,
        )}
        hint={hint}
        slots={accuracy}
        scale={PERCENT_SCALE}
        formatTick={percentLabel}
        formatValue={percentLabel}
        slotName={GRAIN_NAME[grain]}
      />
      <LineChart
        title={timeTitle}
        summary={summarise(
          timeTitle.toLowerCase(),
          grain,
          secondsLabel(totals.medianMs),
          seconds,
          asSeconds,
        )}
        hint={hint}
        slots={seconds}
        scale={secondsScale(Math.max(...seconds.map(({ value }) => value ?? 0)))}
        formatTick={(value) => `${value}s`}
        formatValue={asSeconds}
        slotName={GRAIN_NAME[grain]}
      />
      <WeakestItems definition={definition} history={history} />
    </div>
  );
}
