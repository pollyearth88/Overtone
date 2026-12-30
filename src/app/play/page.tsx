import type { Metadata } from 'next';

import { DailyChallengeCard } from '@/components/home/DailyChallengeCard';
import { ChallengesSection } from '@/components/social/ChallengesSection';
import { FriendsSection } from '@/components/social/FriendsSection';
import { LeaderboardSection } from '@/components/social/LeaderboardSection';
import { SocialGate } from '@/components/social/SocialGate';

export const metadata: Metadata = { title: 'Play — Overtone' };

export default function PlayPage() {
  return (
    <main id="main" className="flex flex-col gap-7 pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Play</h1>
      <DailyChallengeCard />
      <SocialGate
        next="/play"
        why="Sign in to challenge friends and see where you rank. It’s free, and other players only ever see your username."
      >
        <ChallengesSection />
        <FriendsSection />
        <LeaderboardSection />
      </SocialGate>
    </main>
  );
}
