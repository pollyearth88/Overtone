'use client';

import { useState, type PointerEvent } from 'react';

import { Card } from '@/components/ui/Card';
import {
  labelledSlots,
  linePlot,
  nearestPoint,
  slotX,
  type Box,
  type Point,
  type Scale,
} from '@/lib/stats/chart';
import { AsTable } from './AsTable';

const WIDTH = 324;
const HEIGHT = 156;
const BOX: Box = { left: 34, right: 316, top: 20, bottom: 130 };
/** With more points than this, only the ones a line can't show get a dot. */
const DOTTED = 14;

export interface ChartSlot {
  /** The dates it covers, in full. Unique within a chart. */
  label: string;
  /** Short enough to go under the chart. */
  axis: string;
  /** `null` for a gap. */
  value: number | null;
  /** How many answers it comes from. */
  seen: number;
}

export interface LineChartProps {
  title: string;
  /** The whole chart in one sentence, for people who can't see it. */
  summary: string;
  /** What a point is: `Each point is one day.` Swapped for a point's value when touched. */
  hint: string;
  slots: readonly ChartSlot[];
  scale: Scale;
  formatTick: (value: number) => string;
  formatValue: (value: number) => string;
  /** Column heading for the dates: `Day`. */
  slotName: string;
}

function pathOf(run: readonly Point[]): string {
  return run
    .map(({ x, y }, index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('');
}

const clampX = (x: number, half: number) => Math.min(Math.max(x, half), WIDTH - half);

/**
 * One line on one zero-based axis. The picture is a single image to a screen
 * reader; the exact values are in the table under it.
 */
export function LineChart({
  title,
  summary,
  hint,
  slots,
  scale,
  formatTick,
  formatValue,
  slotName,
}: LineChartProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const { points, runs } = linePlot(
    slots.map((slot) => slot.value),
    scale.max,
    BOX,
  );
  const last = points.at(-1);
  const beforeLast = runs.at(-1)?.at(-2);
  // Over the point, unless the line comes down to it from there.
  const labelBelow =
    last !== undefined && beforeLast !== undefined && beforeLast.y < last.y && last.y < 105;
  const chosen = points.find((point) => point.index === picked);
  const chosenSlot = chosen ? slots[chosen.index] : undefined;

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width === 0) return;
    const x = ((event.clientX - left) / width) * WIDTH;
    setPicked(nearestPoint(points, x)?.index ?? null);
  };

  return (
    <Card>
      <h3 className="font-medium">{title}</h3>
      <p className="text-muted mt-0.5 min-h-5 text-xs leading-5">
        {chosen && chosenSlot ? (
          <>
            <span className="text-text font-mono font-medium">{formatValue(chosen.value)}</span>{' '}
            {chosenSlot.label}, {answers(chosenSlot.seen)}
          </>
        ) : (
          hint
        )}
      </p>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={summary}
        className="mt-2 block h-auto w-full touch-pan-y font-mono select-none"
        onPointerDown={pick}
        onPointerMove={pick}
        onPointerLeave={(event) => {
          // A finger always leaves; what it picked should stay readable.
          if (event.pointerType === 'mouse') setPicked(null);
        }}
      >
        {scale.ticks.map((tick) => {
          const y = BOX.bottom - (tick / scale.max) * (BOX.bottom - BOX.top);
          return (
            <g key={tick}>
              <line x1={BOX.left} x2={BOX.right} y1={y} y2={y} className="stroke-border" />
              <text
                x={BOX.left - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-muted text-[10px]"
              >
                {formatTick(tick)}
              </text>
            </g>
          );
        })}
        {labelledSlots(slots.length).map((index) => (
          <text
            key={index}
            x={clampX(slotX(index, slots.length, BOX), 20)}
            y={BOX.bottom + 18}
            textAnchor="middle"
            className="fill-muted text-[10px]"
          >
            {slots[index]?.axis}
          </text>
        ))}

        {chosen ? (
          <line x1={chosen.x} x2={chosen.x} y1={BOX.top} y2={BOX.bottom} className="stroke-muted" />
        ) : null}
        {runs.map((run) =>
          run.length > 1 ? (
            <path
              key={run[0]?.index}
              d={pathOf(run)}
              className="stroke-primary fill-none"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null,
        )}
        {runs.flatMap((run) =>
          run.length === 1 || slots.length <= DOTTED
            ? run.map((point) => (
                <circle
                  key={point.index}
                  cx={point.x}
                  cy={point.y}
                  r={3}
                  className="fill-primary"
                />
              ))
            : [],
        )}
        {[last, chosen].map((point, index) =>
          point ? (
            <circle
              key={index}
              cx={point.x}
              cy={point.y}
              r={5}
              strokeWidth={2}
              className="fill-primary stroke-surface"
            />
          ) : null,
        )}
        {last ? (
          <text
            x={clampX(last.x, 18)}
            y={labelBelow ? last.y + 18 : last.y - 9}
            textAnchor="middle"
            // A halo, so a gridline behind it doesn't run through the number.
            className="fill-text stroke-surface text-[12px] font-medium [paint-order:stroke]"
            strokeWidth={4}
          >
            {formatValue(last.value)}
          </text>
        ) : null}
      </svg>

      <AsTable
        caption={`${title}. Times without practice are left out.`}
        head={[slotName, title, 'Answers']}
        rows={points.flatMap((point) => {
          const slot = slots[point.index];
          return slot ? [[slot.label, formatValue(point.value), String(slot.seen)]] : [];
        })}
      />
    </Card>
  );
}

function answers(count: number): string {
  return `${count} ${count === 1 ? 'answer' : 'answers'}`;
}
