import { Suspense } from 'react';
import type { Metadata } from 'next';

import { SkillLadders } from '@/components/learn/SkillLadders';

export const metadata: Metadata = { title: 'Learn — Overtone' };

export default function LearnPage() {
  return (
    <main id="main" className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Learn</h1>
      <p className="text-muted mt-1 text-sm">
        Every skill and its level ladder — locked, unlocked and mastered.
      </p>
      <Suspense>
        <SkillLadders />
      </Suspense>
    </main>
  );
}
