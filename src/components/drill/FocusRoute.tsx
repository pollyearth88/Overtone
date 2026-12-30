'use client';

import { useSearchParams } from 'next/navigation';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { FocusPractice, NothingToPractise } from './FocusPractice';
import { modeFeature } from '@/lib/entitlements';
import { parseFocusItems } from '@/lib/modes/focus';
import { modeBySlug } from '@/lib/modes/registry';

/** Reads the mode and items from the URL. See `focusHref` for what writes them. */
export function FocusRoute() {
  const query = useSearchParams();
  const mode = modeBySlug(query.get('mode') ?? '');
  if (!mode) return <NothingToPractise />;

  return (
    <FeatureGate feature={modeFeature(mode.id)}>
      <FocusPractice
        mode={mode.id}
        items={parseFocusItems(mode, query.get('items') ?? undefined).join(',')}
      />
    </FeatureGate>
  );
}
