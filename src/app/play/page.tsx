import type { Metadata } from 'next';

import { DailyChallengeCard } from '@/components/home/DailyChallengeCard';
import { ChallengesSection } from '@/components/social/ChallengesSection';
import { FriendsSection } from '@/components/social/FriendsSection';
import { LeaderboardSection } from '@/components/social/LeaderboardSection';
import { SocialGate } from '@/components/social/SocialGate';

export const metadata: Metadata = {
  title: 'Play — Overtone',
  description: 'The daily challenge, friend challenges and leaderboards.',
};

export default function PlayPage() {
  return (
    <main
      id="main"
      data-wide
      className="flex flex-col gap-7 pt-2 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10"
    >
      <h1 className="text-2xl font-semibold tracking-tight lg:col-span-2">Play</h1>
      <DailyChallengeCard />
      <SocialGate
        next="/play"
        why="Sign in to challenge friends and see where you rank. It’s free, and other players only ever see your username."
      >
        <ChallengesSection />
        <FriendsSection />
        {/* Beside everything else on a desktop, last on a phone. */}
        <div className="lg:col-start-2 lg:row-span-3 lg:row-start-2">
          <LeaderboardSection />
        </div>
      </SocialGate>
    </main>
  );
}
