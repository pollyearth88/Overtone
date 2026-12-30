/** This device's attempt at one friend challenge. See `lib/ranked/attempt.ts`. */

import { readAttempt, writeAttempt, type Attempt } from '../ranked/attempt';

export { isFinished, toAnswers } from '../ranked/attempt';

const PREFIX = 'overtone:challenge:';

/** Keyed by person as well, so two people sharing a device don't share an attempt. */
function key(challengeId: string, userId: string): string {
  return `${PREFIX}${challengeId}:${userId}`;
}

export function newChallengeAttempt(seed: string, userId: string): Attempt {
  return { seed, userId, results: [], posted: false };
}

export function loadChallengeAttempt(
  challengeId: string,
  seed: string,
  userId: string,
): Attempt | null {
  return readAttempt(key(challengeId, userId), seed, userId);
}

export function saveChallengeAttempt(challengeId: string, userId: string, attempt: Attempt): void {
  writeAttempt(key(challengeId, userId), attempt);
}

/** Once the server has it there is nothing left to resume. */
export function clearChallengeAttempt(challengeId: string, userId: string): void {
  try {
    localStorage.removeItem(key(challengeId, userId));
  } catch {
    // Nothing was saved, then.
  }
}
