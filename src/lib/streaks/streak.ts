/**
 * Streaks, worked out from the set of days someone practised.
 *
 * Everything takes and returns plain `YYYY-MM-DD` local dates. A `Date` is
 * turned into one exactly once, by `localDay`, and from then on days are counted
 * on the calendar, not in 24-hour steps. That is what makes daylight saving a
 * non-event: a 23-hour day is still one day.
 *
 * ## The rules
 *
 *  - A day counts with a finished daily challenge or a full practice session.
 *  - Today is never held against you until it is over.
 *  - Each week (Monday to Sunday) has one freeze. A missed day uses the freeze
 *    of the week it falls in, automatically, and keeps the streak alive without
 *    adding to it.
 *  - A gap is covered whole or not at all. If it can't be covered the streak
 *    ends, and no freeze is spent trying.
 */

const DAY_MS = 86_400_000;

/** The local calendar day at `now`, in `timeZone` (the device's own by default). */
export function localDay(now: Date = new Date(), timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Days since 1970-01-01. The date is read as UTC so every day is 24 hours long. */
function toNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

function toDay(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

/** Which Monday-to-Sunday week a day is in. 1970-01-01 was a Thursday. */
function weekOf(n: number): number {
  return Math.floor((n + 3) / 7);
}

export function addDays(day: string, count: number): string {
  return toDay(toNumber(day) + count);
}

/** Whole days from `from` to `to`. */
export function daysBetween(from: string, to: string): number {
  return toNumber(to) - toNumber(from);
}

/** The Monday of the week `day` is in. */
export function startOfWeek(day: string): string {
  return toDay(weekOf(toNumber(day)) * 7 - 3);
}

export interface Streak {
  /** Days practised in the run that is still alive, or 0. */
  current: number;
  best: number;
  /** Whether today already counts. */
  activeToday: boolean;
  /** Whether this week's freeze is still there. */
  freezeAvailable: boolean;
  /** Missed days a freeze covered in the current run, oldest first. */
  frozenDays: string[];
}

/** The missed days strictly between two days, if this run's freezes cover them all. */
function coverGap(from: number, to: number, usedWeeks: ReadonlySet<number>): number[] | null {
  const missed: number[] = [];
  const weeks = new Set(usedWeeks);
  for (let n = from + 1; n < to; n += 1) {
    if (weeks.has(weekOf(n))) return null;
    weeks.add(weekOf(n));
    missed.push(n);
  }
  return missed;
}

/** One unbroken stretch of practice. */
export interface StreakRun {
  /** The first and last days practised. */
  start: string;
  end: string;
  /** Days practised. Days a freeze covered are not counted. */
  length: number;
  /** Missed days a freeze covered, oldest first. */
  frozenDays: string[];
  /** Whether it can still be carried on. Only ever true of the latest run. */
  current: boolean;
}

/** Every run, oldest first, and the weeks whose freeze is gone. */
function walk(days: readonly string[], today: string) {
  const now = toNumber(today);
  // Someone who flew west can have practised "tomorrow". It counts from then.
  const practised = [...new Set(days.map(toNumber))]
    .filter((n) => Number.isFinite(n) && n <= now)
    .sort((a, b) => a - b);

  const runs: StreakRun[] = [];
  let last: number | null = null;
  // Kept across broken runs: a week has one freeze, whichever run used it.
  const usedWeeks = new Set<number>();

  const spend = (run: StreakRun, missed: readonly number[]) => {
    for (const n of missed) usedWeeks.add(weekOf(n));
    run.frozenDays.push(...missed.map(toDay));
  };

  for (const day of practised) {
    const run = runs.at(-1);
    const missed = last === null ? null : coverGap(last, day, usedWeeks);
    if (run && missed) {
      spend(run, missed);
      run.end = toDay(day);
      run.length += 1;
    } else {
      runs.push({
        start: toDay(day),
        end: toDay(day),
        length: 1,
        frozenDays: [],
        current: false,
      });
    }
    last = day;
  }

  // Everything up to yesterday is settled. Today is still open.
  const latest = runs.at(-1);
  const pending = last === null ? null : coverGap(last, now, usedWeeks);
  if (latest && pending) {
    spend(latest, pending);
    latest.current = true;
  }

  return { runs, usedWeeks, activeToday: last === now, now };
}

export function computeStreak(days: readonly string[], today: string): Streak {
  const { runs, usedWeeks, activeToday, now } = walk(days, today);
  const alive = runs.find((run) => run.current);
  return {
    current: alive?.length ?? 0,
    best: runs.reduce((best, run) => Math.max(best, run.length), 0),
    activeToday,
    freezeAvailable: !usedWeeks.has(weekOf(now)),
    frozenDays: alive?.frozenDays ?? [],
  };
}

/** Every streak there has been, newest first. */
export function streakRuns(days: readonly string[], today: string): StreakRun[] {
  return walk(days, today).runs.reverse();
}
