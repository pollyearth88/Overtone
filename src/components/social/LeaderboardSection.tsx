'use client';

import { useId, useState } from 'react';
import Link from 'next/link';

import { LeaderboardView } from '@/components/social/LeaderboardView';
import { ChevronRightIcon } from '@/components/ui/icons';
import { boardHref, type BoardChoice } from '@/lib/social/leaderboard';

/** The Play tab's leaderboards: the top five and my place. */
export function LeaderboardSection() {
  const title = useId();
  const [choice, setChoice] = useState<BoardChoice>({ board: 'today', filter: 'everyone' });
  const query = { ...choice, page: 1 };

  return (
    <section aria-labelledby={title} className="flex flex-col gap-3">
      <h2 id={title} className="text-base font-semibold">
        Leaderboards
      </h2>
      <LeaderboardView compact query={query} onChoose={setChoice} />
      <Link
        href={boardHref(query)}
        className="text-primary rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center gap-1 text-sm font-medium"
      >
        See the full board
        <ChevronRightIcon className="size-4" />
      </Link>
    </section>
  );
}
