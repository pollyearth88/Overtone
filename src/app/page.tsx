import { AppHeader } from '@/components/home/AppHeader';
import { DailyChallengeCard } from '@/components/home/DailyChallengeCard';
import { FriendChallengeRow } from '@/components/home/FriendChallengeRow';
import { Greeting } from '@/components/home/Greeting';
import { SkillList } from '@/components/home/SkillList';
import { OnboardingGate } from '@/components/onboarding/OnboardingGate';
import { ReminderOffer } from '@/components/reminders/ReminderOffer';

// Everything personal here loads on the client: progress can live in
// IndexedDB, and the greeting and streak follow the device's own time zone.
export default function HomePage() {
  return (
    <>
      <OnboardingGate />
      <AppHeader />

      <main
        id="main"
        data-wide
        className="mt-6 grid gap-6 lg:-mt-8 lg:grid-cols-2 lg:items-start lg:gap-x-10"
      >
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <Greeting />
          <DailyChallengeCard />
          <ReminderOffer />
        </div>
        <SkillList />
        <FriendChallengeRow />
      </main>
    </>
  );
}
