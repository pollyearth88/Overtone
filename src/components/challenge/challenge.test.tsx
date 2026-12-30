import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ChallengeResults } from './ChallengeResults';
import { SessionSummary } from '@/components/drill/SessionSummary';
import { ChallengesSection } from '@/components/social/ChallengesSection';
import { loadChallengeAttempt, saveChallengeAttempt } from '@/lib/challenges/attempt';
import * as client from '@/lib/challenges/client';
import type { Challenge, ChallengeListItem, ChallengeScore } from '@/lib/challenges/client';
import type { Attempt } from '@/lib/ranked/attempt';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

let userId = 'me';
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ status: 'signedIn', ready: true, userId }),
}));
vi.mock('@/lib/social/client', async (original) => ({
  ...(await original<object>()),
  fetchFriends: vi.fn(async () => ({
    friends: ['bob', 'dana'],
    incoming: [],
    outgoing: [],
    blocked: [],
  })),
}));
vi.mock('@/lib/challenges/client', async (original) => ({
  ...(await original<object>()),
  createChallenge: vi.fn(),
  submitChallenge: vi.fn(),
  fetchChallenge: vi.fn(),
  fetchChallengeScores: vi.fn(),
  fetchMyChallenges: vi.fn(),
  inviteToChallenge: vi.fn(),
}));
const api = vi.mocked(client);

const challenge: Challenge = {
  id: 'c1',
  mode: 'chords',
  level: 2,
  questionCount: 10,
  seed: 'seed',
  creatorUsername: 'bob',
  creatorScore: 700,
  expiresAt: '2099-01-01T00:00:00Z',
  expired: false,
  isCreator: false,
  played: false,
};
const attempt: Attempt = { seed: 'seed', userId: 'me', results: [], posted: false };
const score = (username: string, points: number, isMe = false): ChallengeScore => ({
  username,
  score: points,
  accuracy: 0.8,
  medianMs: 2340,
  isMe,
  isCreator: false,
});
const saved = () => loadChallengeAttempt('c1', 'seed', 'me');

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  sessionStorage.clear();
  userId = 'me';
  saveChallengeAttempt('c1', 'me', attempt);
  api.fetchChallenge.mockResolvedValue({ ...challenge, played: true });
  api.fetchChallengeScores.mockResolvedValue([score('me', 800, true), score('bob', 700)]);
});

describe('sending a finished attempt', () => {
  it('keeps it when the network fails, and sends it on Try again', async () => {
    api.submitChallenge.mockResolvedValueOnce({ ok: false, reason: 'failed' });
    render(<ChallengeResults challenge={challenge} attempt={attempt} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('It’s saved here');
    expect(saved()).not.toBeNull();

    api.submitChallenge.mockResolvedValueOnce({ ok: true });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'You won' })).toBeVisible();
    expect(saved()).toBeNull();
  });

  it('shows the result when the server already has one', async () => {
    api.submitChallenge.mockResolvedValue({ ok: false, reason: 'duplicate' });
    api.fetchChallengeScores.mockResolvedValue([score('me', 700, true), score('bob', 700)]);
    render(<ChallengeResults challenge={challenge} attempt={attempt} />);
    expect(await screen.findByRole('heading', { name: 'It’s a tie' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['expired', /closed before/],
    ['not-found', /isn’t available any more/],
    ['invalid', /didn’t accept/],
  ] as const)('says why %s doesn’t count, and offers no retry', async (reason, words) => {
    api.submitChallenge.mockResolvedValue({ ok: false, reason });
    render(<ChallengeResults challenge={challenge} attempt={attempt} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('won’t send one person’s attempt as another’s', async () => {
    userId = 'someone-else';
    render(<ChallengeResults challenge={challenge} attempt={attempt} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('the account you played with');
    expect(api.submitChallenge).not.toHaveBeenCalled();
    expect(saved()).not.toBeNull();
  });
});

describe('results', () => {
  const played = { ...challenge, played: true };

  it('never sends anything for one already played', async () => {
    render(<ChallengeResults challenge={played} attempt={null} />);
    await screen.findByRole('heading', { name: 'You won' });
    expect(api.submitChallenge).not.toHaveBeenCalled();
    const [, points, accuracy, time] = screen.getAllByRole('row');
    expect(points).toHaveTextContent('Score800700');
    expect(accuracy).toHaveTextContent('80%80%');
    expect(time).toHaveTextContent('2.3s2.3s');
  });

  it('rematches the same opponent at the same level', async () => {
    api.createChallenge.mockResolvedValue({ ok: true, id: 'c2' });
    render(<ChallengeResults challenge={played} attempt={null} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Rematch' }));
    expect(api.createChallenge).toHaveBeenCalledWith({ mode: 'chords', level: 2, opponent: 'bob' });
    expect(push).toHaveBeenCalledWith('/challenge/c2');
  });

  it('sets a creator against each opponent, and offers only friends who haven’t played', async () => {
    const mine = { ...played, isCreator: true };
    api.fetchChallenge.mockResolvedValue(mine);
    api.fetchChallengeScores.mockResolvedValue([
      score('eli', 900),
      score('bob', 700),
      score('me', 800, true),
    ]);
    api.inviteToChallenge.mockResolvedValue('sent');
    render(<ChallengeResults challenge={mine} attempt={null} />);
    expect(await screen.findByRole('heading', { name: '2 people have played' })).toBeVisible();
    expect(screen.getByText('@eli won')).toBeVisible();
    expect(screen.getByText('You won')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Send to @bob' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Send to @dana' }));
    expect(await screen.findByText('Sent')).toBeVisible();
    expect(api.inviteToChallenge).toHaveBeenCalledWith('c1', 'dana');
  });

  it('has nothing to share once a creator’s challenge has expired unplayed', async () => {
    const mine = { ...played, isCreator: true, expired: true };
    api.fetchChallenge.mockResolvedValue(mine);
    api.fetchChallengeScores.mockResolvedValue([score('me', 800, true)]);
    render(<ChallengeResults challenge={mine} attempt={null} />);
    expect(await screen.findByText(/Nobody played this one/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Share the link' })).toBeNull();
  });
});

describe('ChallengesSection', () => {
  const item = (id: string, changes: Partial<ChallengeListItem> = {}): ChallengeListItem => ({
    id,
    mode: 'chords',
    level: 2,
    state: 'finished',
    isCreator: true,
    expiresAt: '2099-01-01T00:00:00Z',
    myScore: 800,
    opponentUsername: 'bob',
    opponentScore: 700,
    opponents: 1,
    ...changes,
  });

  it('groups them, skips an empty group and holds back old finished ones', async () => {
    api.fetchMyChallenges.mockResolvedValue([
      item('turn', { state: 'your-turn', isCreator: false, myScore: null }),
      ...Array.from({ length: 7 }, (_, index) => item(`f${index}`)),
    ]);
    render(<ChallengesSection />);
    const turn = await screen.findByRole('list', { name: 'Your turn' });
    expect(within(turn).getByRole('link')).toHaveAttribute('href', '/challenge/turn');
    expect(screen.queryByRole('heading', { name: 'Waiting' })).toBeNull();

    const finished = screen.getByRole('list', { name: 'Finished' });
    expect(within(finished).getAllByRole('link')).toHaveLength(5);
    await userEvent.click(screen.getByRole('button', { name: 'Show all 7' }));
    expect(within(finished).getAllByRole('link')).toHaveLength(7);
  });

  it('can try again after an error', async () => {
    api.fetchMyChallenges.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    render(<ChallengesSection />);
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/None yet/)).toBeVisible();
  });
});

describe('SessionSummary', () => {
  const props = {
    answers: [],
    heading: 'Chords',
    level: 3,
    maxLevel: 5,
    bestCombo: 0,
    kind: 'practice' as const,
    onPracticeAgain: () => undefined,
    onTakeTest: () => undefined,
  };

  it('offers the same skill and level as a challenge', () => {
    render(<SessionSummary {...props} mode="chords" />);
    expect(screen.getByRole('link', { name: 'Challenge a friend' })).toHaveAttribute(
      'href',
      '/challenge/new?mode=chords&level=3',
    );
  });

  it('doesn’t in mixed review', () => {
    render(<SessionSummary {...props} mode={null} maxLevel={null} />);
    expect(screen.queryByRole('link', { name: 'Challenge a friend' })).toBeNull();
  });
});
