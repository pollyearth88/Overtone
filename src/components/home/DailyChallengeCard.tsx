'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { OfflineCard } from '@/components/offline/OfflineCard';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { CheckIcon, ClockIcon, PlayIcon } from '@/components/ui/icons';
import { formatCountdown, msUntilReset } from '@/lib/daily/challenge';
import { canPostScores } from '@/lib/daily/client';
import { useDaily } from '@/lib/daily/useDaily';
import { useOnline } from '@/lib/offline/useOnline';
import { getMode } from '@/lib/modes/registry';

/** Time until UTC midnight, kept current. */
function Countdown() {
  const [left, setLeft] = useState(() => msUntilReset(new Date()));
  useEffect(() => {
    const timer = setInterval(() => setLeft(msUntilReset(new Date())), 15_000);
    return () => clearInterval(timer);
  }, []);
  const text = formatCountdown(left);
  return (
    <span
      className="text-primary-fg/80 inline-flex items-center gap-1.5 font-mono text-xs whitespace-nowrap"
      data-testid="daily-countdown"
    >
      <ClockIcon width={14} height={14} aria-hidden="true" />
      <span className="sr-only">Next challenge in </span>
      {text}
    </span>
  );
}

const ACTION =
  'bg-primary-fg text-primary rounded-control mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 px-5 py-3 font-medium transition-opacity duration-150 hover:opacity-90';

/** The hero card: today's shared set, same questions for everyone. */
export function DailyChallengeCard() {
  const daily = useDaily();
  const { userId } = useAuth();
  const online = useOnline();

  if (daily.status === 'loading') {
    return (
      <div
        className="bg-primary/80 rounded-card min-h-44 animate-pulse motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }

  if (daily.status === 'error' && !online) {
    return (
      <OfflineCard title="The daily challenge needs a connection">
        It’ll be here when you’re back online. Practice still works, and it counts for your streak.
      </OfflineCard>
    );
  }

  if (daily.status === 'error') {
    return (
      <Card>
        <h2 className="font-medium">Today’s challenge didn’t load</h2>
        <p className="text-muted mt-1 text-sm">
          Check your connection. Practice still works without one.
        </p>
        <Button variant="outline" className="mt-3" onClick={daily.reload}>
          Try again
        </Button>
      </Card>
    );
  }

  const { challenge, attempt, standing, done } = daily;
  const started = !done && attempt !== null && attempt.results.length > 0;
  const unposted = done && standing === null && canPostScores();

  return (
    <Card tone="primary" className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Chip tone="accent" className="uppercase">
            Daily challenge
          </Chip>
          <h2 className="mt-3 text-xl leading-snug font-semibold">
            {challenge.questionCount} questions · {getMode(challenge.mode).name}
          </h2>
          <p className="text-primary-fg/80 mt-1 text-sm">Same set for everyone today</p>
        </div>
        <Countdown />
      </div>

      {done ? (
        <>
          <p className="bg-primary-fg/15 rounded-control mt-4 flex min-h-11 items-center gap-2 px-4 py-2.5 text-sm font-medium">
            <CheckIcon width={18} height={18} aria-hidden="true" />
            {standing
              ? `Played today · ${standing.score} points · #${standing.rank} of ${standing.players}`
              : 'Played today'}
          </p>
          <Link href="/daily" className={ACTION}>
            {!unposted
              ? 'See your result'
              : userId === null
                ? 'See your result and post it'
                : 'Post your score'}
          </Link>
        </>
      ) : (
        <Link href="/daily" className={ACTION}>
          <PlayIcon width={20} height={20} aria-hidden="true" />
          {started ? 'Finish today’s challenge' : 'Play today’s challenge'}
        </Link>
      )}
    </Card>
  );
}
