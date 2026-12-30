'use client';

import { useSearchParams } from 'next/navigation';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { Drill } from './Drill';
import { DrillSkeleton } from './DrillSkeleton';
import { modeFeature } from '@/lib/entitlements';
import { getMode, parseModeLevel } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';

/** Reads the level and kind from the URL and starts the drill. */
export function DrillRoute({ mode }: { mode: ModeId }) {
  const query = useSearchParams();
  const level = parseModeLevel(getMode(mode), query.get('level') ?? undefined);
  const kind = query.get('kind') === 'test' ? 'test' : 'practice';

  // Two gates, because they are two things that could be priced differently: the
  // mode itself, and level tests as a feature. Both are `free` in v1.
  return (
    <FeatureGate
      feature={modeFeature(mode)}
      loading={<DrillSkeleton prompt={getMode(mode).prompt} />}
    >
      <FeatureGate feature={kind === 'test' ? 'levelTest' : modeFeature(mode)}>
        <Drill mode={mode} level={level} kind={kind} />
      </FeatureGate>
    </FeatureGate>
  );
}
