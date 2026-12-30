'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { LeaderboardMyPlace } from '@/components/social/LeaderboardMyPlace';
import { LeaderboardPickers } from '@/components/social/LeaderboardPickers';
import { LeaderboardSkeleton, LeaderboardTable } from '@/components/social/LeaderboardTable';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import type { Board } from '@/lib/social/client';
import {
  rangeLabel,
  type BoardChoice,
  type BoardFilter,
  type BoardQuery,
} from '@/lib/social/leaderboard';
import { useLeaderboard } from '@/lib/social/useLeaderboard';

const TOP = 5;

const PERIOD: Record<Board, string> = {
  today: ' today',
  week: ' this week',
  all: '',
};

const CAPTION: Record<Board, string> = {
  today: 'Today’s scores',
  week: 'This week’s scores',
  all: 'All-time scores',
};

const ACTION =
  'border-border rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center border px-4 text-[15px] font-medium';

/** The friends list sits just above the compact board, so there it's words, not a link. */
function AddFriend({ compact }: { compact: boolean }) {
  return compact ? null : (
    <Link href="/play#friends" className={ACTION}>
      Add a friend
    </Link>
  );
}

function EmptyBoard({
  board,
  filter,
  compact,
}: {
  board: Board;
  filter: BoardFilter;
  compact: boolean;
}) {
  const friends = filter === 'friends';
  return (
    <Card className="flex flex-col gap-3">
      <p className="text-sm">
        {friends
          ? `No scores from you or your friends${PERIOD[board]} yet.`
          : `No scores${PERIOD[board]} yet. Yours could be the first.`}
        {friends && compact ? ' You can add friends just above.' : null}
      </p>
      <Link href="/daily" className={ACTION}>
        Play the daily
      </Link>
      {friends ? <AddFriend compact={compact} /> : null}
    </Card>
  );
}

/**
 * A leaderboard with its pickers. Compact is the top five for the Play tab;
 * otherwise it's a page of fifty with my place pinned above the tab bar.
 */
export function LeaderboardView({
  query,
  onChoose,
  onPage,
  compact = false,
}: {
  query: BoardQuery;
  onChoose: (choice: BoardChoice) => void;
  onPage?: (page: BoardQuery['page']) => void;
  compact?: boolean;
}) {
  const { board, filter } = query;
  const { profile } = useAuth();
  const { state, refresh, retry } = useLeaderboard(query);
  const region = useRef<HTMLDivElement>(null);
  const stale = useRef(false);

  // Refreshing can remove a row, and the player menu with it, before its "done"
  // message has been read. So wait for the menu to close. `close` doesn't bubble.
  useEffect(() => {
    const node = region.current;
    const onClose = () => {
      if (!stale.current) return;
      stale.current = false;
      refresh();
    };
    node?.addEventListener('close', onClose, true);
    return () => node?.removeEventListener('close', onClose, true);
  }, [refresh]);

  const onPlayerChange = () => {
    if (region.current?.querySelector('dialog[open]')) stale.current = true;
    else refresh();
  };

  const goTo = (page: BoardQuery['page']) => {
    // The button pressed is about to go, so take focus and the view to the top.
    region.current?.scrollIntoView({ block: 'start' });
    region.current?.focus({ preventScroll: true });
    onPage?.(page);
  };

  const data = state.status === 'ready' ? state.data : null;
  const rows = compact ? (data?.rows.slice(0, TOP) ?? []) : (data?.rows ?? []);
  const showsMe = rows.some((row) => row.isMe);
  const hidden = filter === 'everyone' && profile?.hideFromLeaderboards === true;
  const alone = filter === 'friends' && data?.place.players === 1 && showsMe;
  const range = data && rows.length > 0 ? rangeLabel({ ...data, rows }) : '';

  return (
    <div className="flex flex-col gap-3">
      <LeaderboardPickers board={board} filter={filter} onChoose={onChoose} />
      <p className="text-muted text-xs">
        Only daily challenge scores count. A new day starts at midnight UTC, and a new week on
        Monday.
      </p>
      <p role="status" className="sr-only">
        {state.status === 'loading' ? 'Loading scores' : range ? `Showing ${range}` : ''}
      </p>

      <div
        ref={region}
        tabIndex={-1}
        role="group"
        aria-label="Scores"
        className="flex scroll-mt-4 flex-col gap-3 outline-none"
      >
        {state.status === 'loading' ? (
          <>
            <LeaderboardSkeleton rows={compact ? TOP : 10} />
            <div
              aria-hidden="true"
              className="border-border bg-surface rounded-card min-h-14 border"
            />
          </>
        ) : null}

        {state.status === 'error' ? (
          <Card className="flex flex-col gap-3">
            <p role="alert" className="text-sm">
              The scores didn’t load. Check your connection and try again.
            </p>
            <Button variant="outline" onClick={retry}>
              Try again
            </Button>
          </Card>
        ) : null}

        {data ? (
          <>
            {rows.length > 0 ? (
              <LeaderboardTable
                caption={`${CAPTION[board]}, ${filter}`}
                rows={rows}
                isFriend={(username) => filter === 'friends' || data.friends.has(username)}
                onPlayerChange={onPlayerChange}
              />
            ) : (
              <EmptyBoard board={board} filter={filter} compact={compact} />
            )}

            {alone ? (
              <Card className="flex flex-col gap-3">
                <p className="text-sm">
                  It’s just you here{PERIOD[board]} so far. Add
                  {compact ? ' friends just above' : ' friends'} to compare scores.
                </p>
                <AddFriend compact={compact} />
              </Card>
            ) : null}

            {!compact && data.pages > 1 ? (
              <nav
                aria-label="Leaderboard pages"
                className="grid grid-cols-[1fr_auto_1fr] items-center gap-2"
              >
                <Button
                  variant="outline"
                  className="justify-self-start px-3"
                  disabled={data.page <= 1}
                  onClick={() => goTo(data.page - 1)}
                >
                  Previous
                </Button>
                <span className="text-muted text-center font-mono text-xs">{range}</span>
                <Button
                  variant="outline"
                  className="justify-self-end px-3"
                  disabled={data.page >= data.pages}
                  onClick={() => goTo(data.page + 1)}
                >
                  Next
                </Button>
              </nav>
            ) : null}

            {compact && showsMe ? null : (
              <div
                className={
                  compact
                    ? undefined
                    : 'sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10'
                }
              >
                <LeaderboardMyPlace
                  board={board}
                  place={data.place}
                  hidden={hidden}
                  offerDaily={rows.length > 0}
                  onJump={
                    compact || showsMe || hidden || data.place.rank === null
                      ? undefined
                      : () => goTo('me')
                  }
                />
              </div>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
