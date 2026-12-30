import type { Metadata } from 'next';

import { FocusLayer } from '@/components/FocusLayer';
import { Welcome } from '@/components/onboarding/Welcome';

export const metadata: Metadata = {
  title: 'Welcome — Overtone',
  description: 'What Overtone trains, and where to start.',
};

export default function WelcomePage() {
  return (
    <FocusLayer>
      <Welcome />
    </FocusLayer>
  );
}
