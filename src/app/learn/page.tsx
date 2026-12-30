import { Suspense } from 'react';
import type { Metadata } from 'next';

import { SkillLadders } from '@/components/learn/SkillLadders';

export const metadata: Metadata = {
  title: 'Learn — Overtone',
  description: 'Five ear-training skills, each with levels from first steps to advanced.',
};

export default function LearnPage() {
  return (
    <main id="main" data-wide className="pt-2">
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
