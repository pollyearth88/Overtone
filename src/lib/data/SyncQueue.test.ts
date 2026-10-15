/**
 * The offline queue, against a fake `idb-keyval`.
 *
 * What is under test is the queue's own behaviour — FIFO order, per-user
 * isolation, the serialised read-modify-write, the cap — not IndexedDB. jsdom
 * does not have IndexedDB anyway, and these tests run in the `logic` project.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
  // The real `createStore` returns an opaque handle that `get`/`set` take as a
  // second argument. The fake ignores it: there is only one fake store, and
  // what matters for these tests is that the queue asks for its own rather
  // than the default one — which is asserted separately below.
  createStore: vi.fn((dbName: string, storeName: string) => ({ dbName, storeName })),
  get: vi.fn(async (key: string) => kv.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    kv.set(key, JSON.parse(JSON.stringify(value)));
  }),
  del: vi.fn(async (key: string) => void kv.delete(key)),
}));

const idb = await import('idb-keyval');
const {
  MAX_QUEUE_ENTRIES,
  clearQueue,
  dropQueue,
  enqueue,
  noteAttempt,
  queueLength,
  readQueue,
  removeEntries,
} = await import('./SyncQueue');

/**
 * `createStore` runs once at import, and `beforeEach` clears the mock's call
 * record — so the arguments have to be captured here, at module scope, before
 * any test has had a chance to wipe them.
 */
const createStoreCalls = vi.mocked(idb.createStore).mock.calls.map((call) => [...call]);

const ALICE = 'alice-id';
const BOB = 'bob-id';

function answerOp(id: string) {
  return {
    kind: 'putAnswer' as const,
    record: {
      id,
      sessionId: 'session-1',
      mode: 'scaleDegrees' as const,
      level: 4,
      itemKey: 'degree:3',
      chosenId: '3',
      correctId: '3',
      correct: true,
      responseMs: 1200,
      instrument: 'piano' as const,
      octave: 4,
      keyId: 'C-major',
      answeredAt: '2026-10-13T12:00:00.000Z',
    },
  };
}

beforeEach(() => {
  kv.clear();
  vi.clearAllMocks();
});

describe('its own database', () => {
  /**
   * This is the one that matters most and is easiest to regress.
   * `LocalStore.clear()` calls idb-keyval's `clear()`, which empties the whole
   * *default* database. If the queue shared it, "reset my progress" — or
   * anything else calling clear() — would silently discard unsynced answers.
   */
  it('does not live in the default key/value store', () => {
    expect(createStoreCalls).toContainEqual(['overtone-sync', 'queue']);
  });
});

describe('enqueue', () => {
  it('starts empty', async () => {
    expect(await readQueue(ALICE)).toEqual([]);
    expect(await queueLength(ALICE)).toBe(0);
  });

  it('appends in order with increasing sequence numbers', async () => {
    await enqueue(ALICE, answerOp('a'));
    await enqueue(ALICE, answerOp('b'));
    await enqueue(ALICE, answerOp('c'));

    const entries = await readQueue(ALICE);
    expect(entries.map((entry) => entry.seq)).toEqual([1, 2, 3]);
    expect(
      entries.map((entry) => (entry.operation as ReturnType<typeof answerOp>).record.id),
    ).toEqual(['a', 'b', 'c']);
  });

  it('records when it was queued and a zero attempt count', async () => {
    const entry = await enqueue(ALICE, answerOp('a'));
    expect(entry.attempts).toBe(0);
    expect(Date.parse(entry.queuedAt)).not.toBeNaN();
  });

  /**
   * Replay order is not cosmetic. A `putSession` has to land before the
   * answers that reference it, or both the foreign key and the insert policy's
   * EXISTS clause reject them.
   */
  it('keeps session-before-answer order', async () => {
    await enqueue(ALICE, {
      kind: 'putSession',
      record: {
        id: 'session-1',
        mode: 'scaleDegrees',
        level: 4,
        kind: 'practice',
        seed: 's1',
        questionCount: 20,
        startedAt: '2026-10-13T11:59:00.000Z',
      },
    });
    await enqueue(ALICE, answerOp('a'));

    const kinds = (await readQueue(ALICE)).map((entry) => entry.operation.kind);
    expect(kinds).toEqual(['putSession', 'putAnswer']);
  });

  it('survives concurrent enqueues without losing any', async () => {
    // The read-modify-write race the serialising chain exists for: a drill
    // answers fast enough that two writes really can overlap.
    await Promise.all(
      Array.from({ length: 25 }, (_unused, index) => enqueue(ALICE, answerOp(`a${index}`))),
    );

    const entries = await readQueue(ALICE);
    expect(entries).toHaveLength(25);
    expect(new Set(entries.map((entry) => entry.seq)).size).toBe(25);
  });

  it('drops the oldest entries past the cap', async () => {
    // Seeded directly rather than by 2000 `enqueue` calls. Every enqueue is a
    // read-modify-write of the whole array, so doing it the long way is
    // quadratic and takes longer than the test timeout — and it would be
    // testing the fake's JSON round-trip, not the cap.
    kv.set(`overtone:syncQueue:${ALICE}`, {
      nextSeq: MAX_QUEUE_ENTRIES + 1,
      entries: Array.from({ length: MAX_QUEUE_ENTRIES }, (_unused, index) => ({
        seq: index + 1,
        queuedAt: '2026-10-13T12:00:00.000Z',
        attempts: 0,
        operation: answerOp(`seeded-${index}`),
      })),
    });

    await enqueue(ALICE, answerOp('newest-1'));
    await enqueue(ALICE, answerOp('newest-2'));

    const entries = await readQueue(ALICE);
    expect(entries).toHaveLength(MAX_QUEUE_ENTRIES);

    // The newest survive and the oldest two are gone. That is the right end to
    // lose: the adaptive window only looks back twenty answers, and progress
    // and review state are re-sent in full by every later write rather than
    // accumulated.
    expect(entries[entries.length - 1]?.seq).toBe(MAX_QUEUE_ENTRIES + 2);
    expect(entries[0]?.seq).toBe(3);
  });
});

describe('per-user isolation', () => {
  /**
   * Two accounts on one browser must not inherit each other's pending writes —
   * they would be written under whoever signed in last.
   */
  it('keeps each queue separate', async () => {
    await enqueue(ALICE, answerOp('alice-1'));
    await enqueue(BOB, answerOp('bob-1'));
    await enqueue(BOB, answerOp('bob-2'));

    expect(await queueLength(ALICE)).toBe(1);
    expect(await queueLength(BOB)).toBe(2);
  });

  it('numbers each queue independently', async () => {
    await enqueue(ALICE, answerOp('alice-1'));
    const bobFirst = await enqueue(BOB, answerOp('bob-1'));
    expect(bobFirst.seq).toBe(1);
  });

  it('clearing one leaves the other alone', async () => {
    await enqueue(ALICE, answerOp('alice-1'));
    await enqueue(BOB, answerOp('bob-1'));

    await clearQueue(ALICE);

    expect(await queueLength(ALICE)).toBe(0);
    expect(await queueLength(BOB)).toBe(1);
  });
});

describe('removeEntries', () => {
  it('removes exactly the sequence numbers given', async () => {
    await enqueue(ALICE, answerOp('a'));
    await enqueue(ALICE, answerOp('b'));
    await enqueue(ALICE, answerOp('c'));

    await removeEntries(ALICE, [1, 3]);

    expect((await readQueue(ALICE)).map((entry) => entry.seq)).toEqual([2]);
  });

  it('is a no-op for an empty list', async () => {
    await enqueue(ALICE, answerOp('a'));
    await removeEntries(ALICE, []);
    expect(await queueLength(ALICE)).toBe(1);
  });

  it('ignores sequence numbers that are not there', async () => {
    await enqueue(ALICE, answerOp('a'));
    await removeEntries(ALICE, [99]);
    expect(await queueLength(ALICE)).toBe(1);
  });

  it('does not reuse a sequence number after a removal', async () => {
    // Reuse would make `removeEntries` ambiguous: a flush could delete an
    // entry it never managed to send.
    await enqueue(ALICE, answerOp('a'));
    await removeEntries(ALICE, [1]);
    const next = await enqueue(ALICE, answerOp('b'));
    expect(next.seq).toBe(2);
  });
});

describe('noteAttempt', () => {
  it('counts attempts on one entry only', async () => {
    await enqueue(ALICE, answerOp('a'));
    await enqueue(ALICE, answerOp('b'));

    await noteAttempt(ALICE, 1);
    await noteAttempt(ALICE, 1);

    const entries = await readQueue(ALICE);
    expect(entries.find((entry) => entry.seq === 1)?.attempts).toBe(2);
    expect(entries.find((entry) => entry.seq === 2)?.attempts).toBe(0);
  });
});

describe('dropQueue', () => {
  it('removes the whole key, for a deleted account', async () => {
    await enqueue(ALICE, answerOp('a'));
    await dropQueue(ALICE);

    expect(idb.del).toHaveBeenCalled();
    expect(await queueLength(ALICE)).toBe(0);
  });
});
