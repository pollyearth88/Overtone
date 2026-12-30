import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { FocusPractice } from '@/components/drill/FocusPractice';
import { FocusLayer } from '@/components/FocusLayer';
import { modeFeature } from '@/lib/entitlements';
import { parseFocusItems } from '@/lib/modes/focus';
import { modeBySlug } from '@/lib/modes/registry';

export const metadata: Metadata = { title: 'Practice these — Overtone' };

interface PageProps {
  searchParams: Promise<{ mode?: string; items?: string }>;
}

/** A static segment, so it wins over `/drill/[mode]`. */
export default async function FocusPage({ searchParams }: PageProps) {
  const query = await searchParams;
  const mode = modeBySlug(query.mode ?? '');
  if (!mode) notFound();

  return (
    <FocusLayer>
      <FeatureGate feature={modeFeature(mode.id)}>
        <FocusPractice mode={mode.id} items={parseFocusItems(mode, query.items).join(',')} />
      </FeatureGate>
    </FocusLayer>
  );
}
