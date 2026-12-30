'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { OutcomeMark } from './OutcomeMark';
import { SharePanel } from './SharePanel';
import { ScoreTable } from './ScoreTable';
import { useCreateChallenge } from './useCreateChallenge';
import { clearChallengeAttempt, toAnswers } from '@/lib/challenges/attempt';
import {
  fetchChallenge,
  fetchChallengeScores,
  submitChallenge,
  type Challenge,
  type ChallengeRefusal,
  type ChallengeScore,
} from '@/lib/challenges/client';
import { newChallengePath } from '@/lib/challenges/paths';
import { outcomeOf, outcomeText, submitProblem } from '@/lib/challenges/summary';
import { getMode } from '@/lib/modes/registry';
import type { Attempt } from '@/lib/ranked/attempt';
import { fetchFriends } from '@/lib/social/client';

type Sending =
  'waiting' | 'sending' | 'saved' | { refused: Exclude<ChallengeRefusal, 'duplicate'> };

interface Loaded {
  challenge: Challenge;
  scores: ChallengeScore[];
  /** `null` when the list couldn't be read, which costs only the friends part. */
  friends: string[] | null;
}

/**
 * After the last answer, and every visit from then on. An attempt the server
 * doesn't have yet is sent first, so closing the page early only delays it.
 */
export function ChallengeResults({
  challenge: initial,
  attempt,
}: {
  challenge: Challenge;
  attempt: Attempt | null;
}) {
  const { userId } = useAuth();
  const { id } = initial;
  const [sending, setSending] = useState<Sending>(initial.played ? 'saved' : 'waiting');
  const [loaded, setLoaded] = useState<Loaded | 'error' | null>(null);
  const [version, setVersion] = useState(0);
  const rematch = useCreateChallenge();
  const heading = useRef<HTMLHeadingElement>(null);

  const send = useCallback(async () => {
    if (!attempt) return;
    // Somebody else may have signed in, in another tab, while this was played.
    if (attempt.userId === null || attempt.userId !== userId) {
      setSending({ refused: 'signed-out' });
      return;
    }
    setSending('sending');
    const outcome = await submitChallenge(id, toAnswers(attempt.results));
    if (outcome.ok || outcome.reason === 'duplicate') {
      clearChallengeAttempt(id, attempt.userId);
      setSending('saved');
    } else {
      setSending({ refused: outcome.reason });
    }
  }, [attempt, id, userId]);

  useEffect(() => {
    if (sending !== 'waiting') return;
    // Deferred, so StrictMode's mount-unmount-mount sends once.
    const timer = setTimeout(() => void send(), 0);
    return () => clearTimeout(timer);
  }, [sending, send]);

  const saved = sending === 'saved';
  useEffect(() => {
    if (!saved) return;
    let cancelled = false;
    void Promise.all([
      // Again, because saving the creator's score is what starts the seven days.
      fetchChallenge(id),
      fetchChallengeScores(id),
      fetchFriends().then(
        ({ friends }) => friends,
        () => null,
      ),
    ])
      .then(([challenge, scores, friends]): Loaded => {
        return { challenge: challenge ?? initial, scores, friends };
      })
      .catch(() => 'error' as const)
      .then((next) => {
        if (!cancelled) setLoaded(next);
      });
    return () => {
      cancelled = true;
    };
  }, [saved, id, initial, version]);

  const refused = typeof sending === 'object' ? sending.refused : null;
  const screen = refused ?? (loaded === null ? 'loading' : loaded === 'error' ? 'error' : 'ready');
  // Announces each change of screen, and undoes the drill's scroll position.
  useEffect(() => heading.current?.focus(), [screen]);

  const mode = getMode(initial.mode);
  const frame = (title: React.ReactNode, body: React.ReactNode) => (
    <main id="main" className="flex flex-col gap-5 pt-2">
      <header>
        <p className="text-muted font-mono text-xs tracking-wide uppercase">
          Friend challenge · {mode.name} · level {initial.level}
        </p>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-1.5 text-2xl font-semibold tracking-tight wrap-break-word outline-none"
        >
          {title}
        </h1>
      </header>
      {body}
      <Link
        href="/play"
        className="text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm"
      >
        Back to Play
      </Link>
    </main>
  );

  if (refused !== null) {
    const retryable = refused === 'failed' || refused === 'limit';
    const account = refused === 'signed-out' || refused === 'no-username';
    return frame(
      retryable || account ? 'Your score isn’t in yet' : 'This one didn’t count',
      <>
        <p role="alert" className="text-sm">
          {submitProblem(refused)}
        </p>
        {retryable ? (
          <Button fullWidth size="lg" onClick={() => void send()}>
            Try again
          </Button>
        ) : (
          <Link
            href={
              refused === 'signed-out'
                ? `/auth/sign-in?next=${encodeURIComponent(`/challenge/${id}`)}`
                : refused === 'no-username'
                  ? `/auth/username?next=${encodeURIComponent(`/challenge/${id}`)}`
                  : newChallengePath({ mode: initial.mode, level: initial.level })
            }
            className="bg-primary text-primary-fg rounded-control flex min-h-13 items-center justify-center px-5 font-medium"
          >
            {refused === 'signed-out'
              ? 'Sign in'
              : refused === 'no-username'
                ? 'Pick a username'
                : 'Make a new challenge'}
          </Link>
        )}
      </>,
    );
  }

  if (loaded === 'error') {
    return frame(
      'Your score is in',
      <>
        <p role="alert" className="text-sm">
          The result didn’t load. Check your connection, then try again.
        </p>
        <Button
          fullWidth
          size="lg"
          onClick={() => {
            setLoaded(null);
            setVersion((v) => v + 1);
          }}
        >
          Try again
        </Button>
      </>,
    );
  }

  const mine = loaded?.scores.find((score) => score.isMe);
  if (loaded === null || !mine) {
    return frame(
      saved ? 'Your score is in' : 'All done',
      <p role="status" className="text-muted text-sm">
        {saved ? 'Loading the result…' : 'Sending your score…'}
      </p>,
    );
  }

  const { challenge, scores, friends } = loaded;
  const others = scores.filter((score) => !score.isMe);
  const only = others.length === 1 ? others[0] : undefined;
  const isFriend = (username: string) => friends?.includes(username) ?? false;

  const rematchButton = (opponent: string, big: boolean) => (
    <Button
      fullWidth
      size={big ? 'lg' : 'md'}
      variant={big ? 'primary' : 'outline'}
      disabled={rematch.busy}
      aria-label={big ? undefined : `Rematch with @${opponent}`}
      onClick={() =>
        void rematch.create({ mode: challenge.mode, level: challenge.level, opponent }, 'push')
      }
    >
      {rematch.busy ? 'Making it…' : 'Rematch'}
    </Button>
  );
  const rematchProblem = rematch.problem ? (
    <p role="alert" className="text-danger text-sm">
      {rematch.problem}
    </p>
  ) : null;

  const share = challenge.isCreator ? (
    <SharePanel
      challenge={challenge}
      score={mine.score}
      friends={friends?.filter((name) => !others.some((other) => other.username === name)) ?? null}
      first={others.length === 0}
    />
  ) : null;

  if (only) {
    const outcome = outcomeOf(mine.score, only.score);
    return frame(
      <span className="flex items-center gap-2.5" data-testid="outcome">
        <OutcomeMark outcome={outcome} />
        <span className="min-w-0">{outcomeText(outcome, only.username)}</span>
      </span>,
      <>
        <ScoreTable mine={mine} theirs={only} isFriend={isFriend(only.username)} />
        <div className="flex flex-col gap-2">
          {rematchProblem}
          {rematchButton(only.username, true)}
          <p className="text-muted text-center text-xs">
            New questions, same skill and level. You play first.
          </p>
        </div>
        {share}
      </>,
    );
  }

  return frame(
    others.length === 0 ? 'Your score is in' : `${others.length} people have played`,
    <>
      <Card tone="primary" className="p-5">
        <p className="text-primary-fg/80 text-sm">Your score</p>
        <p className="mt-1 font-mono text-4xl font-medium" data-testid="challenge-score">
          {mine.score}
          <span className="text-primary-fg/80 text-base"> / 1000</span>
        </p>
        <p className="text-primary-fg/80 mt-2 font-mono text-xs">
          {Math.round(mine.accuracy * 100)}% right · {(mine.medianMs / 1000).toFixed(1)}s median
        </p>
      </Card>
      {others.length > 0 ? (
        <section aria-labelledby="opponents" className="flex flex-col gap-2.5">
          <h2 id="opponents" className="text-base font-semibold">
            You against each of them
          </h2>
          {rematchProblem}
          <ul className="flex flex-col gap-2.5">
            {others.map((other) => {
              const outcome = outcomeOf(mine.score, other.score);
              return (
                <li key={other.username}>
                  <Card className="flex flex-col gap-3">
                    <p className="flex items-center gap-2 font-medium">
                      <OutcomeMark outcome={outcome} small />
                      <span className="min-w-0 truncate">
                        {outcomeText(outcome, other.username)}
                      </span>
                    </p>
                    <ScoreTable
                      mine={mine}
                      theirs={other}
                      isFriend={isFriend(other.username)}
                      bare
                    />
                    {rematchButton(other.username, false)}
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      ) : challenge.expired ? (
        <p className="text-sm">Nobody played this one before it expired.</p>
      ) : null}
      {share}
    </>,
  );
}
