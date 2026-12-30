'use client';

import Link from 'next/link';

import { Avatar } from '@/components/Avatar';
import { SwordsIcon } from '@/components/ui/icons';
import { challengesForMe } from '@/lib/challenges/summary';
import { useMyChallenges } from '@/lib/challenges/useMyChallenges';
import { getMode } from '@/lib/modes/registry';

/**
 * Home's "Head to head": the newest challenge waiting for this person. Nothing
 * at all, heading included, when there isn't one or it can't be known.
 */
export function FriendChallengeRow() {
  const mine = useMyChallenges();
  const [newest, ...rest] = mine.status === 'ready' ? challengesForMe(mine.items) : [];
  if (!newest || newest.opponentUsername === null) return null;

  const from = newest.opponentUsername;
  return (
    <section aria-labelledby="head-to-head">
      <h2 id="head-to-head" className="mb-2.5 text-base font-semibold">
        Head to head
      </h2>
      <Link
        href={`/challenge/${newest.id}`}
        className="border-border bg-surface hover:border-primary/40 rounded-card flex min-h-11 items-center gap-3 border p-4 transition-colors duration-150"
      >
        <span aria-hidden="true">
          <Avatar initials={from.slice(0, 2).toUpperCase()} label="" size="sm" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium wrap-break-word">@{from} challenged you</span>
          <span className="text-muted block text-xs">
            {getMode(newest.mode).name} · level {newest.level} ·{' '}
            <span className="font-mono">{newest.opponentScore}</span> to beat
          </span>
        </span>
        <span className="text-primary inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap">
          <SwordsIcon width={18} height={18} />
          Play
        </span>
      </Link>
      {rest.length > 0 ? (
        <Link
          href="/play"
          className="text-primary mt-1 flex min-h-11 items-center justify-center text-sm font-medium"
        >
          {rest.length} more waiting for you
        </Link>
      ) : null}
    </section>
  );
}
