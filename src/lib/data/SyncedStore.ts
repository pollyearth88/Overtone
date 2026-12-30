/**
 * The store a signed-in user actually gets: Supabase, with a local mirror and
 * an offline queue in front of it.
 *
 * ## What it does
 *
 * **Writes go to both.** Every write lands in `LocalStore` first and then goes
 * to Supabase. If the network is down, the Supabase half is appended to
 * `SyncQueue` and replayed on reconnect. The local write is never skipped,
 * which is what makes an answer given on a train both immediately visible to
 * the adaptive rule and still there after a reload.
 *
 * **Reads prefer the server.** It is the shared truth across devices. On a
 * transport failure they fall back to the mirror, so an offline session sees
 * its own progress rather than an empty slate.
 *
 * ## The one thing to understand
 *
 * The distinction between a **transport** failure and a **rejection** runs
 * through this whole file:
 *
 *   * A transport failure — no network, DNS gone, request aborted — surfaces
 *     from `SupabaseStore` as a thrown `TypeError`. It means *try
 *     again later*, so writes queue and reads fall back.
 *   * A rejection — a constraint violation, a policy refusal, a 5xx — arrives
 *     as a `PostgrestError`, which `SupabaseStore` wraps in
 *     `SupabaseStoreError`. Queueing one of those would mean retrying a write
 *     the server will refuse identically forever.
 *
 * So rejections are rethrown. The local copy has already been written, so
 * nothing is lost, and the drill's existing `catch` keeps the session alive.
 * 5xx is the awkward case — genuinely transient, but shaped like a rejection —
 * which is why queue entries get a few attempts before being given up on
 * rather than being dropped the first time the server says no.
 */

import { dueItemKeys } from '../learning/leitner';
import type { LocalStore } from './LocalStore';
import { SupabaseStoreError, newRecordId, type SupabaseStore } from './SupabaseStore';
import {
  clearQueue,
  dropQueue,
  enqueue,
  noteAttempt,
  queueLength,
  readQueue,
  removeEntries,
  type QueuedOperation,
} from './SyncQueue';
import type {
  AnswerRecord,
  DataStore,
  HistoryAnswer,
  HistoryQuery,
  ItemStat,
  NewAnswer,
  NewSession,
  RecentAnswersQuery,
  SessionOutcome,
  SessionRecord,
  SkillProgress,
} from './types';
import type { RecordedModeId } from '../modes/types';

/**
 * How many flushes a queue entry gets before it is given up on and dropped.
 *
 * It exists for the entry that can never succeed — an answer whose session was
 * deleted on another device, say. Without a limit that entry would block the
 * queue behind it on every reconnect, forever. Five is enough to ride out a
 * deploy or a 5xx blip, and small enough that a genuinely poisoned entry does
 * not become permanent.
 */
const MAX_ATTEMPTS = 5;

/**
 * How soon to try again when a flush stops early though the browser says it's
 * online. No event marks the end of that: bad wifi that recovers, or a session
 * that takes a moment to renew after coming back.
 */
const RETRY_MS = 15_000;

/** True for "could not reach the server", false for "the server said no". */
function isTransportFailure(cause: unknown): boolean {
  return !(cause instanceof SupabaseStoreError);
}

/** Cheap pre-check. `navigator.onLine` is only reliable when it says *false*. */
function definitelyOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export interface SyncedStoreOptions {
  remote: SupabaseStore;
  /** The offline mirror. Shared with the signed-out app, hence injected. */
  local: LocalStore;
  /**
   * Whether requests would go out as this user. False while an expired session
   * waits for a connection to renew itself: a write sent then would arrive
   * signed out, be refused, and use up its attempts.
   */
  authorised?: () => Promise<boolean>;
}

/** What the Settings page shows about sync health. */
export interface SyncStatus {
  pending: number;
  /** True while a flush is in flight. */
  flushing: boolean;
  /** ISO timestamp of the last fully successful flush, if there has been one. */
  lastSyncedAt: string | null;
  /** Set when the last flush stopped early, for the "waiting for a connection" line. */
  offline: boolean;
}

export class SyncedStore implements DataStore {
  private readonly remote: SupabaseStore;
  private readonly local: LocalStore;
  private readonly userId: string;
  private readonly authorised: () => Promise<boolean>;

  private flushing = false;
  /** Set when a flush is asked for while one is already running. */
  private flushAgain = false;
  private pending = 0;
  private lastSyncedAt: string | null = null;
  private offline = false;

  private readonly listeners = new Set<(status: SyncStatus) => void>();
  private detachOnline: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor({ remote, local, authorised }: SyncedStoreOptions) {
    this.remote = remote;
    this.local = local;
    this.userId = remote.userId;
    this.authorised = authorised ?? (async () => true);
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  /**
   * Start listening for reconnects and flush whatever is already waiting.
   *
   * Called once by `AuthProvider` after sign-in. The `online` event is the
   * trigger, with a `visibilitychange` flush as a backstop: a phone that
   * sleeps on a dead connection and wakes on a live one frequently never fires
   * `online` at all.
   */
  start(): void {
    if (typeof window !== 'undefined' && this.detachOnline === null) {
      const onOnline = () => void this.flush();
      const onVisible = () => {
        if (document.visibilityState === 'visible') void this.flush();
      };

      window.addEventListener('online', onOnline);
      document.addEventListener('visibilitychange', onVisible);
      this.detachOnline = () => {
        window.removeEventListener('online', onOnline);
        document.removeEventListener('visibilitychange', onVisible);
      };
    }

    void this.refreshPending();
    void this.flush();
  }

  /** Stop listening. Called on sign-out. */
  stop(): void {
    this.detachOnline?.();
    this.detachOnline = null;
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.listeners.clear();
  }

  // -------------------------------------------------------------------------
  // Status, for the Settings page
  // -------------------------------------------------------------------------

  status(): SyncStatus {
    return {
      pending: this.pending,
      flushing: this.flushing,
      lastSyncedAt: this.lastSyncedAt,
      offline: this.offline,
    };
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const status = this.status();
    for (const listener of this.listeners) listener(status);
  }

  private async refreshPending(): Promise<void> {
    this.pending = await queueLength(this.userId);
    this.emit();
  }

  // -------------------------------------------------------------------------
  // The write path
  // -------------------------------------------------------------------------

  /**
   * Try a remote write; queue it if the network is the problem.
   *
   * `operation` is the self-contained replayable form of the same write — the
   * reason every `SupabaseStore` write has a `put*` variant taking a whole
   * record.
   */
  private async push(operation: QueuedOperation, send: () => Promise<void>): Promise<void> {
    if (definitelyOffline() || !(await this.authorised())) {
      await this.queue(operation);
      return;
    }

    try {
      await send();
      // Opportunistic: a write that just succeeded means the network is back,
      // and anything queued earlier should go out now rather than waiting for
      // an `online` event that may already have been missed.
      if (this.pending > 0) void this.flush();
    } catch (cause) {
      if (isTransportFailure(cause)) {
        await this.queue(operation);
        return;
      }
      // The server refused it. Already written locally, so rethrow and let the
      // caller decide — the drill swallows storage failures by design.
      throw cause;
    }
  }

  private async queue(operation: QueuedOperation): Promise<void> {
    await enqueue(this.userId, operation);
    this.pending += 1;
    this.offline = true;
    this.emit();
  }

  /**
   * Replay the queue, oldest first, stopping at the first transport failure.
   *
   * Order matters and is not negotiable: a `putSession` must land before the
   * answers referencing it, or both the foreign key and the insert policy's
   * EXISTS clause reject them. FIFO gives that for free, because it is the
   * order the user did things in.
   */
  async flush(): Promise<void> {
    if (this.flushing) {
      this.flushAgain = true;
      return;
    }
    if (definitelyOffline()) return;

    this.flushing = true;
    this.emit();

    try {
      const entries = await readQueue(this.userId);
      if (entries.length === 0) {
        this.offline = false;
        this.pending = 0;
        return;
      }
      if (!(await this.authorised())) {
        this.offline = true;
        return;
      }

      const done: number[] = [];
      /** What the server had for each mode, read at most once a flush. */
      const remoteStats = new Map<RecordedModeId, ItemStat[]>();

      for (const entry of entries) {
        try {
          await this.replay(entry.operation, remoteStats);
          done.push(entry.seq);
        } catch (cause) {
          if (isTransportFailure(cause)) {
            // Still offline. Keep this entry and everything after it — the
            // order has to hold.
            this.offline = true;
            break;
          }

          await noteAttempt(this.userId, entry.seq);
          if (entry.attempts + 1 >= MAX_ATTEMPTS) {
            // Given up on. Logged rather than swallowed: this is the only
            // place in the app where a user's answer is actually discarded,
            // and it should be findable.
            console.error(
              `[sync] dropping queue entry ${entry.seq} (${entry.operation.kind}) after ` +
                `${entry.attempts + 1} attempts:`,
              cause,
            );
            done.push(entry.seq);
          } else {
            // Might be a 5xx. Leave it for the next flush, and stop here so a
            // later entry cannot overtake it.
            break;
          }
        }
      }

      await removeEntries(this.userId, done);
      this.pending = await queueLength(this.userId);

      if (this.pending === 0) {
        this.offline = false;
        this.lastSyncedAt = new Date().toISOString();
      }
    } catch (cause) {
      console.error('[sync] flush failed', cause);
    } finally {
      this.flushing = false;
      this.emit();

      if (this.flushAgain) {
        this.flushAgain = false;
        void this.flush();
      } else if (this.offline && this.detachOnline !== null && this.retryTimer === null) {
        // Only while started, so a signed-out store doesn't keep trying.
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.flush();
        }, RETRY_MS);
      }
    }
  }

  /** The exhaustive switch the tagged union exists for. */
  private replay(
    operation: QueuedOperation,
    remoteStats: Map<RecordedModeId, ItemStat[]>,
  ): Promise<void> {
    switch (operation.kind) {
      case 'putSession':
        return this.remote.putSessions([operation.record]);
      case 'finishSession':
        return this.remote.finishSession(operation.sessionId, operation.outcome, operation.endedAt);
      case 'putAnswer':
        return this.remote.putAnswers([operation.record]).then(() => undefined);
      case 'saveSkillProgress':
        return this.replayProgress(operation.progress);
      case 'saveItemStat':
        return this.replayItemStat(operation.stat, remoteStats);
      case 'recordActiveDay':
        return this.remote.recordActiveDay(operation.day);
    }
  }

  /**
   * A queued record was made without sight of the server's, on a device that may
   * have known less. The later one says where the user is now, but a level passed
   * stays passed whichever side knows about it.
   */
  private async replayProgress(queued: SkillProgress): Promise<void> {
    const server = await this.remote.getSkillProgress(queued.mode);
    const latest = server && server.updatedAt > queued.updatedAt ? server : queued;
    await this.remote.putSkillProgress([
      server
        ? {
            ...latest,
            highestUnlockedLevel: Math.max(
              server.highestUnlockedLevel,
              queued.highestUnlockedLevel,
            ),
            masteredLevels: [...new Set([...server.masteredLevels, ...queued.masteredLevels])].sort(
              (a, b) => a - b,
            ),
          }
        : queued,
    ]);
  }

  /** The same for one review item: the later judgement, and counts that never drop. */
  private async replayItemStat(
    queued: ItemStat,
    remoteStats: Map<RecordedModeId, ItemStat[]>,
  ): Promise<void> {
    let known = remoteStats.get(queued.mode);
    if (!known) {
      known = await this.remote.getItemStats(queued.mode);
      remoteStats.set(queued.mode, known);
    }
    const server = known.find((stat) => stat.itemKey === queued.itemKey);
    const merged = server
      ? {
          ...(server.lastSeenAt > queued.lastSeenAt ? server : queued),
          seen: Math.max(server.seen, queued.seen),
          correct: Math.max(server.correct, queued.correct),
        }
      : queued;
    await this.remote.putItemStats([merged]);
    remoteStats.set(queued.mode, [
      ...known.filter((stat) => stat.itemKey !== queued.itemKey),
      merged,
    ]);
  }

  // -------------------------------------------------------------------------
  // The read path
  // -------------------------------------------------------------------------

  /**
   * Copies what the server said into the mirror, so a device that has only ever
   * looked still knows it offline. Without this, practising offline on a new phone
   * began again from level 1.
   *
   * Not while anything is queued: then the mirror is ahead of the server.
   */
  private async mirror(write: () => Promise<void>): Promise<void> {
    try {
      if ((await queueLength(this.userId)) === 0) await write();
    } catch {
      // The answer itself is fine. Only a later offline read is worse off.
    }
  }

  /** Server first, mirror on a transport failure, rethrow a rejection. */
  private async read<T>(remote: () => Promise<T>, local: () => Promise<T>): Promise<T> {
    if (definitelyOffline() || !(await this.authorised())) return local();

    try {
      return await remote();
    } catch (cause) {
      if (isTransportFailure(cause)) return local();
      throw cause;
    }
  }

  // -------------------------------------------------------------------------
  // DataStore
  // -------------------------------------------------------------------------

  getSkillProgress(mode: RecordedModeId): Promise<SkillProgress | null> {
    if (this.pending > 0) return this.local.getSkillProgress(mode);

    return this.read(
      async () => {
        const progress = await this.remote.getSkillProgress(mode);
        if (progress) await this.mirror(() => this.local.saveSkillProgress(progress));
        return progress;
      },
      () => this.local.getSkillProgress(mode),
    );
  }

  getAllSkillProgress(): Promise<SkillProgress[]> {
    if (this.pending > 0) return this.local.getAllSkillProgress();

    return this.read(
      async () => {
        const all = await this.remote.getAllSkillProgress();
        await this.mirror(async () => {
          for (const progress of all) await this.local.saveSkillProgress(progress);
        });
        return all;
      },
      () => this.local.getAllSkillProgress(),
    );
  }

  async saveSkillProgress(progress: SkillProgress): Promise<void> {
    await this.local.saveSkillProgress(progress);
    await this.push({ kind: 'saveSkillProgress', progress }, () =>
      this.remote.saveSkillProgress(progress),
    );
  }

  /**
   * The id and `startedAt` are minted here, not in either store, so the local
   * row and the server row are the *same* session. If each store generated its
   * own, the mirror would hold a different session than the server and would be
   * useless as a fallback — and the answers would reference an id the server
   * had never seen.
   */
  async startSession(session: NewSession): Promise<SessionRecord> {
    const record: SessionRecord = {
      ...session,
      id: newRecordId(),
      startedAt: new Date().toISOString(),
    };

    await this.local.putSession(record);
    await this.push({ kind: 'putSession', record }, () => this.remote.putSessions([record]));
    return record;
  }

  async finishSession(sessionId: string, outcome: SessionOutcome): Promise<void> {
    const endedAt = new Date().toISOString();
    await this.local.finishSession(sessionId, outcome, endedAt);
    await this.push({ kind: 'finishSession', sessionId, outcome, endedAt }, () =>
      this.remote.finishSession(sessionId, outcome, endedAt),
    );
  }

  getSession(sessionId: string): Promise<SessionRecord | null> {
    return this.read(
      () => this.remote.getSession(sessionId),
      () => this.local.getSession(sessionId),
    );
  }

  listSessions(mode?: RecordedModeId, limit?: number): Promise<SessionRecord[]> {
    return this.read(
      () => this.remote.listSessions(mode, limit),
      () => this.local.listSessions(mode, limit),
    );
  }

  async recordAnswer(answer: NewAnswer): Promise<AnswerRecord> {
    const record: AnswerRecord = {
      ...answer,
      id: newRecordId(),
      answeredAt: new Date().toISOString(),
    };

    await this.local.putAnswer(record);
    await this.push({ kind: 'putAnswer', record }, () =>
      this.remote.putAnswers([record]).then(() => undefined),
    );
    return record;
  }

  getSessionAnswers(sessionId: string): Promise<AnswerRecord[]> {
    return this.read(
      () => this.remote.getSessionAnswers(sessionId),
      () => this.local.getSessionAnswers(sessionId),
    );
  }

  /**
   * The adaptive rule's input, and the hottest read in the app — it runs on
   * every answer. While there is anything queued, the mirror is authoritative:
   * the server has not seen the last few answers yet, so asking it would hand
   * the adaptive window a short count and could unlock a choice off the back
   * of answers it cannot see.
   */
  getRecentAnswers(query: RecentAnswersQuery): Promise<AnswerRecord[]> {
    if (this.pending > 0) return this.local.getRecentAnswers(query);

    return this.read(
      () => this.remote.getRecentAnswers(query),
      () => this.local.getRecentAnswers(query),
    );
  }

  listAnswers(query: HistoryQuery): Promise<HistoryAnswer[]> {
    if (this.pending > 0) return this.local.listAnswers(query);

    return this.read(
      () => this.remote.listAnswers(query),
      () => this.local.listAnswers(query),
    );
  }

  getItemStats(mode: RecordedModeId): Promise<ItemStat[]> {
    if (this.pending > 0) return this.local.getItemStats(mode);

    return this.read(
      async () => {
        const stats = await this.remote.getItemStats(mode);
        await this.mirror(async () => {
          // Read on every answer, so write only what changed.
          const held = new Map(
            (await this.local.getItemStats(mode)).map((stat) => [stat.itemKey, stat]),
          );
          for (const stat of stats) {
            const mine = held.get(stat.itemKey);
            if (mine?.lastSeenAt !== stat.lastSeenAt || mine.seen !== stat.seen) {
              await this.local.saveItemStat(stat);
            }
          }
        });
        return stats;
      },
      () => this.local.getItemStats(mode),
    );
  }

  async saveItemStat(stat: ItemStat): Promise<void> {
    await this.local.saveItemStat(stat);
    await this.push({ kind: 'saveItemStat', stat }, () => this.remote.saveItemStat(stat));
  }

  /** Worked out here rather than by the server, so that the items get mirrored too. */
  async getDueItemKeys(mode: RecordedModeId, now: Date = new Date()): Promise<string[]> {
    return dueItemKeys(await this.getItemStats(mode), now);
  }

  async recordActiveDay(day: string): Promise<void> {
    await this.local.recordActiveDay(day);
    await this.push({ kind: 'recordActiveDay', day }, () => this.remote.recordActiveDay(day));
  }

  /**
   * The server's days plus any still in the queue. Not the mirror, which may
   * hold days practised signed out that this account never agreed to merge.
   */
  listActiveDays(): Promise<string[]> {
    return this.read(
      async () => {
        const [days, queued] = await Promise.all([
          this.remote.listActiveDays(),
          readQueue(this.userId),
        ]);
        const waiting = queued.flatMap(({ operation }) =>
          operation.kind === 'recordActiveDay' ? [operation.day] : [],
        );
        return [...new Set([...days, ...waiting])];
      },
      () => this.local.listActiveDays(),
    );
  }

  /**
   * "Delete my progress". Clears the queue first: replaying pending writes
   * after a wipe would restore some of exactly what the user asked to remove.
   */
  async clear(): Promise<void> {
    await clearQueue(this.userId);
    this.pending = 0;
    this.emit();

    await this.local.clear();
    await this.remote.clear();
  }

  /** Account deletion. The server rows go with the auth user, so only the local side is left. */
  async forgetLocal(): Promise<void> {
    await dropQueue(this.userId);
    this.pending = 0;
    this.emit();
    await this.local.clear();
  }
}
