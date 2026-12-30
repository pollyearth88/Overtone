import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from 'next/link';

import { LeaderboardFull } from '@/components/social/LeaderboardFull';
import { ChevronRightIcon } from '@/components/ui/icons';

export const metadata: Metadata = {
  title: 'Leaderboards — Overtone',
  description: 'Daily challenge scores for today, this week and all time.',
};

export default function LeaderboardPage() {
  return (
    <main id="main" className="flex flex-col gap-3">
      <div>
        <Link
          href="/play"
          className="text-muted hover:text-text -ml-1 inline-flex min-h-11 items-center gap-1 pr-2 text-sm"
        >
          <ChevronRightIcon className="size-4 rotate-180" />
          Play
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Leaderboards</h1>
      </div>
      <Suspense>
        <LeaderboardFull />
      </Suspense>
    </main>
  );
}
