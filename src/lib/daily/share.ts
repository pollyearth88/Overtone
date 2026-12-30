import { getMode } from '../modes/registry';
import type { DailyChallenge } from './challenge';

/** Filled for right, half for partly right, empty for wrong. */
function dot(mark: number): string {
  if (mark >= 1) return '●';
  return mark > 0 ? '◐' : '○';
}

/**
 * The text behind the share button. Says how it went, question by question, and
 * nothing about what any answer was.
 */
export function shareText(input: {
  challenge: DailyChallenge;
  score: number;
  marks: readonly number[];
  rank?: { rank: number; players: number } | null;
  url: string;
}): string {
  const { challenge, score, marks, rank, url } = input;
  const day = new Date(`${challenge.date}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return [
    `Overtone daily · ${day}`,
    `${getMode(challenge.mode).name} · ${score}/1000`,
    marks.map(dot).join(''),
    ...(rank ? [`#${rank.rank} of ${rank.players} so far`] : []),
    url,
  ].join('\n');
}
