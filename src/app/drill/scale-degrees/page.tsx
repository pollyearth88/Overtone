import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { ScaleDegreeDrill } from '@/components/drill/ScaleDegreeDrill';
import { FocusLayer } from '@/components/FocusLayer';
import { modeFeature } from '@/lib/entitlements';
import { parseLevel } from '@/lib/modes/scaleDegrees';

export const metadata: Metadata = {
  title: 'Scale degrees — Overtone',
};

interface PageProps {
  searchParams: Promise<{ level?: string; kind?: string }>;
}

export default async function ScaleDegreeDrillPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const level = parseLevel(params.level);
  const kind = params.kind === 'test' ? 'test' : 'practice';

  return (
    <FocusLayer>
      {/*
        Two gates, because they are two things that could be priced
        differently: the mode itself, and level tests as a feature. Both are
        `free` in v1 — see lib/entitlements.
      */}
      <FeatureGate feature={modeFeature('scaleDegrees')}>
        <FeatureGate feature={kind === 'test' ? 'levelTest' : modeFeature('scaleDegrees')}>
          <ScaleDegreeDrill level={level} kind={kind} />
        </FeatureGate>
      </FeatureGate>
    </FocusLayer>
  );
}
