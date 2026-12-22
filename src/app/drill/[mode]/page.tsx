import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { Drill } from '@/components/drill/Drill';
import { FocusLayer } from '@/components/FocusLayer';
import { modeFeature } from '@/lib/entitlements';
import { modeBySlug, parseModeLevel } from '@/lib/modes/registry';

interface PageProps {
  params: Promise<{ mode: string }>;
  searchParams: Promise<{ level?: string; kind?: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const mode = modeBySlug((await params).mode);
  return { title: `${mode?.name ?? 'Drill'} — Overtone` };
}

/** `/drill/scale-degrees`, `/drill/intervals`, … — one route for every mode. */
export default async function DrillPage({ params, searchParams }: PageProps) {
  const mode = modeBySlug((await params).mode);
  if (!mode) notFound();

  const query = await searchParams;
  const level = parseModeLevel(mode, query.level);
  const kind = query.kind === 'test' ? 'test' : 'practice';

  return (
    <FocusLayer>
      {/*
        Two gates, because they are two things that could be priced
        differently: the mode itself, and level tests as a feature. Both are
        `free` in v1 — see lib/entitlements.
      */}
      <FeatureGate feature={modeFeature(mode.id)}>
        <FeatureGate feature={kind === 'test' ? 'levelTest' : modeFeature(mode.id)}>
          <Drill mode={mode.id} level={level} kind={kind} />
        </FeatureGate>
      </FeatureGate>
    </FocusLayer>
  );
}
