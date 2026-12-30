import { Card } from '@/components/ui/Card';
import type { ActivityWeek } from '@/lib/stats/activity';
import { dayLabel, monthLabel, weekdayLabel } from '@/lib/stats/labels';
import { cn } from '@/lib/cn';
import { AsTable } from './AsTable';

const CELL = 21;
const GAP = 3;
const LEFT = 32;
const TOP = 18;
const STEP = CELL + GAP;

/**
 * Practised or not, one square a day. A day without practice is smaller as well
 * as paler, so the two don't depend on telling the colours apart.
 */
function Square({ x, y, practised }: { x: number; y: number; practised: boolean }) {
  const inset = practised ? 0 : 5;
  return (
    <rect
      x={x + inset}
      y={y + inset}
      width={CELL - inset * 2}
      height={CELL - inset * 2}
      rx={practised ? 5 : 3}
      className={practised ? 'fill-primary' : 'fill-muted/40'}
    />
  );
}

export function ActivityHeatmap({ weeks, today }: { weeks: ActivityWeek[]; today: string }) {
  const practised = weeks.reduce((sum, week) => sum + week.practised, 0);
  const days = `${practised} ${practised === 1 ? 'day' : 'days'}`;

  return (
    <Card>
      <h3 className="font-medium">Last {weeks.length} weeks</h3>
      <p className="text-muted mt-0.5 text-xs">
        {days} practised. A day counts when you finish a practice session or the daily challenge.
      </p>
      <svg
        viewBox={`0 0 ${LEFT + weeks.length * STEP} ${TOP + 7 * STEP}`}
        role="img"
        aria-label={`Calendar of the last ${weeks.length} weeks: ${days} with practice.`}
        className="mt-3 block h-auto w-full font-mono"
      >
        {weeks[0]?.days.map((day, row) =>
          day && row % 2 === 0 ? (
            <text
              key={day.day}
              x={0}
              y={TOP + row * STEP + CELL / 2 + 3.5}
              className="fill-muted text-[10px]"
            >
              {weekdayLabel(day.day)}
            </text>
          ) : null,
        )}
        {weeks.map((week, column) => {
          const x = LEFT + column * STEP;
          const month = monthLabel(week.start);
          const previous = weeks[column - 1];
          return (
            <g key={week.start}>
              {!previous || monthLabel(previous.start) !== month ? (
                <text x={x} y={10} className="fill-muted text-[10px]">
                  {month}
                </text>
              ) : null}
              {week.days.map((day, row) =>
                day ? (
                  <g key={day.day}>
                    <title>
                      {dayLabel(day.day, today)}: {day.practised ? 'practised' : 'no practice'}
                    </title>
                    <Square x={x} y={TOP + row * STEP} practised={day.practised} />
                    {day.today ? (
                      <rect
                        x={x + 1}
                        y={TOP + row * STEP + 1}
                        width={CELL - 2}
                        height={CELL - 2}
                        rx={4}
                        className={cn(
                          'fill-none',
                          day.practised ? 'stroke-surface' : 'stroke-muted',
                        )}
                        strokeWidth={1.5}
                      />
                    ) : null}
                  </g>
                ) : null,
              )}
            </g>
          );
        })}
      </svg>
      <p className="text-muted mt-2 flex items-center gap-4 text-xs" aria-hidden="true">
        {[true, false].map((on) => (
          <span key={String(on)} className="inline-flex items-center gap-1.5">
            <svg viewBox={`0 0 ${CELL} ${CELL}`} className="size-4">
              <Square x={0} y={0} practised={on} />
            </svg>
            {on ? 'Practised' : 'No practice'}
          </span>
        ))}
      </p>
      <AsTable
        caption="Days practised each week, Monday to Sunday."
        head={['Week of', 'Days', 'Which']}
        rows={weeks.map((week) => [
          dayLabel(week.start, today),
          String(week.practised),
          week.days.flatMap((day) => (day?.practised ? [weekdayLabel(day.day)] : [])).join(', ') ||
            'None',
        ])}
      />
    </Card>
  );
}
