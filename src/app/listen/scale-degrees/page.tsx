import { Suspense } from 'react';
import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { ListenRoute } from '@/components/drill/ListenRoute';

export const metadata: Metadata = {
  title: 'Listen — Overtone',
};

export default function ListenPage() {
  return (
    <FeatureGate feature="listen">
      <Suspense>
        <ListenRoute />
      </Suspense>
    </FeatureGate>
  );
}
