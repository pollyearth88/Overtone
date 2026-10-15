import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { ListenMode } from '@/components/drill/ListenMode';
import { parseLevel } from '@/lib/modes/scaleDegrees';

export const metadata: Metadata = {
  title: 'Listen — Overtone',
};

interface PageProps {
  searchParams: Promise<{ level?: string }>;
}

export default async function ListenPage({ searchParams }: PageProps) {
  const params = await searchParams;

  return (
    <FeatureGate feature="listen">
      <ListenMode level={parseLevel(params.level)} />
    </FeatureGate>
  );
}
