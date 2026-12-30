/** The last twelve weeks of practice days, as a calendar. */

import { addDays, startOfWeek } from '../streaks/streak';

export const ACTIVITY_WEEKS = 12;

export interface ActivityDay {
  day: string;
  practised: boolean;
  today: boolean;
}

export interface ActivityWeek {
  /** Its Monday. */
  start: string;
  /** Monday to Sunday. `null` for days that haven't happened yet. */
  days: (ActivityDay | null)[];
  practised: number;
}

/** Oldest week first; the last one is the week `today` is in. */
export function activityWeeks(activeDays: readonly string[], today: string): ActivityWeek[] {
  const active = new Set(activeDays);
  const first = addDays(startOfWeek(today), -7 * (ACTIVITY_WEEKS - 1));
  return Array.from({ length: ACTIVITY_WEEKS }, (_, week) => {
    const start = addDays(first, week * 7);
    const days = Array.from({ length: 7 }, (_, weekday) => {
      const day = addDays(start, weekday);
      return day > today ? null : { day, practised: active.has(day), today: day === today };
    });
    return { start, days, practised: days.filter((day) => day?.practised).length };
  });
}
