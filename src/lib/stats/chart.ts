/** Where a line chart's marks go. Kept out of the component so it can be tested. */

export interface Scale {
  max: number;
  ticks: number[];
}

export const PERCENT_SCALE: Scale = { max: 1, ticks: [0, 0.5, 1] };

/** From zero to a round number of seconds that fits `highest`. */
export function secondsScale(highest: number): Scale {
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find((size) => size * 2 >= highest) ?? Math.ceil(highest / 2);
  return { max: step * 2, ticks: [0, step, step * 2] };
}

export interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface Point {
  index: number;
  value: number;
  x: number;
  y: number;
}

export interface LinePlot {
  points: Point[];
  /** Runs of neighbouring points. A gap ends one and starts the next. */
  runs: Point[][];
}

/** The middle of slot `index`, so a lone point sits in the middle of the chart. */
export function slotX(index: number, count: number, box: Box): number {
  return box.left + ((index + 0.5) / count) * (box.right - box.left);
}

export function linePlot(values: readonly (number | null)[], max: number, box: Box): LinePlot {
  const points: Point[] = [];
  const runs: Point[][] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    const point = {
      index,
      value,
      x: slotX(index, values.length, box),
      y: box.bottom - (Math.min(value, max) / max) * (box.bottom - box.top),
    };
    points.push(point);
    const run = runs.at(-1);
    if (run?.at(-1)?.index === index - 1) run.push(point);
    else runs.push([point]);
  });
  return { points, runs };
}

/** The point closest to `x`, for a finger or a pointer. */
export function nearestPoint(points: readonly Point[], x: number): Point | null {
  return points.reduce<Point | null>(
    (best, point) => (best && Math.abs(best.x - x) <= Math.abs(point.x - x) ? best : point),
    null,
  );
}

/** Up to `wanted` evenly spread slots to label under the chart. */
export function labelledSlots(count: number, wanted = 4): number[] {
  if (count <= wanted) return Array.from({ length: count }, (_, index) => index);
  return Array.from({ length: wanted }, (_, i) => Math.round((i * (count - 1)) / (wanted - 1)));
}
