'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { DrillBody, useDrillKeyboard } from '@/components/drill/Drill';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DailyResults } from './DailyResults';
import { isFinished, newAttempt, saveAttempt, type DailyAttempt } from '@/lib/daily/attempt';
import { dailyQuestions, type DailyChallenge } from '@/lib/daily/challenge';
import { useDaily } from '@/lib/daily/useDaily';
import { getMode } from '@/lib/modes/registry';
import { useDrillStore } from '@/lib/session/drillStore';

/** The daily challenge: an intro, the ordinary drill, then the result. */
export function Daily() {
  const router = useRouter();
  const { userId } = useAuth();
  const daily = useDaily();
  /** Set while playing, and afterwards so midnight can't swap the result out. */
  const [playing, setPlaying] = useState<{
    challenge: DailyChallenge;
    attempt: DailyAttempt;
  } | null>(null);
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({ id: null, nonce: 0 });
  const startWith = useDrillStore((state) => state.startWith);
  const reset = useDrillStore((state) => state.reset);

  useEffect(() => () => reset(), [reset]);
  useDrillKeyboard(setShake);

  const begin = useCallback(
    async (challenge: DailyChallenge, saved: DailyAttempt | null) => {
      const attempt = saved ?? newAttempt(challenge, userId);
      saveAttempt(attempt);
      setPlaying({ challenge, attempt });
      await startWith(
        { questions: dailyQuestions(challenge), progressByMode: {}, resume: attempt.results },
        {
          mode: challenge.mode,
          level: challenge.level,
          seed: challenge.seed,
          kind: 'daily',
        },
      );
    },
    [startWith, userId],
  );

  // Save after every answer, before the feedback has finished playing.
  useEffect(() => {
    if (!playing) return;
    return useDrillStore.subscribe((state, previous) => {
      if (state.kind !== 'daily' || state.results === previous.results) return;
      if (state.results.length <= playing.attempt.results.length) return;
      const attempt = { ...playing.attempt, results: [...state.results] };
      saveAttempt(attempt);
      setPlaying({ challenge: playing.challenge, attempt });
    });
  }, [playing]);

  const close = () => {
    reset();
    router.push('/');
  };

  const results = useMemo(
    () =>
      playing && isFinished(playing.attempt, playing.challenge) ? (
        <DailyResults challenge={playing.challenge} attempt={playing.attempt} standing={null} />
      ) : (
        <main id="main" />
      ),
    [playing],
  );

  if (playing) {
    return (
      <DrillBody
        title="Daily challenge"
        level={playing.challenge.level}
        kind="daily"
        maxLevel={null}
        summary={results}
        shake={shake}
        setShake={setShake}
        onClose={close}
        onRestart={() => void begin(playing.challenge, playing.attempt)}
      />
    );
  }

  if (daily.status === 'loading') {
    return (
      <main id="main" className="pt-2">
        <p className="text-muted font-mono text-sm">Loading today’s challenge…</p>
      </main>
    );
  }

  if (daily.status === 'error') {
    return (
      <main id="main" className="flex flex-col gap-4 pt-2">
        <h1 className="text-xl font-semibold">Today’s challenge didn’t load</h1>
        <p className="text-muted text-sm">Check your connection, then try again.</p>
        <Button onClick={daily.reload}>Try again</Button>
        <Button variant="ghost" onClick={close}>
          Back to Home
        </Button>
      </main>
    );
  }

  const { challenge, attempt, standing, done } = daily;
  if (done) {
    return <DailyResults challenge={challenge} attempt={attempt} standing={standing} />;
  }

  const mode = getMode(challenge.mode);
  const answered = attempt?.results.length ?? 0;
  return (
    <main id="main" className="flex min-h-[calc(100dvh-3rem)] flex-col gap-5 pt-4">
      <header>
        <p className="text-accent-strong font-mono text-xs tracking-wide uppercase">
          Daily challenge
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{mode.name}</h1>
        <p className="text-muted mt-1 text-sm">{mode.generator.levelLabel(challenge.level)}</p>
      </header>
      <Card>
        <ul className="flex flex-col gap-2 text-sm">
          <li>{challenge.questionCount} questions, the same ones for everyone today.</li>
          <li>One attempt. If you leave, you pick up where you stopped.</li>
          <li>Up to 100 points a question: 70 for being right, 30 for being quick.</li>
        </ul>
      </Card>
      <p className="text-muted text-sm">
        This doesn’t change your levels, whichever way it goes.
        {userId === null ? ' You can play now and sign in afterwards to post your score.' : ''}
      </p>
      <div className="mt-auto flex flex-col gap-2 pb-2">
        <Button fullWidth size="lg" onClick={() => void begin(challenge, attempt)}>
          {answered > 0 ? `Continue from question ${answered + 1}` : 'Start'}
        </Button>
        <Button fullWidth variant="ghost" onClick={close}>
          Not now
        </Button>
      </div>
    </main>
  );
}
