/**
 * Placeholder data for the Home screen.
 *
 * This is the ONLY mock source in the app. The skills list used to live here
 * too; since Phase 5 every skill reads real progress (`lib/modes/skillView`).
 * What is left — the streak, daily challenge and friend challenge — is
 * replaced in Phases 6 and 7. Keep the shapes stable so swapping the source
 * does not touch the components.
 */

export interface DailyChallengeSummary {
  /** Which mode today's shared set draws from. */
  modeName: string;
  questionCount: number;
  /** Time until the UTC reset, pre-formatted for Phase 1. */
  resetsIn: string;
  completed: boolean;
}

export interface StreakSummary {
  current: number;
  best: number;
  freezesLeft: number;
}

export interface FriendChallengeSummary {
  friendName: string;
  /** Initials for the avatar placeholder. */
  friendInitials: string;
  modeName: string;
  /** The score to beat. */
  scoreToBeat: number;
}

export interface HomeData {
  displayName: string;
  initials: string;
  streak: StreakSummary;
  daily: DailyChallengeSummary;
  friendChallenge: FriendChallengeSummary;
}

export const mockHome: HomeData = {
  displayName: 'Micah',
  initials: 'MJ',
  streak: {
    current: 12,
    best: 21,
    freezesLeft: 1,
  },
  daily: {
    modeName: 'Scale degrees',
    questionCount: 10,
    resetsIn: '7h 24m',
    completed: false,
  },
  friendChallenge: {
    friendName: 'Dana',
    friendInitials: 'DR',
    modeName: 'Intervals',
    scoreToBeat: 840,
  },
};

/** Time-of-day greeting. Pure so it can be tested without mocking the clock. */
export function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}
