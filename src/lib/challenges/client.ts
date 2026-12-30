/** The browser's half of friend challenges. */

import { isModeId, type ModeId } from '../modes/types';
import type { FixedSet } from '../ranked/fixedSet';
import type { AttemptAnswer } from '../ranked/score';
import { getSupabaseBrowserClient, type SupabaseBrowserClient } from '../supabase/client';

export interface Challenge {
  id: string;
  mode: ModeId;
  level: number;
  questionCount: number;
  /** `null` for a signed-out visitor, and once nobody can play any more. */
  seed: string | null;
  creatorUsername: string;
  /** `null` only for the creator, before they have played. */
  creatorScore: number | null;
  expiresAt: string;
  expired: boolean;
  isCreator: boolean;
  /** The caller's attempt is on the server. */
  played: boolean;
}

export type ChallengeState = 'your-turn' | 'waiting' | 'finished';

export interface ChallengeListItem {
  id: string;
  mode: ModeId;
  level: number;
  state: ChallengeState;
  isCreator: boolean;
  expiresAt: string;
  myScore: number | null;
  opponentUsername: string | null;
  opponentScore: number | null;
  /** How many people have played one of mine. Always 1 for somebody else's. */
  opponents: number;
}

export interface ChallengeScore {
  username: string;
  score: number;
  /** 0-1. */
  accuracy: number;
  medianMs: number;
  isMe: boolean;
  isCreator: boolean;
}

function client(): SupabaseBrowserClient {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) throw new Error('Accounts are not configured');
  return supabase;
}

/** `null` when there is no such challenge, or none this person may see. */
export async function fetchChallenge(id: string): Promise<Challenge | null> {
  const { data, error } = await client().rpc('challenge_by_id', { challenge: id });
  // 22P02: the id in the link isn't one.
  if (error?.code === '22P02') return null;
  if (error) throw new Error(error.message);
  const row = data?.[0];
  if (!row || !isModeId(row.mode)) return null;
  return {
    id: row.id,
    mode: row.mode,
    level: row.level,
    questionCount: row.question_count,
    seed: row.seed,
    creatorUsername: row.creator_username,
    creatorScore: row.creator_score,
    expiresAt: row.expires_at,
    expired: row.expired,
    isCreator: row.is_creator,
    played: row.played,
  };
}

/** The questions a challenge comes to, or `null` without a seed. */
export function challengeSet(challenge: Challenge): FixedSet | null {
  const { mode, level, seed, questionCount } = challenge;
  return seed === null ? null : { mode, level, seed, questionCount };
}

/** Puts an opened link into "Your turn". Never worth an error on screen. */
export async function rememberChallenge(id: string): Promise<void> {
  await client().rpc('open_challenge', { challenge: id });
}

/** Everyone the caller may see, most recent first. Empty until the caller has played. */
export async function fetchChallengeScores(id: string): Promise<ChallengeScore[]> {
  const { data, error } = await client().rpc('challenge_scores', { challenge: id });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    username: row.username,
    score: row.score,
    accuracy: Number(row.accuracy),
    medianMs: row.median_ms,
    isMe: row.is_me,
    isCreator: row.is_creator,
  }));
}

function isState(value: string): value is ChallengeState {
  return value === 'your-turn' || value === 'waiting' || value === 'finished';
}

/** Newest first. */
export async function fetchMyChallenges(): Promise<ChallengeListItem[]> {
  const { data, error } = await client().rpc('my_challenges');
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((row) =>
    isModeId(row.mode) && isState(row.state)
      ? [
          {
            id: row.id,
            mode: row.mode,
            level: row.level,
            state: row.state,
            isCreator: row.is_creator,
            expiresAt: row.expires_at,
            myScore: row.my_score,
            opponentUsername: row.opponent_username,
            opponentScore: row.opponent_score,
            opponents: row.opponents,
          },
        ]
      : [],
  );
}

export type InviteOutcome = 'sent' | 'already-played' | 'not-friends' | 'not-found';

export async function inviteToChallenge(id: string, friend: string): Promise<InviteOutcome> {
  const { data, error } = await client().rpc('invite_to_challenge', { challenge: id, friend });
  if (error) throw new Error(error.message);
  return data as InviteOutcome;
}

/** Why the server said no. `failed` is the network or the server, and worth another try. */
export type ChallengeRefusal =
  | 'signed-out'
  | 'no-username'
  | 'unavailable'
  | 'not-friends'
  | 'not-found'
  | 'duplicate'
  | 'expired'
  | 'limit'
  | 'invalid'
  | 'failed';

const REFUSALS: readonly string[] = [
  'signed-out',
  'no-username',
  'unavailable',
  'not-friends',
  'not-found',
  'duplicate',
  'expired',
  'limit',
  'invalid',
];

async function post(
  url: string,
  body: unknown,
): Promise<{ ok: true; body: unknown } | { ok: false; reason: ChallengeRefusal }> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const answer: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, body: answer };
    const code =
      typeof answer === 'object' && answer !== null && 'code' in answer ? answer.code : null;
    // A 5xx also says "unavailable", meaning something else.
    const known = response.status < 500 && typeof code === 'string' && REFUSALS.includes(code);
    return { ok: false, reason: known ? (code as ChallengeRefusal) : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Makes a new challenge with a fresh seed. `opponent` sends it to them once it's played. */
export async function createChallenge(input: {
  mode: ModeId;
  level: number;
  opponent?: string;
}): Promise<{ ok: true; id: string } | { ok: false; reason: ChallengeRefusal }> {
  const result = await post('/api/challenges', input);
  if (!result.ok) return result;
  const body = result.body;
  return typeof body === 'object' && body !== null && 'id' in body && typeof body.id === 'string'
    ? { ok: true, id: body.id }
    : { ok: false, reason: 'failed' };
}

export async function submitChallenge(
  id: string,
  answers: readonly AttemptAnswer[],
): Promise<{ ok: true } | { ok: false; reason: ChallengeRefusal }> {
  const result = await post(`/api/challenges/${id}/submit`, { answers });
  return result.ok ? { ok: true } : result;
}

export function challengeUrl(id: string): string {
  return `${window.location.origin}/challenge/${id}`;
}

/** `6d 4h`, `4h 10m`, `12m`: the two largest units, rounded up to a minute. */
export function formatTimeLeft(expiresAt: string, now: Date): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(expiresAt) - now.getTime()) / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  return hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
