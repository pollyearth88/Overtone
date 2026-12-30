import { Card } from '@/components/ui/Card';
import { FlameIcon } from '@/components/ui/icons';
import { dayLabel, rangeLabel } from '@/lib/stats/labels';
import type { StreakRun } from '@/lib/streaks/streak';

const SHOWN = 5;

const daysOf = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

function Row({ run, today }: { run: StreakRun; today: string }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm">
          {run.current
            ? `Since ${dayLabel(run.start, today)}`
            : rangeLabel(run.start, run.end, today)}
        </p>
        {run.frozenDays.length > 0 ? (
          <p className="text-muted mt-0.5 text-xs">
            {daysOf(run.frozenDays.length)} off, covered by{' '}
            {run.frozenDays.length === 1 ? 'a freeze' : 'freezes'}
          </p>
        ) : null}
      </div>
      <p className="shrink-0 font-mono text-sm font-medium whitespace-nowrap">
        {daysOf(run.length)}
      </p>
    </li>
  );
}

/** `runs` is newest first. A single day is only listed while it can still grow. */
export function StreakHistory({ runs, today }: { runs: readonly StreakRun[]; today: string }) {
  const current = runs.find((run) => run.current)?.length ?? 0;
  const best = Math.max(0, ...runs.map((run) => run.length));
  const listed = runs.filter((run) => run.current || run.length > 1).slice(0, SHOWN);

  return (
    <Card>
      <h3 className="font-medium">Streaks</h3>
      <dl className="mt-2 grid grid-cols-2 gap-2.5">
        <div>
          <dt className="text-muted text-xs">Now</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 text-xl font-semibold">
            <FlameIcon className="text-accent size-5" />
            {daysOf(current)}
          </dd>
        </div>
        <div>
          <dt className="text-muted text-xs">Best</dt>
          <dd className="mt-0.5 text-xl font-semibold">{daysOf(best)}</dd>
        </div>
      </dl>
      {listed.length > 0 ? (
        <>
          <h4 className="text-muted mt-4 text-xs">Most recent</h4>
          <ul className="divide-border divide-y">
            {listed.map((run) => (
              <Row key={run.start} run={run} today={today} />
            ))}
          </ul>
        </>
      ) : (
        <p className="text-muted mt-3 text-sm">Practise two days in a row to start one.</p>
      )}
    </Card>
  );
}
