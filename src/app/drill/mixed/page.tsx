import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { MixedReview } from '@/components/drill/MixedReview';
import { FocusLayer } from '@/components/FocusLayer';

export const metadata: Metadata = {
  title: 'Mixed review — Overtone',
  description: 'One session across every skill you’ve started, hardest items first.',
};

/** A static segment, so it wins over `/drill/[mode]`. */
export default function MixedReviewPage() {
  return (
    <FocusLayer>
      <FeatureGate feature="mixedReview">
        <MixedReview />
      </FeatureGate>
    </FocusLayer>
  );
}
