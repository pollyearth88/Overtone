import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DailyChallengeCard } from './DailyChallengeCard';
import { StreakPill } from './StreakPill';
import { newAttempt, saveAttempt } from '@/lib/daily/attempt';
import { dailyQuestions, localDailyChallenge, utcDate } from '@/lib/daily/challenge';
import { computeStreak } from '@/lib/streaks/streak';

vi.mock('@/lib/supabase/env', () => ({
  isSupabaseConfigured: () => false,
  supabaseConfig: () => null,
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

beforeEach(() => localStorage.clear());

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
