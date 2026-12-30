import type { Metadata } from 'next';

import { FocusLayer } from '@/components/FocusLayer';
import { Welcome } from '@/components/onboarding/Welcome';

export const metadata: Metadata = { title: 'Welcome — Overtone' };

export default function WelcomePage() {
  return (
    <FocusLayer>
      <Welcome />
    </FocusLayer>
  );
}
