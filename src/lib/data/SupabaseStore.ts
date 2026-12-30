/**
 * `DataStore` backed by Supabase Postgres.
 *
 * The same interface `LocalStore` implements, so the app cannot tell them
 * apart — which was the whole point of shaping `LocalStore`'s records after the
 * spec's tables in Phase 3. This file is the only place in the codebase that
 * knows the database spells things in snake_case.
 *
 * Four things worth knowing:
 *
 * **Ids and timestamps are generated on the client.** `startSession` and
 * `recordAnswer` both mint a uuid and an ISO timestamp rather than letting
 * Postgres default them. That is what makes the offline queue safe: a queued
 * insert replayed after a reconnect carries the id it was given when the user
 * actually answered, so replaying it twice conflicts on the primary key instead
 * of creating a second row, and the answer keeps the time it happened rather
 * than the time the network came back.
 *
 * **Every write has a `put*` form taking a complete record.** `startSession`
 * and `recordAnswer` mint the record and hand it straight to `putSession` /
 * `putAnswer`, so there is exactly one insert path. The queue replays through
 * the same door, and so does the local→account merge.
 *
 * **Writes are upserts.** `ignoreDuplicates` where a replay must not overwrite
 * (answers are immutable facts; a finished session must not be reopened),
 * merging where it should (progress and review state are last-write-wins).
 *
 * **Every query is implicitly scoped by RLS**, but the explicit
 * `.eq('user_id', …)` filters stay. They are not redundant: they let Postgres
 * use the `(user_id, mode, answered_at desc)` indexes instead of filtering
 * after the fact, and they mean a future policy change cannot silently widen
 * what this store reads.
 */

import type { PostgrestError } from '@supabase/supabase-js';

import type { InstrumentId } from '../audio/instruments';
import { dueItemKeys, isLeitnerBox } from '../learning/leitner';
import type { RecordedModeId } from '../modes/types';
import type { SupabaseBrowserClient } from '../supabase/client';
import type { Database, Json } from '../supabase/database.types';
import type {
  AnswerRecord,
  DataStore,
  HistoryAnswer,
  HistoryQuery,
  ItemStat,
  LeitnerBox,
  NewAnswer,
  NewSession,
  RecentAnswersQuery,
  SessionOutcome,
  SessionRecord,
  SkillProgress,
} from './types';

type Rows = Database['public']['Tables'];
type AnswerRow = Rows['answers']['Row'];
type AnswerInsert = Rows['answers']['Insert'];
type SessionRow = Rows['sessions']['Row'];
type SessionInsert = Rows['sessions']['Insert'];
type ItemStatRow = Rows['item_stats']['Row'];
type ItemStatInsert = Rows['item_stats']['Insert'];
type SkillProgressRow = Rows['skill_progress']['Row'];
type SkillProgressInsert = Rows['skill_progress']['Insert'];
type ProfileRow = Rows['profiles']['Row'];

/**
 * Thrown for any Postgrest failure.
 *
 * A distinct class so `SyncedStore` can tell "the server said no" from "fetch
 * could not reach the server". The first is permanent — a constraint violation
 * or a refused policy will be refused identically forever, so queueing it
 * would mean retrying it until the end of time. The second is exactly what the
 * offline queue is for.
 */
export class SupabaseStoreError extends Error {
  readonly code: string | undefined;
  readonly details: string | undefined;

  constructor(operation: string, cause: PostgrestError) {
    super(`${operation}: ${cause.message}`);
    this.name = 'SupabaseStoreError';
    this.code = cause.code;
    this.details = cause.details;
  }
}

/**
 * supabase-js doesn't throw when it can't reach the server: it returns an error
 * like any other, but without a database code. Everything Postgres (`23505`) and
 * PostgREST (`PGRST116`) say comes with one. So none means nobody who matters answered (no network, or a
 * gateway's error page), and it's thrown as what `fetch` itself would throw.
 */
function fail(operation: string, error: PostgrestError): never {
  if (!/^([0-9A-Z]{5}|PGRST\w+)$/.test(error.code ?? ''))
    throw new TypeError(`${operation}: ${error.message}`);
  throw new SupabaseStoreError(operation, error);
}

/** The most rows Supabase returns for one request, by default. */
const PAGE_ROWS = 1000;

/** `crypto.randomUUID` is in every browser we target, and in Node 24. */
export function newRecordId(): string {
  return crypto.randomUUID();
}

// ---------------------------------------------------------------------------
// Row ↔ record mapping
// ---------------------------------------------------------------------------

function toAnswer(row: AnswerRow): AnswerRecord {
  return {
    id: row.id,
    sessionId: row.session_id,
    mode: row.mode,
    level: row.level,
    itemKey: row.item_key,
    chosenId: row.chosen_id,
    correctId: row.correct_id,
    correct: row.correct,
    responseMs: row.response_ms,
    // `instrument` is a text column rather than an enum, because the spec adds
    // instruments in v2 and an enum would need a migration each time. The cast
    // is the cost of that; an unrecognised id reaches the audio engine, which
    // substitutes a playable instrument rather than throwing.
    instrument: row.instrument as InstrumentId,
    octave: row.octave,
    keyId: row.key_id,
    answeredAt: row.answered_at,
  };
}

function fromAnswer(record: AnswerRecord, userId: string): AnswerInsert {
  return {
    id: record.id,
    session_id: record.sessionId,
    user_id: userId,
    mode: record.mode,
    level: record.level,
    item_key: record.itemKey,
    chosen_id: record.chosenId,
    correct_id: record.correctId,
    correct: record.correct,
    response_ms: record.responseMs,
    instrument: record.instrument,
    octave: record.octave,
    key_id: record.keyId,
    answered_at: record.answeredAt,
  };
}

function toSession(row: SessionRow): SessionRecord {
  return {
    id: row.id,
    mode: row.mode,
    level: row.level,
    kind: row.kind,
    seed: row.seed,
    questionCount: row.question_count,
    startedAt: row.started_at,
    // The interface uses optional properties, not nullable ones, so nulls from
    // the database have to be dropped rather than passed through — otherwise
    // `endedAt` would be present-but-null on an open session, and
    // `session.endedAt ?? x` would behave differently from LocalStore's answer.
    ...(row.ended_at === null ? {} : { endedAt: row.ended_at }),
    ...(row.correct_count === null ? {} : { correctCount: row.correct_count }),
    ...(row.accuracy === null ? {} : { accuracy: row.accuracy }),
    ...(row.median_ms === null ? {} : { medianMs: row.median_ms }),
    ...(row.best_combo === null ? {} : { bestCombo: row.best_combo }),
    ...(row.passed === null ? {} : { passed: row.passed }),
  };
}

function fromSession(record: SessionRecord, userId: string): SessionInsert {
  return {
    id: record.id,
    user_id: userId,
    mode: record.mode,
    level: record.level,
    kind: record.kind,
    seed: record.seed,
    question_count: record.questionCount,
    started_at: record.startedAt,
    ended_at: record.endedAt ?? null,
    correct_count: record.correctCount ?? null,
    accuracy: record.accuracy ?? null,
    median_ms: record.medianMs ?? null,
    best_combo: record.bestCombo ?? null,
    passed: record.passed ?? null,
  };
}

/**
 * Clamps a stored box into range. The column is a smallint with a
 * `check (box between 1 and 5)`, but `LeitnerBox` is a five-member union and
 * TypeScript has no way to know the CHECK exists.
 */
function toBox(value: number): LeitnerBox {
  if (isLeitnerBox(value)) return value;
  return value < 1 ? 1 : 5;
}

function toItemStat(row: ItemStatRow): ItemStat {
  return {
    mode: row.mode,
    itemKey: row.item_key,
    box: toBox(row.box),
    dueAt: row.due_at,
    seen: row.seen,
    correct: row.correct,
    lastSeenAt: row.last_seen_at,
  };
}

function fromItemStat(stat: ItemStat, userId: string): ItemStatInsert {
  return {
    user_id: userId,
    mode: stat.mode,
    item_key: stat.itemKey,
    box: stat.box,
    due_at: stat.dueAt,
    seen: stat.seen,
    correct: stat.correct,
    last_seen_at: stat.lastSeenAt,
  };
}

/**
 * `unlocked_choices` is `jsonb` because that is what the spec specifies, and
 * because TODO.md wants it to become per-level (`{"6": 3}`) rather than a bare
 * count — keeping the json type means that change needs no migration. Today it
 * holds a number, and anything else falls back to the starting two.
 */
function toUnlockedChoices(value: SkillProgressRow['unlocked_choices']): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 2;
}

function toSkillProgress(row: SkillProgressRow): SkillProgress {
  return {
    mode: row.mode,
    level: row.level,
    unlockedChoices: toUnlockedChoices(row.unlocked_choices),
    highestUnlockedLevel: row.highest_unlocked_level,
    masteredLevels: row.mastered_levels,
    choicesUnlockedAt: row.choices_unlocked_at,
    updatedAt: row.updated_at,
  };
}

function fromSkillProgress(progress: SkillProgress, userId: string): SkillProgressInsert {
  return {
    user_id: userId,
    mode: progress.mode,
    level: progress.level,
    unlocked_choices: progress.unlockedChoices,
    highest_unlocked_level: progress.highestUnlockedLevel,
    mastered_levels: [...progress.masteredLevels],
    choices_unlocked_at: progress.choicesUnlockedAt,
    updated_at: progress.updatedAt,
  };
}

// ---------------------------------------------------------------------------
// The store
// ---------------------------------------------------------------------------

export interface SupabaseStoreOptions {
  client: SupabaseBrowserClient;
  /** The signed-in user. Every row this store writes carries it. */
  userId: string;
}

export class SupabaseStore implements DataStore {
  private readonly client: SupabaseBrowserClient;
  readonly userId: string;

  constructor({ client, userId }: SupabaseStoreOptions) {
    this.client = client;
    this.userId = userId;
  }

  // --- skill progress ---

  async getSkillProgress(mode: RecordedModeId): Promise<SkillProgress | null> {
    const { data, error } = await this.client
      .from('skill_progress')
      .select('*')
      .eq('user_id', this.userId)
      .eq('mode', mode)
      .maybeSingle();

    if (error) fail('getSkillProgress', error);
    return data ? toSkillProgress(data) : null;
  }

  async getAllSkillProgress(): Promise<SkillProgress[]> {
    const { data, error } = await this.client
      .from('skill_progress')
      .select('*')
      .eq('user_id', this.userId);

    if (error) fail('getAllSkillProgress', error);
    return (data ?? []).map(toSkillProgress);
  }

  saveSkillProgress(progress: SkillProgress): Promise<void> {
    return this.putSkillProgress([progress]);
  }

  /** Bulk upsert, for the merge and for queue replay. Last write wins. */
  async putSkillProgress(all: readonly SkillProgress[]): Promise<void> {
    if (all.length === 0) return;

    const { error } = await this.client.from('skill_progress').upsert(
      all.map((progress) => fromSkillProgress(progress, this.userId)),
      { onConflict: 'user_id,mode' },
    );

    if (error) fail('putSkillProgress', error);
  }

  // --- sessions ---

  async startSession(session: NewSession): Promise<SessionRecord> {
    const record: SessionRecord = {
      ...session,
      id: newRecordId(),
      startedAt: new Date().toISOString(),
    };
    await this.putSessions([record]);
    return record;
  }

  /**
   * Insert complete session records, leaving any that already exist alone.
   *
   * `ignoreDuplicates` rather than a merge: a replayed `startSession` carries
   * no outcome, so merging it would blank the `ended_at`, `accuracy` and
   * `passed` of a session that has since been finished.
   */
  async putSessions(records: readonly SessionRecord[]): Promise<void> {
    if (records.length === 0) return;

    const { error } = await this.client.from('sessions').upsert(
      records.map((record) => fromSession(record, this.userId)),
      { onConflict: 'id', ignoreDuplicates: true },
    );

    if (error) fail('putSessions', error);
  }

  /**
   * `endedAt` is a parameter rather than always `now()` so the offline queue
   * can replay a finish with the time the session actually ended, not the time
   * the connection came back. Defaulted, so the interface is unchanged.
   */
  async finishSession(
    sessionId: string,
    outcome: SessionOutcome,
    endedAt: string = new Date().toISOString(),
  ): Promise<void> {
    const { error } = await this.client
      .from('sessions')
      .update({
        correct_count: outcome.correctCount,
        accuracy: outcome.accuracy,
        median_ms: outcome.medianMs,
        best_combo: outcome.bestCombo,
        passed: outcome.passed ?? null,
        ended_at: endedAt,
      })
      .eq('id', sessionId)
      .eq('user_id', this.userId);

    if (error) fail('finishSession', error);
  }

  async getSession(sessionId: string): Promise<SessionRecord | null> {
    const { data, error } = await this.client
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', this.userId)
      .maybeSingle();

    if (error) fail('getSession', error);
    return data ? toSession(data) : null;
  }

  async listSessions(mode?: RecordedModeId, limit?: number): Promise<SessionRecord[]> {
    let query = this.client
      .from('sessions')
      .select('*')
      .eq('user_id', this.userId)
      .order('started_at', { ascending: false });

    if (mode !== undefined) query = query.eq('mode', mode);
    if (limit !== undefined) query = query.limit(limit);

    const { data, error } = await query;
    if (error) fail('listSessions', error);
    return (data ?? []).map(toSession);
  }

  // --- answers ---

  async recordAnswer(answer: NewAnswer): Promise<AnswerRecord> {
    const record: AnswerRecord = {
      ...answer,
      id: newRecordId(),
      answeredAt: new Date().toISOString(),
    };
    await this.putAnswers([record]);
    return record;
  }

  /**
   * Insert complete answer records, leaving any that already exist alone.
   * Returns **only the rows actually inserted** — `ON CONFLICT DO NOTHING …
   * RETURNING` omits the skipped ones, which is what lets the merge add
   * exactly the right amount to each item's `seen`/`correct` counters however
   * many times it is run.
   */
  async putAnswers(records: readonly AnswerRecord[]): Promise<AnswerRecord[]> {
    if (records.length === 0) return [];

    const { data, error } = await this.client
      .from('answers')
      .upsert(
        records.map((record) => fromAnswer(record, this.userId)),
        // An answer records something that happened. The table has no UPDATE
        // policy at all, so a merging upsert would be refused outright.
        { onConflict: 'id', ignoreDuplicates: true },
      )
      .select();

    if (error) fail('putAnswers', error);
    return (data ?? []).map(toAnswer);
  }

  async getSessionAnswers(sessionId: string): Promise<AnswerRecord[]> {
    const { data, error } = await this.client
      .from('answers')
      .select('*')
      .eq('user_id', this.userId)
      .eq('session_id', sessionId)
      .order('answered_at', { ascending: true });

    if (error) fail('getSessionAnswers', error);
    return (data ?? []).map(toAnswer);
  }

  async getRecentAnswers(query: RecentAnswersQuery): Promise<AnswerRecord[]> {
    let request = this.client
      .from('answers')
      .select('*')
      .eq('user_id', this.userId)
      .eq('mode', query.mode)
      .order('answered_at', { ascending: false });

    if (query.level !== undefined) request = request.eq('level', query.level);
    if (query.since !== undefined) request = request.gte('answered_at', query.since);
    if (query.limit !== undefined) request = request.limit(query.limit);

    const { data, error } = await request;
    if (error) fail('getRecentAnswers', error);
    return (data ?? []).map(toAnswer);
  }

  async listAnswers(query: HistoryQuery): Promise<HistoryAnswer[]> {
    const answers: HistoryAnswer[] = [];
    for (;;) {
      // Oldest first, so an answer recorded between two pages lands after them
      // and can't push a row from one into the other. `id` settles ties.
      let request = this.client
        .from('answers')
        .select('item_key,chosen_id,correct_id,correct,response_ms,answered_at')
        .eq('user_id', this.userId)
        .eq('mode', query.mode)
        .order('answered_at', { ascending: true })
        .order('id', { ascending: true })
        .range(answers.length, answers.length + PAGE_ROWS - 1);
      if (query.since !== undefined) request = request.gte('answered_at', query.since);

      const { data, error } = await request;
      if (error) fail('listAnswers', error);
      const rows = data ?? [];
      for (const row of rows) {
        answers.push({
          itemKey: row.item_key,
          chosenId: row.chosen_id,
          correctId: row.correct_id,
          correct: row.correct,
          responseMs: row.response_ms,
          answeredAt: row.answered_at,
        });
      }
      if (rows.length < PAGE_ROWS) return answers;
    }
  }

  // --- spaced review ---

  async getItemStats(mode: RecordedModeId): Promise<ItemStat[]> {
    const { data, error } = await this.client
      .from('item_stats')
      .select('*')
      .eq('user_id', this.userId)
      .eq('mode', mode);

    if (error) fail('getItemStats', error);
    return (data ?? []).map(toItemStat);
  }

  saveItemStat(stat: ItemStat): Promise<void> {
    return this.putItemStats([stat]);
  }

  /** Bulk upsert, for the merge and for queue replay. Last write wins. */
  async putItemStats(stats: readonly ItemStat[]): Promise<void> {
    if (stats.length === 0) return;

    const { error } = await this.client.from('item_stats').upsert(
      stats.map((stat) => fromItemStat(stat, this.userId)),
      { onConflict: 'user_id,mode,item_key' },
    );

    if (error) fail('putItemStats', error);
  }

  async getDueItemKeys(mode: RecordedModeId, now: Date = new Date()): Promise<string[]> {
    // Filtered server-side so `item_stats_user_mode_due_idx` does the work,
    // then handed to `dueItemKeys` anyway — the ordering rule for a review
    // session lives in lib/learning, and reimplementing it as an ORDER BY here
    // is how it would quietly drift from LocalStore's answer.
    const { data, error } = await this.client
      .from('item_stats')
      .select('*')
      .eq('user_id', this.userId)
      .eq('mode', mode)
      .lte('due_at', now.toISOString());

    if (error) fail('getDueItemKeys', error);
    return dueItemKeys((data ?? []).map(toItemStat), now);
  }

  // --- streak days ---

  recordActiveDay(day: string): Promise<void> {
    return this.putActiveDays([day]);
  }

  /** Bulk insert, for the merge. A day that is already there is left alone. */
  async putActiveDays(days: readonly string[]): Promise<void> {
    if (days.length === 0) return;
    const { error } = await this.client.from('active_days').upsert(
      days.map((day) => ({ user_id: this.userId, day })),
      { onConflict: 'user_id,day', ignoreDuplicates: true },
    );
    if (error) fail('putActiveDays', error);
  }

  async listActiveDays(): Promise<string[]> {
    // PostgREST returns at most 1000 rows. Newest first, so what a very long
    // history loses is its start.
    const { data, error } = await this.client
      .from('active_days')
      .select('day')
      .eq('user_id', this.userId)
      .order('day', { ascending: false });
    if (error) fail('listActiveDays', error);
    return (data ?? []).map((row) => row.day);
  }

  // --- teardown ---

  /**
   * Deletes this user's training data, keeping the account.
   *
   * Settings offers two different things and they must not be confused:
   * "delete my progress" is this, and "delete my account" is the
   * `delete_account()` RPC, which removes the auth user and cascades
   * everything. Answers are deleted before sessions even though the foreign
   * key would cascade them, so that a failure part-way through cannot leave
   * answers behind a session that is already gone.
   */
  async clear(): Promise<void> {
    const tables = ['answers', 'sessions', 'item_stats', 'skill_progress', 'active_days'] as const;

    for (const table of tables) {
      const { error } = await this.client.from(table).delete().eq('user_id', this.userId);
      if (error) fail(`clear(${table})`, error);
    }
  }

  // -------------------------------------------------------------------------
  // Beyond DataStore: the profile
  //
  // `DataStore` is about training records, and a profile is not one — it has no
  // LocalStore counterpart, because a signed-out user does not have a profile.
  // So these live here rather than widening an interface both stores share.
  // -------------------------------------------------------------------------

  async getProfileRow(): Promise<ProfileRow | null> {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', this.userId)
      .maybeSingle();

    if (error) fail('getProfileRow', error);
    return data;
  }

  /** `Json`, not `Record<string, unknown>`: the column is jsonb and the
   *  generated types are strict about what can go in it. */
  async saveProfileSettings(settings: Json): Promise<void> {
    const { error } = await this.client.from('profiles').update({ settings }).eq('id', this.userId);

    if (error) fail('saveProfileSettings', error);
  }
}

/** Narrowing helper, for callers holding only a `DataStore`. */
export function isSupabaseStore(store: DataStore): store is SupabaseStore {
  return store instanceof SupabaseStore;
}
