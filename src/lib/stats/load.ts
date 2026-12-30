/** Reads what the Stats tab needs through the `DataStore` and works it all out. */

import type { DataStore } from '../data/types';
import { MODE_IDS, type ModeId } from '../modes/types';
import { localDay, streakRuns, type StreakRun } from '../streaks/streak';
import { activityWeeks, type ActivityWeek } from './activity';
import { modeHistory, type ModeHistory } from './history';
import { readSince, type StatsRange } from './range';

export interface StatsView {
  today: string;
  range: StatsRange;
  /** The mode asked for, or the one practised most recently. */
  mode: ModeId;
  /** `null` when nothing was answered in this range. */
  history: ModeHistory | null;
  /** Whether this mode has any answers at all. */
  everPractised: boolean;
  weeks: ActivityWeek[];
  /** Newest first. */
  streaks: StreakRun[];
  /** Nothing to show anywhere yet. */
  brandNew: boolean;
}

export async function loadStats(
  store: DataStore,
  input: { mode: ModeId | null; range: StatsRange; now: Date; timeZone?: string },
): Promise<StatsView> {
  const { range, now, timeZone } = input;
  const today = localDay(now, timeZone);
  const since = readSince(range, now);
  const read = (mode: ModeId) =>
    store.listAnswers({ mode, ...(since === undefined ? {} : { since }) });

  const asked = input.mode ? read(input.mode) : null;
  // Handled below. Until then a failure of the others mustn't leave it unhandled.
  asked?.catch(() => undefined);
  const [activeDays, ...latest] = await Promise.all([
    store.listActiveDays(),
    ...MODE_IDS.map(async (mode) => {
      const [answer] = await store.getRecentAnswers({ mode, limit: 1 });
      return { mode, at: answer ? Date.parse(answer.answeredAt) : null };
    }),
  ]);

  const practised = latest
    .flatMap(({ mode, at }) => (at === null ? [] : [{ mode, at }]))
    .sort((a, b) => b.at - a.at);
  const mode = input.mode ?? practised[0]?.mode ?? MODE_IDS[0];

  return {
    today,
    range,
    mode,
    history: modeHistory(await (asked ?? read(mode)), range, today, timeZone),
    everPractised: practised.some((entry) => entry.mode === mode),
    weeks: activityWeeks(activeDays, today),
    streaks: streakRuns(activeDays, today),
    brandNew: practised.length === 0 && activeDays.length === 0,
  };
}
