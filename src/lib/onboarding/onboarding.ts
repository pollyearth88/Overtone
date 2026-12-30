/**
 * Whether to show the first-launch welcome.
 *
 * A flag on the device, plus a look at what is stored: someone who practised
 * before onboarding existed, or who has just signed in on a new device, has
 * already started and should not be asked what they play.
 */

import type { DataStore } from '../data/types';

const KEY = 'overtone:onboarded';

export function hasOnboarded(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    // Storage blocked: showing the welcome on every visit would be worse than
    // never showing it.
    return true;
  }
}

export function markOnboarded(): void {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // See above.
  }
}

/** True only for someone with no flag, no progress and no sessions. */
export async function needsOnboarding(store: DataStore): Promise<boolean> {
  if (hasOnboarded()) return false;
  try {
    const [progress, sessions] = await Promise.all([
      store.getAllSkillProgress(),
      store.listSessions(undefined, 1),
    ]);
    if (progress.length === 0 && sessions.length === 0) return true;
  } catch {
    // Can't tell. Don't interrupt someone who may have months of progress.
    return false;
  }
  markOnboarded();
  return false;
}
