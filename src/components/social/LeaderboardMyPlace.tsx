'use client';

import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';
import type { Board, MyPlace } from '@/lib/social/client';
import { formatNumber } from '@/lib/social/leaderboard';

const NOT_PLAYED: Record<Board, string> = {
  today: 'You haven’t played yet today.',
  week: 'You haven’t played yet this week.',
  all: 'You haven’t played a daily challenge yet.',
};

const LINK = 'text-primary inline-flex min-h-11 items-center font-medium underline';

/** Where I am on a board, whether or not my row is on screen. */
export function LeaderboardMyPlace({
  board,
  place,
  hidden,
  offerDaily,
  onJump,
}: {
  board: Board;
  place: MyPlace;
  /** I've hidden myself, and this is a board that leaves me out. */
  hidden: boolean;
  /** Links to the daily when I haven't played. Off when the board already does. */
  offerDaily: boolean;
  /** Given when my row is on another page. */
  onJump?: () => void;
}) {
  const { rank, score, players } = place;
  return (
    <div
      role="group"
      aria-label="Your place"
      className="border-primary bg-surface rounded-card flex min-h-14 flex-col justify-center border px-4 py-2 text-sm"
    >
      {rank === null || score === null ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <p>{NOT_PLAYED[board]}</p>
          {offerDaily ? (
            <Link href="/daily" className={LINK}>
              Play the daily
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3">
          <p>
            <span className="text-muted block text-xs">Your place</span>
            <span className="font-mono font-medium">#{formatNumber(rank)}</span>
            {/* I'm not one of the players counted while I'm hidden. */}
            {hidden ? null : (
              <span className="text-muted font-mono"> of {formatNumber(players)}</span>
            )}
          </p>
          {onJump ? (
            <Button variant="ghost" className="px-2 text-sm underline" onClick={onJump}>
              Go to my page
            </Button>
          ) : null}
          <p className="ml-auto text-right">
            <span className="text-muted block text-xs">Score</span>
            <span className="font-mono font-medium">{formatNumber(score)}</span>
          </p>
        </div>
      )}
      {hidden ? (
        <div className="border-border mt-2 flex items-center justify-between gap-3 border-t pt-1 text-xs">
          <p>You’re hidden from this board. Only you can see your rank.</p>
          <Link href="/settings" className={cn(LINK, 'shrink-0')}>
            Settings
          </Link>
        </div>
      ) : null}
    </div>
  );
}
