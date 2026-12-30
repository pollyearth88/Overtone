/**
 * The offline write queue.
 *
 * > Offline: answers recorded while offline are queued and synced when the
 * > connection returns.
 *
 * Every write that could not reach Supabase is appended here and replayed in
 * order on reconnect. Three properties make that safe:
 *
 *  1. **Each operation carries a complete record**, not a delta — the exact row
 *     to write, including the client-minted id and the timestamp of the moment
 *     the user answered. So a replayed answer lands with the time it happened,
 *     and conflicts on its primary key rather than duplicating.
 *  2. **Replay is in queue order.** `putSession` has to land before the
 *     answers that reference it, or the foreign key (and the insert policy's
 *     EXISTS) would reject them. FIFO gives that for free, since that is the
 *     order the user did things in.
 *  3. **It is keyed by user.** Two accounts on one browser must not inherit
 *     each other's pending writes, and a queue entry belonging to a signed-out
 *     user would be written under whoever signs in next.
 *
 * It lives in its own IndexedDB database, away from `LocalStore`'s. That is
 * not tidiness: `LocalStore.clear()` calls `idb-keyval`'s `clear()`, which
 * empties the whole default database. If the queue shared it, "delete my local
 * data" would silently discard unsynced answers.
 */

import { createStore, del, get, set } from 'idb-keyval';

import type { AnswerRecord, ItemStat, SessionOutcome, SessionRecord, SkillProgress } from './types';

/**
 * One pending write. A tagged union rather than a serialised method call, so
 * that replaying it is a `switch` the type checker can prove exhaustive — a
 * new `DataStore` write with no queue case becomes a compile error rather than
 * a silently dropped mutation.
 */
export type QueuedOperation =
  | { kind: 'putSession'; record: SessionRecord }
  | {
      kind: 'finishSession';
      sessionId: string;
      outcome: SessionOutcome;
      /** When the session really ended, not when the connection returned. */
      endedAt: string;
    }
  | { kind: 'putAnswer'; record: AnswerRecord }
  | { kind: 'saveSkillProgress'; progress: SkillProgress }
  | { kind: 'saveItemStat'; stat: ItemStat }
  | { kind: 'recordActiveDay'; day: string };

export interface QueueEntry {
  /** Monotonic within a queue, so FIFO order survives a reload. */
  seq: number;
  /** When it was first queued, for the "waiting since" line in Settings. */
  queuedAt: string;
  attempts: number;
  operation: QueuedOperation;
}

interface QueueFile {
  nextSeq: number;
  entries: QueueEntry[];
}

const EMPTY: QueueFile = { nextSeq: 1, entries: [] };

/**
 * Its own database. See the header note — sharing `LocalStore`'s would mean
 * `clear()` eating the queue.
 */
const store = createStore('overtone-sync', 'queue');

/**
 * A cap, so a device left offline for a month cannot grow without bound.
 * Oldest entries are dropped first, which is the right end to lose: the
 * adaptive window only looks at the last twenty answers, and the Leitner state
 * and skill progress are re-sent in full by every later write rather than
 * accumulated, so losing an old queue entry costs some history and no
 * correctness.
 */
export const MAX_QUEUE_ENTRIES = 2000;

function keyFor(userId: string): string {
  return `overtone:syncQueue:${userId}`;
}

/**
 * Serialises read-modify-write, exactly as `LocalStore` does and for the same
 * reason: `idb-keyval` is key/value, so two concurrent enqueues would read the
 * same array and one would overwrite the other. A drill answers fast enough
 * for that to be a real race rather than a theoretical one.
 */
let chain: Promise<unknown> = Promise.resolve();

function mutate<R>(userId: string, update: (current: QueueFile) => [QueueFile, R]): Promise<R> {
  const next = chain.then(async () => {
    const current = (await get<QueueFile>(keyFor(userId), store)) ?? EMPTY;
    const [updated, result] = update(current);
    await set(keyFor(userId), updated, store);
    return result;
  });

  // Keep the chain alive through a rejection, or one failure would deadlock
  // every later enqueue.
  chain = next.catch(() => undefined);
  return next;
}

export async function readQueue(userId: string): Promise<QueueEntry[]> {
  const file = (await get<QueueFile>(keyFor(userId), store)) ?? EMPTY;
  return file.entries;
}

export async function queueLength(userId: string): Promise<number> {
  return (await readQueue(userId)).length;
}

/** Append one operation. Returns the entry, mostly so tests can assert on `seq`. */
export function enqueue(userId: string, operation: QueuedOperation): Promise<QueueEntry> {
  return mutate(userId, (current) => {
    const entry: QueueEntry = {
      seq: current.nextSeq,
      queuedAt: new Date().toISOString(),
      attempts: 0,
      operation,
    };

    const entries = [...current.entries, entry];

    return [
      {
        nextSeq: current.nextSeq + 1,
        entries:
          entries.length > MAX_QUEUE_ENTRIES
            ? entries.slice(entries.length - MAX_QUEUE_ENTRIES)
            : entries,
      },
      entry,
    ];
  });
}

/** Remove entries by `seq` — the ones a flush managed to land. */
export function removeEntries(userId: string, seqs: readonly number[]): Promise<void> {
  if (seqs.length === 0) return Promise.resolve();
  const drop = new Set(seqs);

  return mutate(userId, (current) => [
    { ...current, entries: current.entries.filter((entry) => !drop.has(entry.seq)) },
    undefined,
  ]);
}

/** Record a failed attempt, so a poison entry can be identified rather than looped on. */
export function noteAttempt(userId: string, seq: number): Promise<void> {
  return mutate(userId, (current) => [
    {
      ...current,
      entries: current.entries.map((entry) =>
        entry.seq === seq ? { ...entry, attempts: entry.attempts + 1 } : entry,
      ),
    },
    undefined,
  ]);
}

export function clearQueue(userId: string): Promise<void> {
  return mutate(userId, () => [EMPTY, undefined]);
}

/** Drops a user's queue entirely — used when their account is deleted. */
export async function dropQueue(userId: string): Promise<void> {
  await del(keyFor(userId), store);
}
