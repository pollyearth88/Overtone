import type { Metadata } from 'next';

import { SoundLab } from '@/components/dev/SoundLab';

/**
 * A bench for auditioning the sound engine. `.dev.tsx` pages only exist in
 * `next dev` (see next.config.ts). To hear it on a phone, run `pnpm dev` and open
 * the computer's network address on the same wifi.
 */
export const metadata: Metadata = {
  title: 'Sound lab — Overtone',
  robots: { index: false, follow: false },
};

export default function DevSoundPage() {
  return <SoundLab />;
}
