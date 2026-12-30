/**
 * What counts as a possible answer time on a timed question, in the daily or a
 * friend challenge.
 *
 * Shared by the drill, which won't accept an answer before the floor, and the
 * server, which rejects a submission that claims one. Times are measured from
 * the moment the question starts to sound.
 */

import { lastOnset } from '../audio/events';
import type { Question } from '../modes/types';

/** Faster than anyone can hear a note, decide and tap. */
export const HUMAN_REACTION_MS = 150;

/** Ten minutes. A longer pause is recorded as this; it scores no speed bonus either way. */
export const MAX_RESPONSE_MS = 600_000;

/** You can't have answered before the last note you had to hear began. */
export function minimumResponseMs(question: Pick<Question, 'audio'>): number {
  return Math.ceil(lastOnset(question.audio) * 1000) + HUMAN_REACTION_MS;
}
