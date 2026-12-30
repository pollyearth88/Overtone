import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { Daily } from '@/components/daily/Daily';
import { FocusLayer } from '@/components/FocusLayer';

export const metadata: Metadata = {
  title: 'Daily challenge — Overtone',
  description: 'Ten ear-training questions a day, the same ones for everyone. One attempt.',
};

export default function DailyPage() {
  return (
    <FocusLayer>
      <FeatureGate feature="dailyChallenge">
        <Daily />
      </FeatureGate>
    </FocusLayer>
  );
}
