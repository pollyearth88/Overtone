/**
 * Placeholder data for the Home screen. The ONLY mock source in the app.
 *
 * Skills, the streak and the daily challenge are real. The friend challenge is
 * all that's left, and Phase 7 replaces it.
 */

export interface FriendChallengeSummary {
  friendName: string;
  /** Initials for the avatar placeholder. */
  friendInitials: string;
  modeName: string;
  /** The score to beat. */
  scoreToBeat: number;
}

export const mockFriendChallenge: FriendChallengeSummary = {
  friendName: 'Dana',
  friendInitials: 'DR',
  modeName: 'Intervals',
  scoreToBeat: 840,
};
