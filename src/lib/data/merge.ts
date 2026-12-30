/**
 * Merging a device's local progress into an account.
 *
 * > when they sign in, offer to merge local progress into their account
 * > (no data loss, no duplicates).
 *
 * Those two requirements pull in opposite directions, and how each is met is
 * the whole design here:
 *
 * **No duplicates** comes from ids. Every session and answer carries a uuid
 * minted when it happened, so the merge is an upsert keyed on that id and the
 * same record cannot land twice — not on a second merge, not on a merge racing
 * a sync.
 *
 * **No data loss** comes from merging rather than choosing. Sessions and
 * answers are a union. Skill progress and review state exist on both sides and
 * have to be combined, which `mergeSkillProgress` and `mergeItemStat` below do
 * — and they are pure functions precisely so the rules can be tested without a
 * database.
 *
 * ## Why the counters are the hard part
 *
 * `item_stats.seen` and `.correct` are running totals. Summing both sides
 * double-counts if any answer exists on both, and taking the larger throws
 * away the other device's practice. Neither is right.
 *
 * So the counters are advanced by exactly the answers this merge *actually
 * inserted*. `putAnswers` upserts with `ignoreDuplicates` and returns only the
 * newly-inserted rows, so grouping those by item gives the precise delta. Run
 * the merge a second time and it inserts nothing, the delta is zero, and the
 * counters do not move. That is what makes the whole operation idempotent, and
 * it is why the merge talks to `SupabaseStore` directly rather than through
 * `DataStore` — the plain interface cannot report what it inserted.
 */

import type { LocalStore } from './LocalStore';
import type { SupabaseStore } from './SupabaseStore';
import type { AnswerRecord, ItemStat, SessionRecord, SkillProgress } from './types';
import { RECORDED_MODE_IDS, type RecordedModeId } from '../modes/types';

// ---------------------------------------------------------------------------
// The pure rules
// ---------------------------------------------------------------------------

/**
 * Which of two progress records is further along.
 *
 * `level` first, then how much of that level is unlocked, then recency. Note
 * that `level` is the level being *practised* and can legitimately exceed
 * `highestUnlockedLevel` — the spec lets any level be opened at any time — so
 * this is "further along" in the sense of where the user currently is.
 */
function isAhead(a: SkillProgress, b: SkillProgress): boolean {
  if (a.level !== b.level) return a.level > b.level;
  if (a.unlockedChoices !== b.unlockedChoices) return a.unlockedChoices > b.unlockedChoices;
  return a.updatedAt >= b.updatedAt;
}

/**
 * Combine two records for the same mode.
 *
 * Earned things are unioned: `highestUnlockedLevel` takes the maximum and
 * `masteredLevels` the union, because passing a level test on either device
 * happened and must not be undone.
 *
 * The *current position* — `level` with its `unlockedChoices` and
 * `choicesUnlockedAt` — is taken as a set from whichever record is further
 * along, never field by field. Mixing them would invent a state the user was
 * never in: `unlockedChoices` is meaningful only relative to a particular
 * level, so "level 5 from here, four choices from there" could claim four
 * unlocked answers on a level whose starter set is seven.
 */
export function mergeSkillProgress(a: SkillProgress, b: SkillProgress): SkillProgress {
  const ahead = isAhead(a, b) ? a : b;

  const mastered = [...new Set([...a.masteredLevels, ...b.masteredLevels])].sort(
    (left, right) => left - right,
  );

  return {
    mode: ahead.mode,
    level: ahead.level,
    unlockedChoices: ahead.unlockedChoices,
    choicesUnlockedAt: ahead.choicesUnlockedAt,
    highestUnlockedLevel: Math.max(a.highestUnlockedLevel, b.highestUnlockedLevel),
    masteredLevels: mastered,
    updatedAt: a.updatedAt >= b.updatedAt ? a.updatedAt : b.updatedAt,
  };
}

/** How much a merge adds to one item's counters. */
export interface ItemDelta {
  seen: number;
  correct: number;
}

export const NO_DELTA: ItemDelta = { seen: 0, correct: 0 };

/**
 * Combine two review states for the same item, plus the answers this merge
 * newly inserted.
 *
 * `box` and `dueAt` come from whichever side was seen more recently — they
 * describe *when this item should come back*, and the fresher judgement is the
 * right one. They are taken as a pair for the same reason the progress fields
 * are: `dueAt` is derived from `box`, so a box from one side with a due date
 * from the other is not a state Leitner can produce.
 *
 * The counters add the delta to the remote total rather than summing the two
 * sides, which is what keeps a repeated merge from inflating them. See the
 * header.
 */
export function mergeItemStat(
  local: ItemStat,
  remote: ItemStat,
  delta: ItemDelta = NO_DELTA,
): ItemStat {
  const fresher = local.lastSeenAt >= remote.lastSeenAt ? local : remote;

  const seen = remote.seen + delta.seen;
  const correct = remote.correct + delta.correct;

  return {
    mode: remote.mode,
    itemKey: remote.itemKey,
    box: fresher.box,
    dueAt: fresher.dueAt,
    seen,
    // The table has `check (correct <= seen)`. The two counters cannot
    // disagree given how the delta is computed, but clamping here means a
    // corrupted local record cannot turn the merge into a constraint violation
    // the user sees as "sign-in failed".
    correct: Math.min(correct, seen),
    lastSeenAt: fresher.lastSeenAt,
  };
}

/** Per-item `seen`/`correct` deltas from a set of newly-inserted answers. */
export function deltasFromAnswers(
  answers: readonly AnswerRecord[],
): Map<string, Map<string, ItemDelta>> {
  const byMode = new Map<string, Map<string, ItemDelta>>();

  for (const answer of answers) {
    let items = byMode.get(answer.mode);
    if (!items) {
      items = new Map<string, ItemDelta>();
      byMode.set(answer.mode, items);
    }

    const current = items.get(answer.itemKey) ?? NO_DELTA;
    items.set(answer.itemKey, {
      seen: current.seen + 1,
      correct: current.correct + (answer.correct ? 1 : 0),
    });
  }

  return byMode;
}

// ---------------------------------------------------------------------------
// Reading the local side
// ---------------------------------------------------------------------------

export interface LocalSnapshot {
  sessions: SessionRecord[];
  answers: AnswerRecord[];
  itemStats: ItemStat[];
  progress: SkillProgress[];
  /** Days that count toward the streak. */
  activeDays: string[];
}

export function isSnapshotEmpty(snapshot: LocalSnapshot): boolean {
  return (
    snapshot.sessions.length === 0 &&
    snapshot.answers.length === 0 &&
    snapshot.itemStats.length === 0 &&
    snapshot.progress.length === 0 &&
    snapshot.activeDays.length === 0
  );
}

/**
 * Everything on this device.
 *
 * `DataStore` has no "all answers" or "all item stats" method — it was shaped
 * around what a drill needs — so both are gathered per mode. Answers come back
 * newest-first from `getRecentAnswers` and are reversed, because they have to
 * be inserted in the order they happened: an answer references a session, and
 * the session insert has to land first.
 */
export async function collectLocal(local: LocalStore): Promise<LocalSnapshot> {
  const sessions = await local.listSessions();
  const progress = await local.getAllSkillProgress();

  const answers: AnswerRecord[] = [];
  const itemStats: ItemStat[] = [];

  // Every recorded mode, not just the ear-training ones: chord-flashcard
  // answers live on this device too and must come across with their sessions.
  for (const mode of RECORDED_MODE_IDS) {
    answers.push(...(await local.getRecentAnswers({ mode })));
    itemStats.push(...(await local.getItemStats(mode)));
  }

  return {
    sessions: [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt)),
    answers: answers.sort((a, b) => a.answeredAt.localeCompare(b.answeredAt)),
    itemStats,
    progress,
    activeDays: await local.listActiveDays(),
  };
}

// ---------------------------------------------------------------------------
// The merge
// ---------------------------------------------------------------------------

export interface MergeSummary {
  sessionsConsidered: number;
  /** Answers actually inserted — not the number offered. */
  answersMerged: number;
  itemsUpdated: number;
  modesUpdated: number;
}

/**
 * Copy this device's progress into the signed-in account.
 *
 * Idempotent: running it twice inserts nothing the second time and leaves
 * every counter where it was.
 *
 * The local store is deliberately **not** cleared afterwards. It goes on being
 * the offline mirror `SyncedStore` reads from, and wiping it would mean an
 * immediate loss of offline capability as the reward for signing in.
 */
export async function mergeLocalIntoAccount({
  local,
  remote,
}: {
  local: LocalStore;
  remote: SupabaseStore;
}): Promise<MergeSummary> {
  const snapshot = await collectLocal(local);

  // Sessions before answers: the foreign key needs the session to exist, and
  // so does the insert policy's EXISTS clause.
  await remote.putSessions(snapshot.sessions);

  // Chunked because a single request carrying a few thousand answers is a
  // large body and a long transaction. 500 is comfortably inside PostgREST's
  // default limits while keeping the number of round trips small.
  const CHUNK = 500;
  const inserted: AnswerRecord[] = [];
  for (let index = 0; index < snapshot.answers.length; index += CHUNK) {
    inserted.push(...(await remote.putAnswers(snapshot.answers.slice(index, index + CHUNK))));
  }

  const deltas = deltasFromAnswers(inserted);

  // --- review state ---

  const localStatsByMode = new Map<RecordedModeId, ItemStat[]>();
  for (const stat of snapshot.itemStats) {
    const list = localStatsByMode.get(stat.mode) ?? [];
    list.push(stat);
    localStatsByMode.set(stat.mode, list);
  }

  let itemsUpdated = 0;

  for (const [mode, localStats] of localStatsByMode) {
    const remoteStats = await remote.getItemStats(mode);
    const remoteByKey = new Map(remoteStats.map((stat) => [stat.itemKey, stat]));
    const modeDeltas = deltas.get(mode);

    const merged = localStats.map((localStat) => {
      const remoteStat = remoteByKey.get(localStat.itemKey);
      const delta = modeDeltas?.get(localStat.itemKey) ?? NO_DELTA;

      // Nothing on the server for this item: the local record is the whole
      // truth, and its counters already include the answers behind it. Adding
      // the delta here would count them twice.
      if (!remoteStat) return localStat;

      return mergeItemStat(localStat, remoteStat, delta);
    });

    // An item answered on this device but whose *stat* only exists on the
    // server — possible if the local stats were cleared while the answers
    // survived. Its counters still need the delta.
    for (const [itemKey, delta] of modeDeltas ?? []) {
      if (localStats.some((stat) => stat.itemKey === itemKey)) continue;
      const remoteStat = remoteByKey.get(itemKey);
      if (!remoteStat) continue;
      merged.push(mergeItemStat(remoteStat, remoteStat, delta));
    }

    await remote.putItemStats(merged);
    itemsUpdated += merged.length;
  }

  // --- skill progress ---

  const remoteProgress = await remote.getAllSkillProgress();
  const remoteByMode = new Map(remoteProgress.map((progress) => [progress.mode, progress]));

  const mergedProgress = snapshot.progress.map((localProgress) => {
    const theirs = remoteByMode.get(localProgress.mode);
    return theirs ? mergeSkillProgress(localProgress, theirs) : localProgress;
  });

  await remote.putSkillProgress(mergedProgress);

  // A set of dates merges by union, so there is nothing to reconcile.
  await remote.putActiveDays(snapshot.activeDays);

  return {
    sessionsConsidered: snapshot.sessions.length,
    answersMerged: inserted.length,
    itemsUpdated,
    modesUpdated: mergedProgress.length,
  };
}

// ---------------------------------------------------------------------------
// Remembering that we asked
// ---------------------------------------------------------------------------

/**
 * Whether this device has already offered the merge for this account.
 *
 * Only about not nagging — the merge itself is idempotent, so a second run
 * would be harmless. Keyed by user id so two accounts on one browser are
 * tracked separately, and in `localStorage` because it has to be readable
 * synchronously while deciding whether to render the prompt.
 */
const MERGE_KEY_PREFIX = 'overtone:merged:';

export function markMergeOffered(userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${MERGE_KEY_PREFIX}${userId}`, new Date().toISOString());
  } catch {
    // See above.
  }
}

/**
 * Notes the moment of signing out. What's practised on this device after it
 * belongs to nobody yet, so signing back in should offer it.
 */
export function markSignedOut(userId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${MERGE_KEY_PREFIX}${userId}`, `out ${new Date().toISOString()}`);
  } catch {
    // See above.
  }
}

/**
 * Whether this device holds practice that isn't this user's yet.
 *
 * Not simply "anything stored here": the store is also the offline copy of the
 * account itself, which would mean offering people their own progress.
 */
export function hasUnclaimedPractice(userId: string, snapshot: LocalSnapshot): boolean {
  if (isSnapshotEmpty(snapshot)) return false;
  let marker: string | null = null;
  try {
    marker = localStorage.getItem(`${MERGE_KEY_PREFIX}${userId}`);
  } catch {
    return true;
  }
  if (marker === null) return true;
  if (!marker.startsWith('out ')) return false;
  const since = marker.slice(4);
  return snapshot.sessions.some((session) => session.startedAt > since);
}
