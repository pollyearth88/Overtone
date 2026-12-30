/** Who won, what's whose turn, and the words for it. Pure. */

import type { ChallengeListItem, ChallengeRefusal, ChallengeState } from './client';

export type Outcome = 'won' | 'lost' | 'tied';

/** Only the score decides. Accuracy and speed are already in it. */
export function outcomeOf(mine: number, theirs: number): Outcome {
  if (mine === theirs) return 'tied';
  return mine > theirs ? 'won' : 'lost';
}

export function outcomeText(outcome: Outcome, opponent: string): string {
  switch (outcome) {
    case 'won':
      return 'You won';
    case 'lost':
      return `@${opponent} won`;
    case 'tied':
      return 'It’s a tie';
  }
}

export function groupChallenges(
  items: readonly ChallengeListItem[],
): Record<ChallengeState, ChallengeListItem[]> {
  const of = (state: ChallengeState) => items.filter((item) => item.state === state);
  return { 'your-turn': of('your-turn'), waiting: of('waiting'), finished: of('finished') };
}

/** Challenges somebody else made that are waiting for me, newest first. */
export function challengesForMe(items: readonly ChallengeListItem[]): ChallengeListItem[] {
  return items.filter((item) => item.state === 'your-turn' && !item.isCreator);
}

/** The two lines of a row in the list. Time left is shown separately, as it changes. */
export function describeRow(item: ChallengeListItem): { title: string; score: string | null } {
  const { state, isCreator, myScore, opponentUsername: them, opponentScore, opponents } = item;

  if (state === 'your-turn') {
    return isCreator
      ? { title: 'Yours, not played yet', score: null }
      : { title: `@${them} challenged you`, score: `${opponentScore} to beat` };
  }
  if (state === 'waiting' || myScore === null) {
    return { title: 'Nobody’s played it yet', score: `You scored ${myScore}` };
  }
  if (them === null || opponentScore === null) {
    return { title: 'Nobody played it in time', score: `You scored ${myScore}` };
  }
  const outcome = outcomeOf(myScore, opponentScore);
  const title =
    outcome === 'won'
      ? `You beat @${them}`
      : outcome === 'lost'
        ? `@${them} beat you`
        : `You tied with @${them}`;
  const others = opponents - 1;
  return {
    title,
    score:
      `${myScore} to ${opponentScore}` +
      (others > 0 ? ` · ${others} other${others === 1 ? '' : 's'} played` : ''),
  };
}

/** Why a challenge couldn't be made. */
export function createProblem(reason: ChallengeRefusal, opponent?: string): string {
  const them = opponent ? `@${opponent}` : 'them';
  switch (reason) {
    case 'signed-out':
      return 'You’ve been signed out. Sign in again to make a challenge.';
    case 'no-username':
      return 'Pick a username first, so your friend knows who it’s from.';
    case 'unavailable':
      return `You can’t send ${them} a challenge.`;
    case 'not-friends':
      return `You can challenge friends, and people you’ve already played. Add ${them} as a friend first.`;
    case 'not-found':
      return opponent ? `There’s nobody called @${opponent}.` : 'That player wasn’t found.';
    case 'limit':
      return 'That’s 50 challenges today, which is the limit. Try again tomorrow.';
    case 'invalid':
      return 'That skill and level can’t be used. Pick another.';
    case 'duplicate':
    case 'expired':
    case 'failed':
      return 'The challenge couldn’t be made. Check your connection and try again.';
  }
}

/** Why a finished attempt didn't count. `duplicate` isn't here: it did. */
export function submitProblem(reason: Exclude<ChallengeRefusal, 'duplicate'>): string {
  switch (reason) {
    case 'signed-out':
      return 'You’ve been signed out. Sign in to the account you played with to send your score.';
    case 'no-username':
      return 'You need a username before your score can count.';
    case 'expired':
      return 'This challenge closed before your score arrived, so it can’t count.';
    case 'not-found':
    case 'unavailable':
    case 'not-friends':
      return 'This challenge isn’t available any more, so your score can’t count.';
    case 'invalid':
      return 'The server didn’t accept this attempt, so it can’t count. The app was probably updated while you were playing.';
    case 'limit':
    case 'failed':
      return 'Your score couldn’t be sent. It’s saved here, so you can try again.';
  }
}
