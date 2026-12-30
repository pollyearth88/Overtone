/**
 * "No data loss, no duplicates."
 *
 * Two halves, tested differently:
 *
 *  * `mergeSkillProgress` and `mergeItemStat` are pure, so they get ordinary
 *    unit tests — and the awkward combinations get them too, because the whole
 *    reason they take records as a *set* rather than field by field is to
 *    avoid inventing a state the user was never in.
 *  * `mergeLocalIntoAccount` is tested against a fake remote, and the headline
 *    test is that running it twice changes nothing the second time. The
 *    counters are running totals, so a non-idempotent merge would inflate
 *    somebody's practice history every time they signed in.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
  createStore: vi.fn((dbName: string, storeName: string) => ({ dbName, storeName })),
  get: vi.fn(async (key: string) => kv.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    kv.set(key, JSON.parse(JSON.stringify(value)));
  }),
  del: vi.fn(async (key: string) => void kv.delete(key)),
  clear: vi.fn(async () => kv.clear()),
}));

const { LocalStore } = await import('./LocalStore');

// Type-only: the fake below is cast to it, but the class is never constructed
// here. `LocalStore` above is real, because the local side of a merge is.
import type { SupabaseStore } from './SupabaseStore';
const {
  deltasFromAnswers,
  isSnapshotEmpty,
  collectLocal,
  mergeItemStat,
  mergeLocalIntoAccount,
  mergeSkillProgress,
  hasUnclaimedPractice,
  markMergeOffered,
  markSignedOut,
} = await import('./merge');

import type { AnswerRecord, ItemStat, NewAnswer, SessionRecord, SkillProgress } from './types';

function progress(overrides: Partial<SkillProgress> = {}): SkillProgress {
  return {
    mode: 'scaleDegrees',
    level: 1,
    unlockedChoices: 2,
    highestUnlockedLevel: 1,
    masteredLevels: [],
    choicesUnlockedAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

function stat(overrides: Partial<ItemStat> = {}): ItemStat {
  return {
    mode: 'scaleDegrees',
    itemKey: 'degree:3',
    box: 1,
    dueAt: '2026-10-01T00:00:00.000Z',
    seen: 0,
    correct: 0,
    lastSeenAt: '2026-10-01T00:00:00.000Z',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// mergeSkillProgress
// ---------------------------------------------------------------------------

describe('mergeSkillProgress', () => {
  it('is symmetric', () => {
    const a = progress({ level: 3, unlockedChoices: 4, highestUnlockedLevel: 3 });
    const b = progress({ level: 5, unlockedChoices: 2, highestUnlockedLevel: 5 });
    expect(mergeSkillProgress(a, b)).toEqual(mergeSkillProgress(b, a));
  });

  it('takes the higher level', () => {
    const merged = mergeSkillProgress(
      progress({ level: 2, highestUnlockedLevel: 2 }),
      progress({ level: 5, highestUnlockedLevel: 5 }),
    );
    expect(merged.level).toBe(5);
  });

  /**
   * The reason the position is taken as a pair. `unlockedChoices` only means
   * anything relative to a particular level, so "level 5 from here, four
   * choices from there" could claim four unlocked answers on a level whose
   * starter set is seven.
   */
  it('takes level and unlockedChoices from the same record', () => {
    const behind = progress({ level: 2, unlockedChoices: 7, highestUnlockedLevel: 2 });
    const ahead = progress({ level: 5, unlockedChoices: 3, highestUnlockedLevel: 5 });

    const merged = mergeSkillProgress(behind, ahead);
    expect(merged.level).toBe(5);
    expect(merged.unlockedChoices).toBe(3);
    expect(merged.choicesUnlockedAt).toBe(ahead.choicesUnlockedAt);
  });

  it('takes the more unlocked choices when the level is the same', () => {
    const merged = mergeSkillProgress(
      progress({ level: 4, unlockedChoices: 3 }),
      progress({ level: 4, unlockedChoices: 6 }),
    );
    expect(merged.unlockedChoices).toBe(6);
  });

  /** Earned things are never undone: passing a test on either device happened. */
  it('keeps the highest unlocked level from either side', () => {
    const merged = mergeSkillProgress(
      progress({ level: 1, highestUnlockedLevel: 6 }),
      progress({ level: 2, highestUnlockedLevel: 2 }),
    );
    expect(merged.highestUnlockedLevel).toBe(6);
  });

  it('unions the mastered levels and sorts them', () => {
    const merged = mergeSkillProgress(
      progress({ masteredLevels: [1, 3], highestUnlockedLevel: 4 }),
      progress({ masteredLevels: [2, 3], highestUnlockedLevel: 4 }),
    );
    expect(merged.masteredLevels).toEqual([1, 2, 3]);
  });

  it('takes the later updatedAt', () => {
    const merged = mergeSkillProgress(
      progress({ updatedAt: '2026-10-01T00:00:00.000Z' }),
      progress({ updatedAt: '2026-10-12T00:00:00.000Z' }),
    );
    expect(merged.updatedAt).toBe('2026-10-12T00:00:00.000Z');
  });

  /**
   * `level` can legitimately exceed `highestUnlockedLevel` — the spec lets any
   * level be opened at any time, and doing so does not earn it. The merge must
   * not "fix" that, and must not produce something the old CHECK constraint
   * would have rejected either.
   */
  it('tolerates a level above the highest earned one', () => {
    const exploring = progress({ level: 7, unlockedChoices: 3, highestUnlockedLevel: 2 });
    const merged = mergeSkillProgress(exploring, progress({ level: 2, highestUnlockedLevel: 2 }));

    expect(merged.level).toBe(7);
    expect(merged.highestUnlockedLevel).toBe(2);
  });

  it('is idempotent against itself', () => {
    const one = progress({ level: 3, unlockedChoices: 4, masteredLevels: [1, 2] });
    const merged = mergeSkillProgress(one, one);
    expect(mergeSkillProgress(merged, merged)).toEqual(merged);
  });
});

// ---------------------------------------------------------------------------
// mergeItemStat
// ---------------------------------------------------------------------------

describe('mergeItemStat', () => {
  it('adds the delta to the remote counters, not the two sides together', () => {
    // Summing would double-count any answer present on both sides.
    const merged = mergeItemStat(stat({ seen: 10, correct: 8 }), stat({ seen: 30, correct: 25 }), {
      seen: 4,
      correct: 3,
    });
    expect(merged.seen).toBe(34);
    expect(merged.correct).toBe(28);
  });

  it('leaves the counters alone when nothing was inserted', () => {
    const merged = mergeItemStat(stat({ seen: 10, correct: 8 }), stat({ seen: 30, correct: 25 }));
    expect(merged.seen).toBe(30);
    expect(merged.correct).toBe(25);
  });

  /**
   * `dueAt` is derived from `box`, so a box from one side with a due date from
   * the other is not a state Leitner can produce.
   */
  it('takes box and dueAt from the more recently seen side, as a pair', () => {
    const older = stat({
      box: 5,
      dueAt: '2026-10-20T00:00:00.000Z',
      lastSeenAt: '2026-10-01T00:00:00.000Z',
    });
    const newer = stat({
      box: 1,
      dueAt: '2026-10-12T00:01:00.000Z',
      lastSeenAt: '2026-10-12T00:00:00.000Z',
    });

    const merged = mergeItemStat(older, newer);
    // The fresher judgement wins even though it is the *lower* box: the user
    // just got this item wrong, and it should come back soon.
    expect(merged.box).toBe(1);
    expect(merged.dueAt).toBe('2026-10-12T00:01:00.000Z');
    expect(merged.lastSeenAt).toBe('2026-10-12T00:00:00.000Z');
  });

  it('prefers the local side on an exact timestamp tie', () => {
    const merged = mergeItemStat(
      stat({ box: 4, lastSeenAt: '2026-10-12T00:00:00.000Z' }),
      stat({ box: 2, lastSeenAt: '2026-10-12T00:00:00.000Z' }),
    );
    expect(merged.box).toBe(4);
  });

  /** The table has `check (correct <= seen)`; a corrupt local record must not
   *  turn the merge into a constraint violation the user sees as a failed sign-in. */
  it('never reports more correct than seen', () => {
    const merged = mergeItemStat(stat(), stat({ seen: 2, correct: 2 }), {
      seen: 1,
      correct: 5,
    });
    expect(merged.correct).toBeLessThanOrEqual(merged.seen);
  });

  it('keeps the mode and item key of the record being written', () => {
    const merged = mergeItemStat(
      stat({ itemKey: 'degree:3' }),
      stat({ itemKey: 'degree:3', mode: 'scaleDegrees' }),
    );
    expect(merged.itemKey).toBe('degree:3');
    expect(merged.mode).toBe('scaleDegrees');
  });
});

// ---------------------------------------------------------------------------
// deltasFromAnswers
// ---------------------------------------------------------------------------

describe('deltasFromAnswers', () => {
  const answer = (itemKey: string, correct: boolean): AnswerRecord => ({
    id: `${itemKey}-${correct}-${Math.random()}`,
    sessionId: 'session-1',
    mode: 'scaleDegrees',
    level: 4,
    itemKey,
    chosenId: '3',
    correctId: '3',
    correct,
    responseMs: 1000,
    instrument: 'piano',
    octave: 4,
    keyId: 'C-major',
    answeredAt: '2026-10-12T00:00:00.000Z',
  });

  it('counts answers per item', () => {
    const deltas = deltasFromAnswers([
      answer('degree:3', true),
      answer('degree:3', false),
      answer('degree:5', true),
    ]);

    expect(deltas.get('scaleDegrees')?.get('degree:3')).toEqual({ seen: 2, correct: 1 });
    expect(deltas.get('scaleDegrees')?.get('degree:5')).toEqual({ seen: 1, correct: 1 });
  });

  it('is empty for no answers', () => {
    expect(deltasFromAnswers([]).size).toBe(0);
  });

  it('separates modes', () => {
    const intervals = { ...answer('P5', true), mode: 'intervals' as const };
    const deltas = deltasFromAnswers([answer('degree:3', true), intervals]);

    expect(deltas.get('scaleDegrees')?.size).toBe(1);
    expect(deltas.get('intervals')?.size).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// The merge itself
// ---------------------------------------------------------------------------

/** A remote that upserts by id and reports only what it actually inserted. */
function fakeRemote() {
  const state = {
    answers: [] as AnswerRecord[],
    sessions: [] as SessionRecord[],
    itemStats: [] as ItemStat[],
    progress: [] as SkillProgress[],
    activeDays: [] as string[],
  };

  const remote = {
    userId: 'user-1',

    async putActiveDays(days: readonly string[]) {
      state.activeDays = [...new Set([...state.activeDays, ...days])];
    },

    async putSessions(records: readonly SessionRecord[]) {
      for (const record of records) {
        if (!state.sessions.some((existing) => existing.id === record.id)) {
          state.sessions.push(record);
        }
      }
    },
    /** `ON CONFLICT DO NOTHING … RETURNING` omits the rows it skipped. */
    async putAnswers(records: readonly AnswerRecord[]) {
      const fresh = records.filter(
        (record) => !state.answers.some((existing) => existing.id === record.id),
      );
      state.answers.push(...fresh);
      return fresh;
    },
    async getItemStats(mode: string) {
      return state.itemStats.filter((item) => item.mode === mode);
    },
    async putItemStats(stats: readonly ItemStat[]) {
      for (const incoming of stats) {
        state.itemStats = [
          ...state.itemStats.filter(
            (existing) =>
              !(existing.mode === incoming.mode && existing.itemKey === incoming.itemKey),
          ),
          incoming,
        ];
      }
    },
    async getAllSkillProgress() {
      return state.progress;
    },
    async putSkillProgress(all: readonly SkillProgress[]) {
      for (const incoming of all) {
        state.progress = [
          ...state.progress.filter((existing) => existing.mode !== incoming.mode),
          incoming,
        ];
      }
    },
  };

  return { remote: remote as unknown as SupabaseStore, state };
}

function newAnswer(sessionId: string, overrides: Partial<NewAnswer> = {}): NewAnswer {
  return {
    sessionId,
    mode: 'scaleDegrees',
    level: 4,
    itemKey: 'degree:3',
    chosenId: '3',
    correctId: '3',
    correct: true,
    responseMs: 1200,
    instrument: 'piano',
    octave: 4,
    keyId: 'C-major',
    ...overrides,
  };
}

/** A device with one session, three answers, review state and progress. */
async function seedLocal(local: InstanceType<typeof LocalStore>) {
  const session = await local.startSession({
    mode: 'scaleDegrees',
    level: 4,
    kind: 'practice',
    seed: 'local-seed',
    questionCount: 20,
  });

  await local.recordAnswer(newAnswer(session.id, { itemKey: 'degree:3', correct: true }));
  await local.recordAnswer(newAnswer(session.id, { itemKey: 'degree:3', correct: false }));
  await local.recordAnswer(newAnswer(session.id, { itemKey: 'degree:5', correct: true }));

  await local.saveItemStat(stat({ itemKey: 'degree:3', box: 2, seen: 2, correct: 1 }));
  await local.saveItemStat(stat({ itemKey: 'degree:5', box: 3, seen: 1, correct: 1 }));
  await local.saveSkillProgress(
    progress({ level: 4, unlockedChoices: 5, highestUnlockedLevel: 4, masteredLevels: [1, 2, 3] }),
  );

  return session;
}

beforeEach(() => {
  kv.clear();
});

describe('collectLocal', () => {
  it('gathers everything on the device', async () => {
    const local = new LocalStore();
    await seedLocal(local);

    const snapshot = await collectLocal(local);
    expect(snapshot.sessions).toHaveLength(1);
    expect(snapshot.answers).toHaveLength(3);
    expect(snapshot.itemStats).toHaveLength(2);
    expect(snapshot.progress).toHaveLength(1);
  });

  /** Answers reference a session, so the session insert has to land first. */
  it('orders answers oldest-first', async () => {
    const local = new LocalStore();
    await seedLocal(local);

    const { answers } = await collectLocal(local);
    const times = answers.map((answerRecord) => answerRecord.answeredAt);
    expect([...times].sort()).toEqual(times);
  });

  it('reports an untouched device as empty', async () => {
    expect(isSnapshotEmpty(await collectLocal(new LocalStore()))).toBe(true);
  });

  it('does not report a used device as empty', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    expect(isSnapshotEmpty(await collectLocal(local))).toBe(false);
  });
});

describe('mergeLocalIntoAccount', () => {
  it('copies a device into an empty account', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote, state } = fakeRemote();

    const summary = await mergeLocalIntoAccount({ local, remote });

    expect(summary.answersMerged).toBe(3);
    expect(state.sessions).toHaveLength(1);
    expect(state.answers).toHaveLength(3);
    expect(state.progress[0]).toMatchObject({ level: 4, masteredLevels: [1, 2, 3] });
    // No remote stat existed, so the local record is the whole truth and its
    // counters already include the answers behind it.
    expect(state.itemStats.find((item) => item.itemKey === 'degree:3')).toMatchObject({
      seen: 2,
      correct: 1,
    });
  });

  /**
   * THE test. The counters are running totals, so a non-idempotent merge would
   * inflate someone's history every time they signed in on the same device.
   */
  it('changes nothing on a second run', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote, state } = fakeRemote();

    await mergeLocalIntoAccount({ local, remote });
    const afterFirst = structuredClone(state);

    const second = await mergeLocalIntoAccount({ local, remote });

    expect(second.answersMerged).toBe(0);
    expect(state.answers).toHaveLength(afterFirst.answers.length);
    expect(state.sessions).toHaveLength(afterFirst.sessions.length);
    expect(state.itemStats).toEqual(afterFirst.itemStats);
    expect(state.progress).toEqual(afterFirst.progress);
  });

  it('is still idempotent on a third run', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote, state } = fakeRemote();

    await mergeLocalIntoAccount({ local, remote });
    await mergeLocalIntoAccount({ local, remote });
    const before = structuredClone(state);
    await mergeLocalIntoAccount({ local, remote });

    expect(state).toEqual(before);
  });

  it('advances the counters by exactly the answers it inserted', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote, state } = fakeRemote();

    // An account that already has practice on this item, from another device.
    await remote.putItemStats([
      stat({
        itemKey: 'degree:3',
        box: 4,
        seen: 20,
        correct: 18,
        lastSeenAt: '2026-10-05T00:00:00.000Z',
      }),
    ]);

    await mergeLocalIntoAccount({ local, remote });

    // Two local answers on degree:3, one of them correct.
    expect(state.itemStats.find((item) => item.itemKey === 'degree:3')).toMatchObject({
      seen: 22,
      correct: 19,
    });
  });

  it('combines progress rather than overwriting it', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote, state } = fakeRemote();

    // The account is further up the ladder, but has mastered a different set.
    await remote.putSkillProgress([
      progress({
        level: 6,
        unlockedChoices: 3,
        highestUnlockedLevel: 6,
        masteredLevels: [1, 2, 3, 4, 5],
        updatedAt: '2026-10-11T00:00:00.000Z',
      }),
    ]);

    await mergeLocalIntoAccount({ local, remote });

    expect(state.progress[0]).toMatchObject({
      level: 6,
      unlockedChoices: 3,
      highestUnlockedLevel: 6,
      masteredLevels: [1, 2, 3, 4, 5],
    });
  });

  it('does nothing to an account when the device is empty', async () => {
    const local = new LocalStore();
    const { remote, state } = fakeRemote();

    await remote.putSkillProgress([progress({ level: 5, highestUnlockedLevel: 5 })]);
    const before = structuredClone(state);

    const summary = await mergeLocalIntoAccount({ local, remote });

    expect(summary.answersMerged).toBe(0);
    expect(state).toEqual(before);
  });

  it('handles an item whose stat exists only on the server', async () => {
    // Possible if local stats were cleared while the answers survived. The
    // counters still need the delta.
    const local = new LocalStore();
    const session = await local.startSession({
      mode: 'scaleDegrees',
      level: 4,
      kind: 'practice',
      seed: 'local-seed',
      questionCount: 20,
    });
    await local.recordAnswer(newAnswer(session.id, { itemKey: 'degree:7', correct: true }));
    await local.saveItemStat(stat({ itemKey: 'degree:3', seen: 1, correct: 1 }));

    const { remote, state } = fakeRemote();
    await remote.putItemStats([stat({ itemKey: 'degree:7', seen: 5, correct: 4 })]);

    await mergeLocalIntoAccount({ local, remote });

    expect(state.itemStats.find((item) => item.itemKey === 'degree:7')).toMatchObject({
      seen: 6,
      correct: 5,
    });
  });

  it('leaves the local store intact — it is still the offline mirror', async () => {
    const local = new LocalStore();
    await seedLocal(local);
    const { remote } = fakeRemote();

    await mergeLocalIntoAccount({ local, remote });

    expect(await local.listSessions()).toHaveLength(1);
    expect(await local.getRecentAnswers({ mode: 'scaleDegrees' })).toHaveLength(3);
  });
});

describe('streak days', () => {
  it('are combined with the account’s own, once each', async () => {
    const { remote, state } = fakeRemote();
    state.activeDays = ['2026-12-27', '2026-12-28'];
    const local = new LocalStore();
    await local.recordActiveDay('2026-12-28');
    await local.recordActiveDay('2026-12-29');
    expect(isSnapshotEmpty(await collectLocal(local))).toBe(false);

    await mergeLocalIntoAccount({ local, remote });
    await mergeLocalIntoAccount({ local, remote });
    expect(state.activeDays).toEqual(['2026-12-27', '2026-12-28', '2026-12-29']);
  });
});

describe('hasUnclaimedPractice', () => {
  const stored = new Map<string, string>();
  const snapshot = (startedAt: string) =>
    ({
      sessions: [{ startedAt }],
      answers: [],
      itemStats: [],
      progress: [],
      activeDays: [],
    }) as unknown as Parameters<typeof hasUnclaimedPractice>[1];

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('offers what was practised before the first sign-in', () => {
    expect(hasUnclaimedPractice('me', snapshot('2026-12-01T00:00:00.000Z'))).toBe(true);
  });

  it('never offers people their own synced practice', () => {
    markMergeOffered('me');
    expect(hasUnclaimedPractice('me', snapshot('2099-01-01T00:00:00.000Z'))).toBe(false);
  });

  it('offers what was practised after signing out, and only that', () => {
    markSignedOut('me');
    expect(hasUnclaimedPractice('me', snapshot('2026-01-01T00:00:00.000Z'))).toBe(false);
    expect(hasUnclaimedPractice('me', snapshot('2099-01-01T00:00:00.000Z'))).toBe(true);
  });
});
