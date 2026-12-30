import { Suspense } from 'react';
import type { Metadata } from 'next';

import { StatsScreen } from '@/components/stats/StatsScreen';
import { StatsLoading } from '@/components/stats/StatsLoading';

export const metadata: Metadata = { title: 'Stats — Overtone' };

export default function StatsPage() {
  return (
    <main id="main" className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Stats</h1>
      <p className="text-muted mt-1 mb-4 text-sm">How your ear is coming along.</p>
      <Suspense fallback={<StatsLoading />}>
        <StatsScreen />
      </Suspense>
    </main>
  );
}
