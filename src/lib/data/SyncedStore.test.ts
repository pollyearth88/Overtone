/**
 * The offline path: what happens to an answer given with no network, and what
 * happens when the network comes back.
 *
 * The remote is a fake `SupabaseStore` with a switch on it. That is the only
 * way to test this honestly — the behaviour under test is entirely about which
 * kind of failure came back, and a real client cannot be made to fail on
 * demand in two distinguishable ways.
 *
 * The distinction being tested throughout:
 *
 *   * a thrown `TypeError` is what `fetch` does when it cannot reach the
 *     server — queue it, and fall back to the mirror on reads;
 *   * a `SupabaseStoreError` is the server refusing — rethrow, because
 *     retrying forever is worse than surfacing it.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PostgrestError } from '@supabase/supabase-js';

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
const { SupabaseStoreError } = await import('./SupabaseStore');
const { SyncedStore } = await import('./SyncedStore');
const { queueLength, readQueue } = await import('./SyncQueue');

// Type-only: the fake below is cast to it, but the class itself is never
// constructed here.
import type { SupabaseStore } from './SupabaseStore';

import type { AnswerRecord, ItemStat, NewAnswer, SessionRecord, SkillProgress } from './types';

const USER = 'user-1';

/** What `fetch` throws when there is no network. */
function transportFailure(): Error {
  return new TypeError('Failed to fetch');
}

/** What the server returns when it refuses. */
function rejection(): Error {
  return new SupabaseStoreError('putAnswers', {
    message: 'new row violates row-level security policy',
    code: '42501',
    details: '',
    hint: '',
    name: 'PostgrestError',
  } as PostgrestError);
}

type Mode = 'online' | 'offline' | 'refusing';

/**
 * A stand-in for `SupabaseStore` that records what it was asked to do and can
 * be put into any of the three states above.
 */
function fakeRemote() {
  const state = {
    mode: 'online' as Mode,
    answers: [] as AnswerRecord[],
    sessions: [] as SessionRecord[],
    itemStats: [] as ItemStat[],
    progress: [] as SkillProgress[],
    activeDays: [] as string[],
    calls: [] as string[],
  };

  const guard = (name: string) => {
    state.calls.push(name);
    if (state.mode === 'offline') throw transportFailure();
    if (state.mode === 'refusing') throw rejection();
  };

  const remote = {
    userId: USER,

    async putAnswers(records: readonly AnswerRecord[]) {
      guard('putAnswers');
      const fresh = records.filter(
        (record) => !state.answers.some((existing) => existing.id === record.id),
      );
      state.answers.push(...fresh);
      return fresh;
    },
    async putSessions(records: readonly SessionRecord[]) {
      guard('putSessions');
      for (const record of records) {
        if (!state.sessions.some((existing) => existing.id === record.id)) {
          state.sessions.push(record);
        }
      }
    },
    async finishSession(sessionId: string, outcome: Record<string, unknown>, endedAt: string) {
      guard('finishSession');
      state.sessions = state.sessions.map((session) =>
        session.id === sessionId ? { ...session, ...outcome, endedAt } : session,
      );
    },
    async putItemStats(stats: readonly ItemStat[]) {
      guard('putItemStats');
      for (const stat of stats) {
        state.itemStats = [
          ...state.itemStats.filter((existing) => existing.itemKey !== stat.itemKey),
          stat,
        ];
      }
    },
    async saveItemStat(stat: ItemStat) {
      return remote.putItemStats([stat]);
    },
    async putSkillProgress(all: readonly SkillProgress[]) {
      guard('putSkillProgress');
      for (const progress of all) {
        state.progress = [
          ...state.progress.filter((existing) => existing.mode !== progress.mode),
          progress,
        ];
      }
    },
    async saveSkillProgress(progress: SkillProgress) {
      return remote.putSkillProgress([progress]);
    },

    async getRecentAnswers() {
      guard('getRecentAnswers');
      return [...state.answers].reverse();
    },
    async listAnswers() {
      guard('listAnswers');
      return [...state.answers];
    },
    async getSkillProgress(mode: string) {
      guard('getSkillProgress');
      return state.progress.find((progress) => progress.mode === mode) ?? null;
    },
    async getAllSkillProgress() {
      guard('getAllSkillProgress');
      return state.progress;
    },
    async getItemStats() {
      guard('getItemStats');
      return state.itemStats;
    },
    async getDueItemKeys() {
      guard('getDueItemKeys');
      return state.itemStats.map((stat) => stat.itemKey);
    },
    async getSession(id: string) {
      guard('getSession');
      return state.sessions.find((session) => session.id === id) ?? null;
    },
    async listSessions() {
      guard('listSessions');
      return state.sessions;
    },
    async getSessionAnswers(sessionId: string) {
      guard('getSessionAnswers');
      return state.answers.filter((answerRecord) => answerRecord.sessionId === sessionId);
    },
    async recordActiveDay(day: string) {
      guard('recordActiveDay');
      if (!state.activeDays.includes(day)) state.activeDays.push(day);
    },
    async listActiveDays() {
      guard('listActiveDays');
      return [...state.activeDays];
    },
    async clear() {
      guard('clear');
      state.answers = [];
      state.sessions = [];
      state.itemStats = [];
      state.progress = [];
    },
  };

  return { remote: remote as unknown as SupabaseStore, state };
}

function answer(sessionId: string, overrides: Partial<NewAnswer> = {}): NewAnswer {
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

const NEW_SESSION = {
  mode: 'scaleDegrees',
  level: 4,
  kind: 'practice',
  seed: 's1',
  questionCount: 20,
} as const;

/** `navigator.onLine` is consulted before even trying; keep it honest. */
function setOnLine(value: boolean) {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: value },
    configurable: true,
    writable: true,
  });
}

function build() {
  const { remote, state } = fakeRemote();
  const local = new LocalStore();
  const store = new SyncedStore({ remote, local });
  return { store, local, state };
}

beforeEach(() => {
  kv.clear();
  setOnLine(true);
  vi.restoreAllMocks();
});

describe('while online', () => {
  it('writes an answer to both the server and the mirror', async () => {
    const { store, local, state } = build();
    const session = await store.startSession(NEW_SESSION);

    const record = await store.recordAnswer(answer(session.id));

    expect(state.answers.map((a) => a.id)).toEqual([record.id]);
    expect((await local.getSessionAnswers(session.id)).map((a) => a.id)).toEqual([record.id]);
    expect(await queueLength(USER)).toBe(0);
  });

  /**
   * The mirror is only useful as a fallback if it holds the *same* session the
   * server does. If each store minted its own id, the answers would reference
   * an id the server had never seen.
   */
  it('gives the server and the mirror the same session id', async () => {
    const { store, local, state } = build();
    const session = await store.startSession(NEW_SESSION);

    expect(state.sessions.map((s) => s.id)).toEqual([session.id]);
    expect((await local.getSession(session.id))?.id).toBe(session.id);
  });

  it('reads from the server', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));

    state.calls.length = 0;
    await store.getRecentAnswers({ mode: 'scaleDegrees' });
    expect(state.calls).toContain('getRecentAnswers');
  });
});

describe('while offline', () => {
  it('queues an answer and still records it locally', async () => {
    const { store, local, state } = build();
    const session = await store.startSession(NEW_SESSION);

    state.mode = 'offline';
    const record = await store.recordAnswer(answer(session.id));

    // Nothing reached the server…
    expect(state.answers).toHaveLength(0);
    // …but the answer is not lost, and the drill can carry on.
    expect((await local.getSessionAnswers(session.id)).map((a) => a.id)).toEqual([record.id]);
    expect(await queueLength(USER)).toBe(1);
  });

  it('does not throw at the caller', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    await expect(store.startSession(NEW_SESSION)).resolves.toMatchObject({ level: 4 });
  });

  it('skips the request entirely when navigator says it is offline', async () => {
    const { store, state } = build();
    setOnLine(false);

    await store.startSession(NEW_SESSION);

    expect(state.calls).toHaveLength(0);
    expect(await queueLength(USER)).toBe(1);
  });

  it('falls back to the mirror for reads', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));

    state.mode = 'offline';
    expect(await store.getRecentAnswers({ mode: 'scaleDegrees' })).toHaveLength(1);
  });

  /**
   * The adaptive rule runs on every answer. While writes are queued the server
   * has not seen the last few, so asking it would hand the window a short
   * count — and could unlock a choice off the back of answers it cannot see.
   */
  it('reads the mirror, not the server, while anything is pending', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);

    state.mode = 'offline';
    await store.recordAnswer(answer(session.id));

    state.mode = 'online';
    state.calls.length = 0;
    const recent = await store.getRecentAnswers({ mode: 'scaleDegrees' });

    expect(state.calls).not.toContain('getRecentAnswers');
    expect(recent).toHaveLength(1);
  });
});

describe('flush', () => {
  it('replays everything once the network returns', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id, { itemKey: 'degree:3' }));
    await store.recordAnswer(answer(session.id, { itemKey: 'degree:5' }));
    await store.finishSession(session.id, {
      correctCount: 2,
      accuracy: 1,
      medianMs: 1200,
      bestCombo: 2,
    });

    expect(await queueLength(USER)).toBe(4);

    state.mode = 'online';
    await store.flush();

    expect(await queueLength(USER)).toBe(0);
    expect(state.sessions).toHaveLength(1);
    expect(state.answers).toHaveLength(2);
    expect(state.sessions[0]?.accuracy).toBe(1);
  });

  it('replays the session before its answers', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));

    state.mode = 'online';
    state.calls.length = 0;
    await store.flush();

    expect(state.calls.indexOf('putSessions')).toBeLessThan(state.calls.indexOf('putAnswers'));
  });

  /**
   * The answer keeps the time the user gave it, not the time the connection
   * came back — otherwise an offline session would land with every answer
   * stamped identically, and the stats would be nonsense.
   */
  it('preserves the original timestamps', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    const record = await store.recordAnswer(answer(session.id));
    await store.finishSession(session.id, {
      correctCount: 1,
      accuracy: 1,
      medianMs: 1200,
      bestCombo: 1,
    });

    const queued = (await readQueue(USER)).find(
      (entry) => entry.operation.kind === 'finishSession',
    );
    const queuedEndedAt =
      queued?.operation.kind === 'finishSession' ? queued.operation.endedAt : undefined;

    // Long enough that a `now()` taken at flush time would differ.
    await new Promise((resolve) => setTimeout(resolve, 5));
    state.mode = 'online';
    await store.flush();

    expect(state.answers[0]?.answeredAt).toBe(record.answeredAt);
    expect(state.sessions[0]?.startedAt).toBe(session.startedAt);
    expect(state.sessions[0]?.endedAt).toBe(queuedEndedAt);
  });

  it('is idempotent — flushing twice does not duplicate anything', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));

    state.mode = 'online';
    await store.flush();
    await store.flush();

    expect(state.answers).toHaveLength(1);
    expect(state.sessions).toHaveLength(1);
  });

  it('stops at a transport failure and keeps the rest in order', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));

    // Still offline: nothing should land, and nothing should be dropped.
    await store.flush();

    expect(state.sessions).toHaveLength(0);
    expect(await queueLength(USER)).toBe(2);
    expect((await readQueue(USER)).map((entry) => entry.operation.kind)).toEqual([
      'putSession',
      'putAnswer',
    ]);
  });

  it('does nothing when the queue is empty', async () => {
    const { store, state } = build();
    await store.flush();
    expect(state.calls).toHaveLength(0);
  });

  it('reports pending work through its status', async () => {
    const { store, state } = build();
    state.mode = 'offline';

    await store.startSession(NEW_SESSION);
    expect(store.status()).toMatchObject({ pending: 1, offline: true });

    state.mode = 'online';
    await store.flush();

    expect(store.status()).toMatchObject({ pending: 0, offline: false });
    expect(store.status().lastSyncedAt).not.toBeNull();
  });

  it('notifies subscribers', async () => {
    const { store, state } = build();
    const seen: number[] = [];
    store.subscribe((status) => seen.push(status.pending));

    state.mode = 'offline';
    await store.startSession(NEW_SESSION);

    expect(seen).toContain(1);
  });
});

describe('a device that has only looked', () => {
  const server: SkillProgress = {
    mode: 'chords',
    level: 4,
    unlockedChoices: 6,
    highestUnlockedLevel: 4,
    masteredLevels: [1, 2, 3],
    choicesUnlockedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const stat: ItemStat = {
    mode: 'chords',
    itemKey: 'chords:maj',
    box: 4,
    dueAt: '2027-01-05T00:00:00.000Z',
    seen: 40,
    correct: 36,
    lastSeenAt: '2026-12-01T00:00:00.000Z',
  };

  it('knows the account’s levels and review items once offline', async () => {
    const { store, state } = build();
    state.progress = [server];
    state.itemStats = [stat];
    await store.getSkillProgress('chords');
    await store.getItemStats('chords');
    setOnLine(false);
    expect(await store.getSkillProgress('chords')).toEqual(server);
    expect(await store.getItemStats('chords')).toEqual([stat]);
  });

  it('can’t take levels away from the account, even if it never looked', async () => {
    const { store, state } = build();
    state.progress = [server];
    state.itemStats = [stat];
    setOnLine(false);
    const later = '2026-12-30T00:00:00.000Z';
    await store.saveSkillProgress({
      ...server,
      level: 1,
      unlockedChoices: 2,
      highestUnlockedLevel: 1,
      masteredLevels: [],
      updatedAt: later,
    });
    await store.saveItemStat({ ...stat, box: 1, seen: 1, correct: 0, lastSeenAt: later });
    setOnLine(true);
    await store.flush();
    expect(state.progress).toMatchObject([
      { level: 1, highestUnlockedLevel: 4, masteredLevels: [1, 2, 3] },
    ]);
    expect(state.itemStats).toMatchObject([{ box: 1, seen: 40, correct: 36 }]);
  });

  it('doesn’t let an old server copy overwrite practice still waiting to go', async () => {
    const { store, local, state } = build();
    state.progress = [server];
    setOnLine(false);
    await store.saveSkillProgress({ ...server, level: 5, updatedAt: '2026-12-30T00:00:00.000Z' });
    setOnLine(true);
    expect((await store.getSkillProgress('chords'))?.level).toBe(5);
    expect((await local.getSkillProgress('chords'))?.level).toBe(5);
  });
});

describe('while the session can’t be renewed', () => {
  it('queues without sending, spends no attempts, and sends once it can', async () => {
    const { remote, state } = fakeRemote();
    let authorised = false;
    const store = new SyncedStore({
      remote,
      local: new LocalStore(),
      authorised: async () => authorised,
    });
    for (let i = 0; i < 6; i += 1) {
      await store.recordActiveDay(`2026-12-0${i + 1}`);
      await store.flush();
    }
    expect(state.calls).toEqual([]);
    const waiting = await readQueue(USER);
    expect(waiting).toHaveLength(6);
    expect(waiting.every((entry) => entry.attempts === 0)).toBe(true);

    // Nothing announces that the session is good again, so it has to look.
    vi.useFakeTimers();
    try {
      vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
      vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {} });
      store.start();
      await vi.advanceTimersByTimeAsync(1000);
      expect(state.calls).toEqual([]);
      authorised = true;
      await vi.advanceTimersByTimeAsync(20_000);
      store.stop();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
    expect(state.activeDays).toHaveLength(6);
    expect(await queueLength(USER)).toBe(0);
  });
});

describe('when the server refuses', () => {
  /**
   * The case the transport/rejection split exists for. A refused write will be
   * refused identically forever, so queueing it would mean retrying until the
   * end of time — and the local copy has already been written, so nothing is
   * lost by surfacing it.
   */
  it('rethrows instead of queueing', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);

    state.mode = 'refusing';

    await expect(store.recordAnswer(answer(session.id))).rejects.toThrow(SupabaseStoreError);
    expect(await queueLength(USER)).toBe(0);
  });

  it('still wrote the answer to the mirror first', async () => {
    const { store, local, state } = build();
    const session = await store.startSession(NEW_SESSION);

    state.mode = 'refusing';
    await store.recordAnswer(answer(session.id)).catch(() => undefined);

    expect(await local.getSessionAnswers(session.id)).toHaveLength(1);
  });

  it('rethrows on a read rather than quietly serving stale data', async () => {
    const { store, state } = build();
    state.mode = 'refusing';

    await expect(store.getSkillProgress('scaleDegrees')).rejects.toThrow(SupabaseStoreError);
  });

  it('gives a queued entry a few attempts before dropping it', async () => {
    const { store, state } = build();
    state.mode = 'offline';
    await store.startSession(NEW_SESSION);

    // A 5xx looks like a rejection but is transient, so one refusal must not
    // discard the entry.
    state.mode = 'refusing';
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await store.flush();

    expect(await queueLength(USER)).toBe(1);
    expect((await readQueue(USER))[0]?.attempts).toBe(1);
    expect(logged).not.toHaveBeenCalled();
  });

  it('eventually gives up, so one poisoned entry cannot block the queue forever', async () => {
    const { store, state } = build();
    state.mode = 'offline';
    await store.startSession(NEW_SESSION);

    state.mode = 'refusing';
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    for (let attempt = 0; attempt < 5; attempt += 1) await store.flush();

    expect(await queueLength(USER)).toBe(0);
    // Discarding a user's answer is logged, never silent.
    expect(logged).toHaveBeenCalled();
  });
});

describe('clear', () => {
  /**
   * Replaying pending writes after a wipe would restore some of exactly what
   * the user asked to delete.
   */
  it('empties the queue before wiping, so nothing is resurrected', async () => {
    const { store, local, state } = build();
    state.mode = 'offline';

    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));
    expect(await queueLength(USER)).toBe(2);

    state.mode = 'online';
    await store.clear();

    expect(await queueLength(USER)).toBe(0);
    expect(state.answers).toHaveLength(0);
    expect(await local.listSessions()).toHaveLength(0);
    expect(store.status().pending).toBe(0);
  });
});

describe('streak days', () => {
  it('keeps a day practised offline and adds it to the days from other devices', async () => {
    const { store, state } = build();
    state.activeDays = ['2026-12-28'];

    state.mode = 'offline';
    await store.recordActiveDay('2026-12-29');
    expect(await store.listActiveDays()).toEqual(['2026-12-29']);

    // Back online but not flushed yet: both show.
    state.mode = 'online';
    expect((await store.listActiveDays()).sort()).toEqual(['2026-12-28', '2026-12-29']);

    await store.flush();
    expect(state.activeDays.sort()).toEqual(['2026-12-28', '2026-12-29']);
    expect(await queueLength(USER)).toBe(0);
  });

  it('does not claim signed-out days the account never merged', async () => {
    const { store, local } = build();
    await local.recordActiveDay('2026-12-01');
    expect(await store.listActiveDays()).toEqual([]);
  });
});

describe('the whole history', () => {
  const query = { mode: 'scaleDegrees' } as const;

  it('comes from the server', async () => {
    const { store, local, state } = build();
    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));
    await local.clear();
    expect(await store.listAnswers(query)).toHaveLength(1);
    expect(state.calls).toContain('listAnswers');
  });

  it('comes from the mirror when the server can’t be reached', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);
    await store.recordAnswer(answer(session.id));
    state.mode = 'offline';
    expect(await store.listAnswers(query)).toHaveLength(1);
  });

  it('comes from the mirror while anything is queued', async () => {
    const { store, state } = build();
    const session = await store.startSession(NEW_SESSION);
    state.mode = 'offline';
    await store.recordAnswer(answer(session.id));
    state.mode = 'online';
    expect(await store.listAnswers(query)).toHaveLength(1);
    expect(state.calls).not.toContain('listAnswers');
  });

  it('doesn’t hide a refusal', async () => {
    const { store, state } = build();
    state.mode = 'refusing';
    await expect(store.listAnswers(query)).rejects.toBeInstanceOf(SupabaseStoreError);
  });
});
