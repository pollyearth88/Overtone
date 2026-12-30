import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DailyChallengeCard } from './DailyChallengeCard';
import { FriendChallengeRow } from './FriendChallengeRow';
import { StreakPill } from './StreakPill';
import type * as AuthModule from '@/components/auth/AuthProvider';
import { fetchMyChallenges, type ChallengeListItem } from '@/lib/challenges/client';
import { newAttempt, saveAttempt } from '@/lib/daily/attempt';
import { dailyQuestions, localDailyChallenge, utcDate } from '@/lib/daily/challenge';
import { computeStreak } from '@/lib/streaks/streak';

vi.mock('@/lib/supabase/env', () => ({
  isSupabaseConfigured: () => false,
  supabaseConfig: () => null,
}));

/** Signed out unless a test says otherwise, as the real one is without a provider. */
let auth: Partial<AuthModule.AuthContextValue> = {};
vi.mock('@/components/auth/AuthProvider', async (original) => {
  const actual = await original<typeof AuthModule>();
  return { ...actual, useAuth: () => ({ ...actual.useAuth(), ...auth }) };
});
vi.mock('@/lib/challenges/client', async (original) => ({
  ...(await original<object>()),
  fetchMyChallenges: vi.fn(),
}));

const challenge = localDailyChallenge(utcDate(new Date()));

/** Results for the first `count` questions, all right. */
function results(count: number) {
  return dailyQuestions(challenge)
    .slice(0, count)
    .map((question) => ({
      questionId: question.id,
      mode: question.mode,
      itemKey: question.itemKey,
      chosenId: question.correctChoiceId,
      correctId: question.correctChoiceId,
      correct: true,
      responseMs: 2000,
    }));
}

beforeEach(() => {
  localStorage.clear();
  auth = {};
  vi.mocked(fetchMyChallenges).mockReset();
});

describe('DailyChallengeCard', () => {
  it('offers today’s challenge with the time left', async () => {
    render(<DailyChallengeCard />);
    expect(await screen.findByRole('link', { name: /Play today/ })).toHaveAttribute(
      'href',
      '/daily',
    );
    expect(screen.getByTestId('daily-countdown')).toHaveTextContent(/\d+m$/);
  });

  it('offers to finish one that was left halfway', async () => {
    saveAttempt({ ...newAttempt(challenge, null), results: results(4) });
    render(<DailyChallengeCard />);
    expect(await screen.findByRole('link', { name: /Finish today/ })).toBeVisible();
  });

  it('shows it as done once finished, and never offers another go', async () => {
    saveAttempt({ ...newAttempt(challenge, null), results: results(10) });
    render(<DailyChallengeCard />);
    expect(await screen.findByText('Played today')).toBeVisible();
    expect(screen.queryByRole('link', { name: /Play today|Finish/ })).toBeNull();
  });

  it('ignores yesterday’s attempt', async () => {
    saveAttempt({ ...newAttempt(challenge, null), date: '2020-01-01', results: results(10) });
    render(<DailyChallengeCard />);
    expect(await screen.findByRole('link', { name: /Play today/ })).toBeVisible();
  });
});

describe('StreakPill', () => {
  it('says in words what the number and colour show', () => {
    render(<StreakPill streak={computeStreak(['2026-12-07', '2026-12-09'], '2026-12-09')} />);
    expect(
      screen.getByRole('img', {
        name: '2 day streak, best 2. Today counts. This week’s streak freeze is used.',
      }),
    ).toHaveTextContent('2');
  });
});

describe('FriendChallengeRow', () => {
  const SIGNED_IN = { status: 'signedIn', ready: true, userId: 'me' } as const;
  const sent = (changes: Partial<ChallengeListItem> = {}): ChallengeListItem => ({
    id: 'newest',
    mode: 'intervals',
    level: 2,
    state: 'your-turn',
    isCreator: false,
    expiresAt: '2099-01-01T00:00:00Z',
    myScore: null,
    opponentUsername: 'dana',
    opponentScore: 840,
    opponents: 1,
    ...changes,
  });

  it('links straight to the newest challenge waiting for me', async () => {
    auth = SIGNED_IN;
    vi.mocked(fetchMyChallenges).mockResolvedValue([
      sent({ id: 'mine', isCreator: true, opponentUsername: null, opponentScore: null }),
      sent(),
      sent({ id: 'older', opponentUsername: 'eli' }),
      sent({ id: 'done', state: 'finished' }),
    ]);
    render(<FriendChallengeRow />);
    const link = await screen.findByRole('link', { name: /@dana challenged you/ });
    expect(link).toHaveAttribute('href', '/challenge/newest');
    expect(link).toHaveTextContent('Intervals · level 2 · 840 to beat');
    expect(screen.getByRole('heading', { name: 'Head to head' })).toBeVisible();
    expect(screen.getByRole('link', { name: '1 more waiting for you' })).toHaveAttribute(
      'href',
      '/play',
    );
  });

  it('is gone, heading and all, when none are waiting for me', async () => {
    auth = SIGNED_IN;
    vi.mocked(fetchMyChallenges).mockResolvedValue([
      sent({ isCreator: true }),
      sent({ state: 'finished' }),
    ]);
    const { container } = render(<FriendChallengeRow />);
    await act(async () => undefined);
    expect(fetchMyChallenges).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('is gone when they can’t be loaded', async () => {
    auth = SIGNED_IN;
    vi.mocked(fetchMyChallenges).mockRejectedValue(new Error('offline'));
    const { container } = render(<FriendChallengeRow />);
    await act(async () => undefined);
    expect(fetchMyChallenges).toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('is gone, and asks for nothing, while signed out', async () => {
    const { container } = render(<FriendChallengeRow />);
    await act(async () => undefined);
    expect(fetchMyChallenges).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });
});
