/**
 * The profile, as the app sees it.
 *
 * A thin camelCase view of the `profiles` row. `settings` stays as raw JSON
 * here and is parsed by `lib/settings` — this module should not need to know
 * what a drill preference is, and the settings parser has to be forgiving
 * about the column's contents anyway.
 */

import { isPlan, type Plan } from '../entitlements';
import type { Database } from '../supabase/database.types';

export type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export interface Profile {
  id: string;
  /**
   * Null until the user picks one at /auth/username. The trigger that creates
   * the row cannot know what name they want, and deriving one from their email
   * would publish the local part of their address.
   */
  username: string | null;
  displayName: string | null;
  plan: Plan;
  hideFromLeaderboards: boolean;
  /** Raw `profiles.settings` jsonb. Parsed by `lib/settings`. */
  settings: unknown;
  createdAt: string;
}

export function toProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    // The column is an enum, so this can only fail if the enum gains a value
    // this build does not know about — in which case treating it as `free` is
    // the right way to be wrong.
    plan: typeof row.plan === 'string' && isPlan(row.plan) ? row.plan : 'free',
    hideFromLeaderboards: row.hide_from_leaderboards,
    settings: row.settings,
    createdAt: row.created_at,
  };
}

/** What the header and Settings show for someone. Never an email address. */
export function displayNameFor(profile: Profile | null, fallback = 'there'): string {
  return profile?.displayName?.trim() || profile?.username || fallback;
}

/** Initials for the avatar. */
export function initialsFor(profile: Profile | null): string {
  const name = profile?.displayName?.trim() || profile?.username;
  if (!name) return '··';

  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '··';

  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '');
  return (first + last).toUpperCase();
}

/** A username is 3-20 characters of lowercase letters, numbers and underscores. */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

/**
 * Client-side validation, mirroring the CHECK constraint and
 * `claim_username()`'s own check. The database is the authority — this exists
 * so the user gets told before a round trip, not instead of one.
 */
export function usernameProblem(candidate: string): string | null {
  const value = candidate.trim();

  if (value.length === 0) return 'Pick a username.';
  if (value.length < USERNAME_MIN) return `At least ${USERNAME_MIN} characters.`;
  if (value.length > USERNAME_MAX) return `At most ${USERNAME_MAX} characters.`;
  if (!USERNAME_PATTERN.test(value.toLowerCase())) {
    return 'Letters, numbers and underscores only.';
  }
  return null;
}

/** What gets sent to `claim_username`. The function lowercases too; this keeps the UI honest. */
export function normaliseUsername(candidate: string): string {
  return candidate.trim().toLowerCase();
}
