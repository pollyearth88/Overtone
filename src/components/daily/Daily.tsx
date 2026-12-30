'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { DrillBody } from '@/components/drill/Drill';
import { useFixedAttempt } from '@/components/drill/useFixedAttempt';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { DailyResults } from './DailyResults';
import { isFinished, newAttempt, saveAttempt, type DailyAttempt } from '@/lib/daily/attempt';
import type { DailyChallenge } from '@/lib/daily/challenge';
import { useDaily } from '@/lib/daily/useDaily';
import { useOnline } from '@/lib/offline/useOnline';
import { getMode } from '@/lib/modes/registry';

/** Outside the component, so it stays the same function between renders. */
const save = (_: DailyChallenge, attempt: DailyAttempt) => saveAttempt(attempt);

/** The daily challenge: an intro, the ordinary drill, then the result. */
export function Daily() {
  const router = useRouter();
  const { userId } = useAuth();
  const daily = useDaily();
  const online = useOnline();
  // Kept on screen once finished, so midnight can't swap the result out.
  const { playing, begin, reset, drillProps } = useFixedAttempt('daily', save);

  const close = () => {
    reset();
    router.push('/');
  };

  const results = useMemo(
    () =>
      playing && isFinished(playing.attempt, playing.set) ? (
        <DailyResults challenge={playing.set} attempt={playing.attempt} standing={null} />
      ) : (
        <main id="main" />
      ),
    [playing],
  );

  if (playing) {
    return (
      <DrillBody
        {...drillProps}
        title="Daily challenge"
        level={playing.set.level}
        summary={results}
        onClose={close}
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
        <h1 className="text-xl font-semibold">
          {online ? 'Today’s challenge didn’t load' : 'You’re offline'}
        </h1>
        <p className="text-muted text-sm">
          {online
            ? 'Check your connection, then try again.'
            : 'The daily challenge needs a connection. Practice still works, and it counts for your streak.'}
        </p>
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
        <Button
          fullWidth
          size="lg"
          onClick={() => void begin(challenge, attempt ?? newAttempt(challenge, userId))}
        >
          {answered > 0 ? `Continue from question ${answered + 1}` : 'Start'}
        </Button>
        <Button fullWidth variant="ghost" onClick={close}>
          Not now
        </Button>
      </div>
    </main>
  );
}
