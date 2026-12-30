import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { FocusLayer } from '@/components/FocusLayer';
import { Placement } from '@/components/placement/Placement';

export const metadata: Metadata = {
  title: 'Placement test — Overtone',
  description: 'Three minutes to find the right starting level for each skill.',
};

export default function PlacementPage() {
  return (
    <FocusLayer>
      <FeatureGate feature="placementTest">
        <Placement />
      </FeatureGate>
    </FocusLayer>
  );
}
