import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { ChordFlashcards } from '@/components/flashcards/ChordFlashcards';

export const metadata: Metadata = {
  title: 'Chord Flashcards — Overtone',
};

/**
 * A tab, not a `FocusLayer` drill: there is no fixed-length session to
 * abandon, so the tab bar stays reachable.
 */
export default function ChordFlashcardsPage() {
  return (
    <FeatureGate feature="chord-flashcards">
      <ChordFlashcards />
    </FeatureGate>
  );
}
