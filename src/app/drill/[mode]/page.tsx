import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DrillSkeleton } from '@/components/drill/DrillSkeleton';
import { DrillRoute } from '@/components/drill/DrillRoute';
import { FocusLayer } from '@/components/FocusLayer';
import { availableModes, modeBySlug } from '@/lib/modes/registry';

interface PageProps {
  params: Promise<{ mode: string }>;
}

/** Every mode, built ahead of time. Anything else is a 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return availableModes().map(({ slug }) => ({ mode: slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const mode = modeBySlug((await params).mode);
  if (!mode) return {};
  return {
    title: `${mode.name} — Overtone`,
    description: `Practise ${mode.name.toLowerCase()} by ear, with real instruments and levels that grow with you.`,
  };
}

/**
 * `/drill/scale-degrees`, `/drill/intervals`, … — one route for every mode.
 *
 * `?level=` and `?kind=` are read in the browser. Read here, they'd be baked into
 * the page, and the copy saved for offline use would always open one level.
 */
export default async function DrillPage({ params }: PageProps) {
  const mode = modeBySlug((await params).mode);
  if (!mode) notFound();

  return (
    <FocusLayer>
      <Suspense fallback={<DrillSkeleton prompt={mode.prompt} />}>
        <DrillRoute mode={mode.id} />
      </Suspense>
    </FocusLayer>
  );
}
