'use client';

import { PlayerMenu } from '@/components/social/PlayerMenu';
import { Chip } from '@/components/ui/Chip';
import { cn } from '@/lib/cn';
import type { LeaderboardRow } from '@/lib/social/client';
import { formatNumber } from '@/lib/social/leaderboard';

export function LeaderboardTable({
  caption,
  rows,
  isFriend,
  onPlayerChange,
}: {
  caption: string;
  rows: readonly LeaderboardRow[];
  isFriend: (username: string) => boolean;
  onPlayerChange: () => void;
}) {
  return (
    <div className="rounded-card border-border bg-surface overflow-hidden border">
      {/* The scroll margin keeps a focused name clear of the pinned place and tab bar. */}
      <table className="relative w-full table-fixed text-sm [&_button]:scroll-mb-44">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="text-muted h-9 text-xs">
            <th scope="col" className="w-16 pl-4 text-left font-normal">
              Rank
            </th>
            <th scope="col" className="text-left font-normal">
              Player
            </th>
            <th scope="col" className="w-24 pr-4 text-right font-normal">
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.username}
              className={cn('border-border h-11 border-t', row.isMe && 'bg-primary/10')}
            >
              <td className="pl-4 font-mono">{formatNumber(row.rank)}</td>
              <td>
                {row.isMe ? (
                  <span className="flex min-w-0 items-center gap-2 pr-1">
                    <span className="truncate font-mono font-medium">@{row.username}</span>{' '}
                    <Chip className="bg-primary text-primary-fg shrink-0">You</Chip>
                  </span>
                ) : (
                  // Flex, so a long name is cut short rather than widening the cell.
                  <span className="flex min-w-0 pr-1">
                    <PlayerMenu
                      username={row.username}
                      isFriend={isFriend(row.username)}
                      onChange={onPlayerChange}
                    />
                  </span>
                )}
              </td>
              <td className={cn('pr-4 text-right font-mono', row.isMe && 'font-medium')}>
                {formatNumber(row.score)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Holds the table's place while it loads. Same row heights. */
export function LeaderboardSkeleton({ rows }: { rows: number }) {
  return (
    <div
      aria-hidden="true"
      data-testid="leaderboard-loading"
      className="rounded-card border-border bg-surface animate-pulse overflow-hidden border motion-reduce:animate-none"
    >
      <div className="h-9" />
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="border-border flex h-[45px] items-center gap-8 border-t px-4 [&>span]:h-3 [&>span]:rounded-full"
        >
          <span className="bg-track w-5" />
          <span className="bg-track w-32" />
          <span className="bg-track ml-auto w-12" />
        </div>
      ))}
    </div>
  );
}
