import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { FriendChallenge } from '@/components/challenge/FriendChallenge';
import { FocusLayer } from '@/components/FocusLayer';

export const metadata: Metadata = {
  title: 'Can you beat this score? — Overtone',
  description:
    'Someone sent you an ear-training challenge. Ten questions, one attempt, same set for both of you.',
  // A link for whoever it was sent to.
  robots: { index: false },
};

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <FocusLayer>
      <FeatureGate feature="challenges">
        {/* Keyed, so a rematch starts from nothing. */}
        <FriendChallenge key={id} id={id} />
      </FeatureGate>
    </FocusLayer>
  );
}
