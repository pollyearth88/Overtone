/**
 * `DataStore` backed by IndexedDB, for offline and signed-out use.
 *
 * Shape note: `idb-keyval` is a key/value store, not a table store, so each
 * logical table is one entry holding an array (or a record keyed by id). That
 * is fine at this scale — a heavy user accumulates a few thousand answers, and
 * the alternative is hand-rolling object stores and indexes for a dataset that
 * is about to move to Postgres anyway.
 *
 * Two consequences worth knowing:
 *
 * - **Writes are read-modify-write**, so concurrent writes to the same table
 *   could clobber each other. Every write goes through `mutate()`, which
 *   serialises them per key behind a promise chain.
 * - **Answers are capped** at `MAX_ANSWERS`, oldest dropped. Phase 4 moves the
 *   history to Postgres; until then this stops one device growing without
 *   bound. Nothing reads further back than the adaptive window anyway.
 */

import { clear as idbClear, get, set } from 'idb-keyval';

import type { RecordedModeId } from '../modes/types';
import { dueItemKeys } from '../learning/leitner';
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

const KEYS = {
  skillProgress: 'overtone:skillProgress',
  sessions: 'overtone:sessions',
  answers: 'overtone:answers',
  itemStats: 'overtone:itemStats',
  activeDays: 'overtone:activeDays',
} as const;

/** Plenty for the adaptive window and a stats screen; see the note above. */
const MAX_ANSWERS = 5000;

function itemStatKey(mode: RecordedModeId, itemKey: string): string {
  return `${mode}|${itemKey}`;
}

/** `crypto.randomUUID` is in every browser we target; Node 24 has it too. */
function newId(): string {
  return crypto.randomUUID();
}

export class LocalStore implements DataStore {
  /** One promise chain per key, so read-modify-write cycles cannot interleave. */
  private readonly writeChains = new Map<string, Promise<unknown>>();

  private async read<T>(key: string, fallback: T): Promise<T> {
    const value = await get<T>(key);
    return value ?? fallback;
  }

  /**
   * Serialised read-modify-write. Returns whatever the updater returns, so a
   * caller can get the record it just created without a second read.
   */
  private mutate<T, R>(key: string, fallback: T, update: (current: T) => [T, R]): Promise<R> {
    const previous = this.writeChains.get(key) ?? Promise.resolve();

    const next = previous.then(async () => {
      const current = await this.read<T>(key, fallback);
      const [updated, result] = update(current);
      await set(key, updated);
      return result;
    });

    // Keep the chain going even if this link rejects, or one failure would
    // deadlock every later write to the same key.
    this.writeChains.set(
      key,
      next.catch(() => undefined),
    );
    return next;
  }

  // --- skill progress ---

  async getSkillProgress(mode: RecordedModeId): Promise<SkillProgress | null> {
    const all = await this.read<Record<string, SkillProgress>>(KEYS.skillProgress, {});
    return all[mode] ?? null;
  }

  async getAllSkillProgress(): Promise<SkillProgress[]> {
    const all = await this.read<Record<string, SkillProgress>>(KEYS.skillProgress, {});
    return Object.values(all);
  }

  saveSkillProgress(progress: SkillProgress): Promise<void> {
    return this.mutate<Record<string, SkillProgress>, void>(KEYS.skillProgress, {}, (current) => [
      { ...current, [progress.mode]: progress },
      undefined,
    ]);
  }

  // --- sessions ---

  async startSession(session: NewSession): Promise<SessionRecord> {
    const record: SessionRecord = {
      ...session,
      id: newId(),
      startedAt: new Date().toISOString(),
    };
    await this.putSession(record);
    return record;
  }

  /**
   * Store a complete session record, by id.
   *
   * Not part of `DataStore`. It exists so `SyncedStore` can mirror the *same*
   * record into both stores — if each store minted its own id, the local copy
   * and the server copy would be two different sessions, and the mirror would
   * be useless as a fallback. Existing ids are left alone, matching the
   * `ignoreDuplicates` upsert on the Supabase side: a replay must not blank
   * the outcome of a session that has since been finished.
   */
  putSession(record: SessionRecord): Promise<void> {
    return this.mutate<SessionRecord[], void>(KEYS.sessions, [], (current) => [
      current.some((session) => session.id === record.id) ? current : [...current, record],
      undefined,
    ]);
  }

  /** `endedAt` is a parameter so `SyncedStore` can write the same value here
   *  and on the server. See `SupabaseStore.finishSession`. */
  finishSession(
    sessionId: string,
    outcome: SessionOutcome,
    endedAt: string = new Date().toISOString(),
  ): Promise<void> {
    return this.mutate<SessionRecord[], void>(KEYS.sessions, [], (current) => [
      current.map((session) =>
        session.id === sessionId ? { ...session, ...outcome, endedAt } : session,
      ),
      undefined,
    ]);
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    const sessions = await this.read<SessionRecord[]>(KEYS.sessions, []);
    return sessions.find((session) => session.id === sessionId) ?? null;
  }

  async listSessions(mode?: RecordedModeId, limit?: number): Promise<SessionRecord[]> {
    const sessions = await this.read<SessionRecord[]>(KEYS.sessions, []);
    const filtered = mode ? sessions.filter((session) => session.mode === mode) : sessions;
    const newestFirst = [...filtered].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return limit === undefined ? newestFirst : newestFirst.slice(0, limit);
  }

  // --- answers ---

  async recordAnswer(answer: NewAnswer): Promise<AnswerRecord> {
    const record: AnswerRecord = {
      ...answer,
      id: newId(),
      answeredAt: new Date().toISOString(),
    };
    await this.putAnswer(record);
    return record;
  }

  /** Store a complete answer record, by id. See `putSession` for why. */
  putAnswer(record: AnswerRecord): Promise<void> {
    return this.mutate<AnswerRecord[], void>(KEYS.answers, [], (current) => {
      if (current.some((answer) => answer.id === record.id)) return [current, undefined];
      const next = [...current, record];
      return [next.length > MAX_ANSWERS ? next.slice(next.length - MAX_ANSWERS) : next, undefined];
    });
  }

  async getSessionAnswers(sessionId: string): Promise<AnswerRecord[]> {
    const answers = await this.read<AnswerRecord[]>(KEYS.answers, []);
    return answers.filter((answer) => answer.sessionId === sessionId);
  }

  async getRecentAnswers(query: RecentAnswersQuery): Promise<AnswerRecord[]> {
    const answers = await this.read<AnswerRecord[]>(KEYS.answers, []);

    const matching = answers.filter((answer) => {
      if (answer.mode !== query.mode) return false;
      if (query.level !== undefined && answer.level !== query.level) return false;
      if (query.since !== undefined && answer.answeredAt < query.since) return false;
      return true;
    });

    const newestFirst = [...matching].sort((a, b) => b.answeredAt.localeCompare(a.answeredAt));
    return query.limit === undefined ? newestFirst : newestFirst.slice(0, query.limit);
  }

  async listAnswers(query: HistoryQuery): Promise<HistoryAnswer[]> {
    return (await this.getRecentAnswers(query)).reverse();
  }

  // --- spaced review ---

  async getItemStats(mode: RecordedModeId): Promise<ItemStat[]> {
    const all = await this.read<Record<string, ItemStat>>(KEYS.itemStats, {});
    return Object.values(all).filter((stat) => stat.mode === mode);
  }

  saveItemStat(stat: ItemStat): Promise<void> {
    return this.mutate<Record<string, ItemStat>, void>(KEYS.itemStats, {}, (current) => [
      { ...current, [itemStatKey(stat.mode, stat.itemKey)]: stat },
      undefined,
    ]);
  }

  async getDueItemKeys(mode: RecordedModeId, now: Date = new Date()): Promise<string[]> {
    return dueItemKeys(await this.getItemStats(mode), now);
  }

  // --- streak days ---

  recordActiveDay(day: string): Promise<void> {
    return this.mutate<string[], void>(KEYS.activeDays, [], (current) => [
      current.includes(day) ? current : [...current, day],
      undefined,
    ]);
  }

  listActiveDays(): Promise<string[]> {
    return this.read<string[]>(KEYS.activeDays, []);
  }

  // --- teardown ---

  /**
   * Wipes the whole IndexedDB database, not just this store's own keys.
   *
   * That is deliberate and it is why `SyncQueue` keeps its own database: a
   * "clear my local data" that silently dropped unsynced answers on the floor
   * would be the one bug in this area nobody would ever notice.
   */
  async clear(): Promise<void> {
    this.writeChains.clear();
    await idbClear();
  }
}
