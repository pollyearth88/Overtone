/**
 * Friends, blocks, reports and leaderboards, from the browser. People are
 * usernames here and nowhere is there an id: the functions behind these never
 * return one.
 */

import { getSupabaseBrowserClient, type SupabaseBrowserClient } from '../supabase/client';

function client(): SupabaseBrowserClient {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Accounts are not configured');
  return supabase;
}

/** Unwraps a function's answer. A refusal the screen has words for isn't an error. */
function answer<T>({ data, error }: { data: T | null; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data as T;
}

// --- friends ---------------------------------------------------------------

export interface Friends {
  friends: string[];
  /** Asked me, waiting for my answer. */
  incoming: string[];
  /** Asked by me. */
  outgoing: string[];
  /** Blocked by me. */
  blocked: string[];
}

export async function fetchFriends(): Promise<Friends> {
  const rows = answer(await client().rpc('list_friends'));
  const named = (status: string) =>
    rows.filter((row) => row.status === status).map((row) => row.username);
  return {
    friends: named('friends'),
    incoming: named('incoming'),
    outgoing: named('outgoing'),
    blocked: named('blocked'),
  };
}

export type FriendRequestOutcome =
  | 'sent'
  /** They had already asked me, so we're friends now. */
  | 'accepted'
  | 'already-sent'
  | 'already-friends'
  | 'not-found'
  | 'self'
  /** One of us has blocked the other. */
  | 'unavailable'
  | 'limit';

/** What each outcome says on screen. */
export function friendRequestMessage(outcome: FriendRequestOutcome, username: string): string {
  switch (outcome) {
    case 'sent':
      return `Request sent to @${username}.`;
    case 'accepted':
      return `You and @${username} are friends now.`;
    case 'already-sent':
      return `You’ve already asked @${username}. They haven’t answered yet.`;
    case 'already-friends':
      return `You and @${username} are already friends.`;
    case 'not-found':
      return `There’s nobody called @${username}. Check the spelling.`;
    case 'self':
      return 'That’s you.';
    case 'unavailable':
      return `You can’t send @${username} a request.`;
    case 'limit':
      return 'That’s 20 requests today, which is the limit. Try again tomorrow.';
  }
}

export async function sendFriendRequest(username: string): Promise<FriendRequestOutcome> {
  return answer(
    await client().rpc('send_friend_request', { target: username }),
  ) as FriendRequestOutcome;
}

/** False when the request is no longer there: they took it back. */
export async function respondToRequest(username: string, accept: boolean): Promise<boolean> {
  return answer(await client().rpc('respond_to_friend_request', { requester: username, accept }));
}

/** Ends a friendship, or takes back a request. */
export async function removeFriend(username: string): Promise<void> {
  answer(await client().rpc('remove_friend', { friend: username }));
}

export async function blockUser(username: string): Promise<void> {
  answer(await client().rpc('block_user', { target: username }));
}

export async function unblockUser(username: string): Promise<void> {
  answer(await client().rpc('unblock_user', { target: username }));
}

// --- reports and privacy ---------------------------------------------------

export const REPORT_REASONS = [
  { id: 'username', label: 'Offensive username' },
  { id: 'cheating', label: 'Cheating' },
  { id: 'harassment', label: 'Harassment' },
  { id: 'other', label: 'Something else' },
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number]['id'];

export async function reportUser(
  username: string,
  reason: ReportReason,
): Promise<'reported' | 'not-found' | 'limit'> {
  return answer(await client().rpc('report_user', { target: username, reason })) as
    'reported' | 'not-found' | 'limit';
}

/** Off the Everyone boards. Friends still see you on theirs. */
export async function setHiddenFromLeaderboards(userId: string, hidden: boolean): Promise<void> {
  const { error } = await client()
    .from('profiles')
    .update({ hide_from_leaderboards: hidden })
    .eq('id', userId);
  if (error) throw new Error(error.message);
}

// --- leaderboards ----------------------------------------------------------

export const BOARDS = ['today', 'week', 'all'] as const;
export type Board = (typeof BOARDS)[number];

/** Fixed by the database function. */
export const PAGE_SIZE = 50;

export interface LeaderboardRow {
  username: string;
  score: number;
  /** Ties share one. */
  rank: number;
  isMe: boolean;
}

export interface MyPlace {
  /** Both `null` when I haven't posted a score in this period. */
  score: number | null;
  rank: number | null;
  /** Everyone on the board. */
  players: number;
}

export async function fetchLeaderboard(
  board: Board,
  friendsOnly: boolean,
  page: number,
): Promise<LeaderboardRow[]> {
  const rows = answer(
    await client().rpc('leaderboard', { board, friends_only: friendsOnly, page }),
  );
  return rows.map((row) => ({
    username: row.username,
    score: Number(row.score),
    rank: Number(row.rank),
    isMe: row.is_me,
  }));
}

export async function fetchMyPlace(board: Board, friendsOnly: boolean): Promise<MyPlace> {
  const row = answer(await client().rpc('leaderboard_me', { board, friends_only: friendsOnly }))[0];
  return {
    score: row?.score == null ? null : Number(row.score),
    rank: row?.rank == null ? null : Number(row.rank),
    players: Number(row?.players ?? 0),
  };
}
