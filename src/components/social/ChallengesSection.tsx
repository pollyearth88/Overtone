'use client';

import { useState } from 'react';
import Link from 'next/link';

import { TimeLeft } from '@/components/challenge/TimeLeft';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChevronRightIcon, SwordsIcon } from '@/components/ui/icons';
import type { ChallengeListItem, ChallengeState } from '@/lib/challenges/client';
import { describeRow, groupChallenges } from '@/lib/challenges/summary';
import { useMyChallenges } from '@/lib/challenges/useMyChallenges';
import { getMode } from '@/lib/modes/registry';

const GROUPS: { state: ChallengeState; title: string }[] = [
  { state: 'your-turn', title: 'Your turn' },
  { state: 'waiting', title: 'Waiting' },
  { state: 'finished', title: 'Finished' },
];

/** Finished ones pile up; the rest don't. */
const FINISHED_SHOWN = 5;

function Row({ item }: { item: ChallengeListItem }) {
  const { title, score } = describeRow(item);
  return (
    <Link
      href={`/challenge/${item.id}`}
      className="border-border bg-surface hover:border-primary/40 rounded-card flex min-h-11 items-center gap-3 border p-4 transition-colors duration-150"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium wrap-break-word">{title}</span>
        <span className="text-muted mt-0.5 block text-xs">
          {getMode(item.mode).name} · level {item.level}
        </span>
        <span className="text-muted mt-0.5 flex flex-wrap gap-x-3 text-xs">
          {score ? <span className="font-mono">{score}</span> : null}
          {item.state === 'finished' ? null : <TimeLeft expiresAt={item.expiresAt} />}
        </span>
      </span>
      {item.state === 'your-turn' ? (
        <span className="text-primary text-sm font-medium">Play</span>
      ) : null}
      <ChevronRightIcon className="text-muted size-4 shrink-0" />
    </Link>
  );
}

/** The Play tab's challenges, grouped by whose turn it is. */
export function ChallengesSection() {
  const mine = useMyChallenges();
  const [showAll, setShowAll] = useState(false);
  const groups = mine.status === 'ready' ? groupChallenges(mine.items) : null;

  return (
    <section aria-labelledby="challenges" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5">
        <h2 id="challenges" className="text-base font-semibold">
          Challenges
        </h2>
        <Link
          href="/challenge/new"
          className="bg-primary text-primary-fg rounded-control flex min-h-11 items-center justify-center gap-2 px-4 font-medium"
        >
          <SwordsIcon className="size-5" />
          Challenge a friend
        </Link>
      </div>

      {mine.status === 'loading' ? (
        <p role="status" className="text-muted font-mono text-sm">
          Loading…
        </p>
      ) : null}

      {mine.status === 'error' ? (
        <Card>
          <p role="alert" className="text-sm">
            Your challenges didn’t load. Check your connection.
          </p>
          <Button variant="outline" className="mt-3" onClick={mine.reload}>
            Try again
          </Button>
        </Card>
      ) : null}

      {mine.status === 'ready' && mine.items.length === 0 ? (
        <p className="text-muted text-sm">
          None yet. Play ten questions, then send a friend the link to see who does better.
        </p>
      ) : null}

      {groups
        ? GROUPS.map(({ state, title }) => {
            const items = groups[state];
            if (items.length === 0) return null;
            const cut = state === 'finished' && !showAll && items.length > FINISHED_SHOWN;
            return (
              <div key={state} className="flex flex-col gap-2">
                <h3 id={`challenges-${state}`} className="text-sm font-medium">
                  {title}
                </h3>
                <ul aria-labelledby={`challenges-${state}`} className="flex flex-col gap-2">
                  {(cut ? items.slice(0, FINISHED_SHOWN) : items).map((item) => (
                    <li key={item.id}>
                      <Row item={item} />
                    </li>
                  ))}
                </ul>
                {cut ? (
                  <Button variant="ghost" onClick={() => setShowAll(true)}>
                    Show all {items.length}
                  </Button>
                ) : null}
              </div>
            );
          })
        : null}
    </section>
  );
}
