import type { ChallengeListItem } from './client';
import {
  challengesForMe,
  createProblem,
  describeRow,
  groupChallenges,
  outcomeOf,
  outcomeText,
} from './summary';

const row = (changes: Partial<ChallengeListItem>): ChallengeListItem => ({
  id: 'a',
  mode: 'chords',
  level: 1,
  state: 'finished',
  isCreator: true,
  expiresAt: '2027-01-01T00:00:00Z',
  myScore: 800,
  opponentUsername: 'bob',
  opponentScore: 700,
  opponents: 1,
  ...changes,
});

describe('outcomeOf', () => {
  it.each([
    [800, 700, 'won', 'You won'],
    [700, 800, 'lost', '@bob won'],
    [700, 700, 'tied', 'It’s a tie'],
    [0, 0, 'tied', 'It’s a tie'],
  ] as const)('%i against %i is %s', (mine, theirs, outcome, text) => {
    expect(outcomeOf(mine, theirs)).toBe(outcome);
    expect(outcomeText(outcome, 'bob')).toBe(text);
  });
});

it('groups by state and keeps the order', () => {
  const groups = groupChallenges([
    row({ id: '1' }),
    row({ id: '2', state: 'waiting' }),
    row({ id: '3' }),
    row({ id: '4', state: 'your-turn' }),
  ]);
  expect(groups.finished.map(({ id }) => id)).toEqual(['1', '3']);
  expect(groups.waiting.map(({ id }) => id)).toEqual(['2']);
  expect(groups['your-turn'].map(({ id }) => id)).toEqual(['4']);
});

it('doesn’t count my own unplayed challenge as one for me', () => {
  const mine = row({ id: '1', state: 'your-turn', isCreator: true });
  const theirs = row({ id: '2', state: 'your-turn', isCreator: false });
  expect(challengesForMe([mine, theirs, row({ isCreator: false })])).toEqual([theirs]);
});

describe('describeRow', () => {
  it.each<[Partial<ChallengeListItem>, string, string | null]>([
    [{ state: 'your-turn', isCreator: false, myScore: null }, '@bob challenged you', '700 to beat'],
    [
      { state: 'your-turn', myScore: null, opponentUsername: null, opponentScore: null },
      'Yours, not played yet',
      null,
    ],
    [
      { state: 'waiting', opponentUsername: null, opponentScore: null, opponents: 0 },
      'Nobody’s played it yet',
      'You scored 800',
    ],
    [
      { opponentUsername: null, opponentScore: null, opponents: 0 },
      'Nobody played it in time',
      'You scored 800',
    ],
    [{}, 'You beat @bob', '800 to 700'],
    [{ myScore: 600 }, '@bob beat you', '600 to 700'],
    [{ myScore: 700, opponents: 2 }, 'You tied with @bob', '700 to 700 · 1 other played'],
    [{ opponents: 4 }, 'You beat @bob', '800 to 700 · 3 others played'],
  ])('%#: reads as a sentence', (changes, title, score) => {
    expect(describeRow(row(changes))).toEqual({ title, score });
  });
});

it('names the opponent when a challenge can’t be sent to them', () => {
  expect(createProblem('unavailable', 'bob')).toContain('@bob');
  expect(createProblem('not-friends')).not.toContain('@');
});
