import type { Metadata } from 'next';

import { PracticeOptions } from '@/components/learn/PracticeOptions';

export const metadata: Metadata = {
  title: 'Practice — Overtone',
  description: 'Five-minute ear-training sessions, and a mixed review of whatever is due.',
};

export default function PracticePage() {
  return (
    <main id="main" data-wide className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Practice</h1>
      <p className="text-muted mt-1 text-sm">
        A 20-question session, about five minutes, in any mode.
      </p>

      <div className="mt-5">
        <PracticeOptions />
      </div>
    </main>
  );
}
