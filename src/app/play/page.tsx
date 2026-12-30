import { DailyChallengeCard } from '@/components/home/DailyChallengeCard';

export default function PlayPage() {
  return (
    <main id="main" className="flex flex-col gap-5 pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Play</h1>
      <DailyChallengeCard />
      <p className="text-muted text-sm">Friend challenges and leaderboards arrive with Phase 7.</p>
    </main>
  );
}
