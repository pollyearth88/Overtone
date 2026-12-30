'use client';

import { useSearchParams } from 'next/navigation';

import { LeaderboardView } from '@/components/social/LeaderboardView';
import { SocialGate } from '@/components/social/SocialGate';
import { boardHref, parseBoardQuery } from '@/lib/social/leaderboard';

/** The whole board. What's showing lives in the address, so it survives a reload or a share. */
export function LeaderboardFull() {
  const query = parseBoardQuery(useSearchParams());

  return (
    <SocialGate next={boardHref(query)} why="Sign in to see the leaderboards and where you rank.">
      <LeaderboardView
        query={query}
        // Replaced, not pushed: Back should leave the board, not undo each choice.
        onChoose={(choice) =>
          window.history.replaceState(null, '', boardHref({ ...choice, page: 1 }))
        }
        onPage={(page) => window.history.pushState(null, '', boardHref({ ...query, page }))}
      />
    </SocialGate>
  );
}
