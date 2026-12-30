import { getMode } from '../modes/registry';
import type { ModeId } from '../modes/types';

/** The page that makes a challenge, filled in. */
export function newChallengePath(prefill: {
  mode: ModeId;
  level: number;
  opponent?: string;
}): string {
  const query = new URLSearchParams({
    mode: getMode(prefill.mode).slug,
    level: String(prefill.level),
  });
  if (prefill.opponent) query.set('opponent', prefill.opponent);
  return `/challenge/new?${query}`;
}
