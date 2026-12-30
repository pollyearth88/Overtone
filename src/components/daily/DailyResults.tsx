'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatPill } from '@/components/ui/StatPill';
import { CheckIcon, ClockIcon, TargetIcon, TrophyIcon, XIcon } from '@/components/ui/icons';
import { isFinished, saveAttempt, toAnswers, type DailyAttempt } from '@/lib/daily/attempt';
import { dailyQuestions, type DailyChallenge } from '@/lib/daily/challenge';
import {
  canPostScores,
  fetchStanding,
  postDaily,
  type DailyStanding,
  type PostOutcome,
} from '@/lib/daily/client';
import { scoreAttempt, type AttemptScore } from '@/lib/ranked/score';
import { shareText } from '@/lib/daily/share';
import { getMode } from '@/lib/modes/registry';

type Posting = 'idle' | 'posting' | PostOutcome['kind'];

const PROBLEMS: Partial<Record<Posting, string>> = {
  'already-played': 'You’d already posted a score today, so that one stands.',
  closed: 'That day’s challenge has closed, so this score can’t be posted.',
  rejected: 'The server didn’t accept this attempt, so it can’t be posted.',
  failed: 'Your score couldn’t be posted. It’s saved here, so you can try again.',
  'signed-out': 'You’ve been signed out. Sign in again to post your score.',
};

/** The score this device can work out for itself, with the server's own function. */
function localScore(challenge: DailyChallenge, attempt: DailyAttempt | null): AttemptScore | null {
  if (!attempt || !isFinished(attempt, challenge)) return null;
  try {
    return scoreAttempt(dailyQuestions(challenge), toAnswers(attempt.results));
  } catch {
    return null;
  }
}

export function DailyResults({
  challenge,
  attempt,
  standing: initial,
}: {
  challenge: DailyChallenge;
  attempt: DailyAttempt | null;
  standing: DailyStanding | null;
}) {
  const { status, userId } = useAuth();
  const [standing, setStanding] = useState(initial);
  const [posting, setPosting] = useState<Posting>('idle');
  const [shared, setShared] = useState<'idle' | 'copied' | 'failed'>('idle');

  const heading = useRef<HTMLHeadingElement>(null);

  // Announces the change of screen, and undoes the drill's scroll position.
  useEffect(() => heading.current?.focus(), []);

  const local = useMemo(() => localScore(challenge, attempt), [challenge, attempt]);
  const postable = attempt !== null && local !== null && !attempt.posted && canPostScores();

  const post = useCallback(async () => {
    if (!attempt) return;
    setPosting('posting');
    const outcome = await postDaily(challenge.date, toAnswers(attempt.results));
    if (outcome.kind === 'posted' || outcome.kind === 'already-played') {
      saveAttempt({ ...attempt, userId, posted: true });
      setStanding(await fetchStanding(challenge.date).catch(() => null));
    }
    setPosting(outcome.kind);
  }, [attempt, challenge.date, userId]);

  // Posts by itself only for the account that played it. An attempt made while
  // signed out waits for a tap, because on a shared device it may not be theirs.
  const own = userId !== null && attempt?.userId === userId;
  useEffect(() => {
    if (!own || !postable || standing !== null) return;
    // Deferred, so StrictMode's mount-unmount-mount posts once.
    const timer = setTimeout(() => void post(), 0);
    return () => clearTimeout(timer);
  }, [own, postable, standing, post]);

  const shown = standing ?? local;
  const marks = local?.marks ?? [];
  const canClaim = userId !== null && !own && postable && standing === null;

  const share = async () => {
    if (!shown) return;
    const text = shareText({
      challenge,
      score: shown.score,
      marks,
      rank: standing,
      url: `${window.location.origin}/daily`,
    });
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setShared('copied');
      }
    } catch (cause) {
      // Closing the share sheet is not a failure.
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) setShared('failed');
    }
  };

  return (
    <main id="main" className="flex flex-col gap-5 pt-2">
      <header>
        <p className="text-muted font-mono text-xs tracking-wide uppercase">
          Daily challenge · {getMode(challenge.mode).name}
        </p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-1 text-2xl font-semibold tracking-tight outline-none"
        >
          Done for today
        </h1>
      </header>

      {shown ? (
        <Card tone="primary" className="p-5">
          <p className="text-primary-fg/80 text-sm">
            {standing || posting === 'posted' ? 'Your score' : 'Your score, not posted yet'}
          </p>
          <p className="mt-1 font-mono text-4xl font-medium" data-testid="daily-score">
            {shown.score}
            <span className="text-primary-fg/80 text-base"> / 1000</span>
          </p>
          {standing ? (
            <p className="mt-2 inline-flex items-center gap-2 text-sm" data-testid="daily-rank">
              <TrophyIcon className="size-4" aria-hidden="true" />#{standing.rank} of{' '}
              {standing.players} so far today
            </p>
          ) : null}
        </Card>
      ) : (
        <p className="text-muted text-sm">
          You’ve played today, but this attempt can’t be scored. The app was probably updated while
          you were playing. Your streak still counts.
        </p>
      )}

      {shown ? (
        <div className="flex flex-wrap gap-2">
          <StatPill
            label="Accuracy"
            value={`${Math.round(shown.accuracy * 100)}%`}
            icon={<TargetIcon className="size-4" />}
          />
          <StatPill
            label="Median"
            value={`${(shown.medianMs / 1000).toFixed(1)}s`}
            icon={<ClockIcon className="size-4" />}
          />
        </div>
      ) : null}

      {marks.length > 0 ? (
        <ol className="grid grid-cols-10 gap-1" aria-label="How each question went">
          {marks.map((mark, index) => (
            <li
              key={index}
              className={`flex aspect-square items-center justify-center rounded-full ${
                mark === 1 ? 'bg-success-tint text-success' : 'bg-danger-tint text-danger'
              }`}
            >
              <span className="sr-only">
                Question {index + 1}: {mark === 1 ? 'right' : mark > 0 ? 'partly right' : 'wrong'}
              </span>
              {mark === 1 ? (
                <CheckIcon className="size-4" aria-hidden="true" />
              ) : mark > 0 ? (
                <span className="font-mono text-xs" aria-hidden="true">
                  ½
                </span>
              ) : (
                <XIcon className="size-4" aria-hidden="true" />
              )}
            </li>
          ))}
        </ol>
      ) : null}

      <p role="status" className="text-sm empty:hidden">
        {posting === 'posting' ? 'Posting your score…' : (PROBLEMS[posting] ?? '')}
      </p>

      <div className="flex flex-col gap-2">
        {posting === 'failed' ? (
          <Button fullWidth size="lg" onClick={() => void post()}>
            Try again
          </Button>
        ) : null}
        {canClaim && posting === 'idle' ? (
          <Button fullWidth size="lg" onClick={() => void post()}>
            Post this score to my account
          </Button>
        ) : null}
        {postable && (status === 'signedOut' || posting === 'signed-out') ? (
          <Link
            href="/auth/sign-in?next=/daily"
            className="bg-primary text-primary-fg rounded-control flex min-h-13 items-center justify-center px-5 font-medium"
          >
            Sign in to post your score
          </Link>
        ) : null}
        {shown ? (
          <Button fullWidth size="lg" variant="outline" onClick={() => void share()}>
            {shared === 'copied' ? 'Copied' : 'Share result'}
          </Button>
        ) : null}
        {shared === 'failed' ? (
          <p role="alert" className="text-danger text-center text-xs">
            This browser wouldn’t share or copy that.
          </p>
        ) : null}
        <Link
          href="/"
          className="text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm"
        >
          Back to Home
        </Link>
      </div>
    </main>
  );
}
