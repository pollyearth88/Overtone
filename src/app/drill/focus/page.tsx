import { Suspense } from 'react';
import type { Metadata } from 'next';

import { FocusRoute } from '@/components/drill/FocusRoute';
import { FocusLayer } from '@/components/FocusLayer';

export const metadata: Metadata = { title: 'Practice these — Overtone' };

/** A static segment, so it wins over `/drill/[mode]`. */
export default function FocusPage() {
  return (
    <FocusLayer>
      <Suspense>
        <FocusRoute />
      </Suspense>
    </FocusLayer>
  );
}
