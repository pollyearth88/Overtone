/**
 * The chord-flashcard session: grading, the deck, per-mode scores, and what
 * reaches the data layer. Audio and IndexedDB are faked, as in drillStore.test.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const kv = new Map<string, unknown>();

vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => kv.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    kv.set(key, JSON.parse(JSON.stringify(value)));
  }),
  clear: vi.fn(async () => kv.clear()),
}));

const engine = {
  unlock: vi.fn(async () => {}),
  getInstrument: vi.fn(() => 'piano' as const),
  playSequence: vi.fn(async () => {}),
  stopAll: vi.fn(),
};

vi.mock('../audio/ToneAudioEngine', () => ({
  getAudioEngine: () => engine,
  resetAudioEngine: () => {},
}));

const storage = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => void storage.set(key, value),
  removeItem: (key: string) => void storage.delete(key),
});

const { useFlashcardStore } = await import('./flashcardStore');
const { getDataStore, resetDataStore } = await import('../data/activeStore');
const { MISS_RETURN_AFTER } = await import('../modes/chordFlashcards');

/** Background recording is fire-and-forget; let it land. */
async function settle() {
  for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
}

const initial = useFlashcardStore.getState();

beforeEach(async () => {
  await useFlashcardStore.getState().endSession();
  kv.clear();
  storage.clear();
  resetDataStore();
  vi.clearAllMocks();
  useFlashcardStore.setState(initial, true);
});

describe('hydrate', () => {
  it('starts on Major with a card dealt', () => {
    useFlashcardStore.getState().hydrate();
    const state = useFlashcardStore.getState();
    expect(state.mode).toBe('major');
    expect(state.card?.quality).toBe('maj');
    expect(state.phase).toBe('front');
  });

  it('remembers the last mode chosen', () => {
    useFlashcardStore.getState().hydrate();
    useFlashcardStore.getState().setMode('dim-aug');

    useFlashcardStore.setState(initial, true);
    useFlashcardStore.getState().hydrate();
    expect(useFlashcardStore.getState().mode).toBe('dim-aug');
    expect(['dim', 'aug']).toContain(useFlashcardStore.getState().card?.quality);
  });

  it('ignores garbage in storage', () => {
    storage.set('overtone:chord-flashcards', '{not json');
    useFlashcardStore.getState().hydrate();
    expect(useFlashcardStore.getState().mode).toBe('major');
  });
});

describe('grading', () => {
  beforeEach(() => useFlashcardStore.getState().hydrate());

  it('"Got it" scores and deals the next card straight away', () => {
    const first = useFlashcardStore.getState().card?.itemKey;
    useFlashcardStore.getState().gotIt();
    const state = useFlashcardStore.getState();
    expect(state.scores.major).toEqual({ correct: 1, total: 1, streak: 1, best: 1 });
    expect(state.phase).toBe('front');
    expect(state.card?.itemKey).not.toBe(first);
  });

  it('"Missed it" scores, reveals, and holds the card until Next', () => {
    const first = useFlashcardStore.getState().card?.itemKey;
    useFlashcardStore.getState().missedIt();
    let state = useFlashcardStore.getState();
    expect(state.phase).toBe('missed');
    expect(state.card?.itemKey).toBe(first);
    expect(state.scores.major).toEqual({ correct: 0, total: 1, streak: 0, best: 0 });

    // Grading again is a no-op until moving on.
    state.gotIt();
    state.missedIt();
    expect(useFlashcardStore.getState().scores.major?.total).toBe(1);

    state.nextCard();
    state = useFlashcardStore.getState();
    expect(state.phase).toBe('front');
    expect(state.card?.itemKey).not.toBe(first);
  });

  it('brings the missed card back three cards later', () => {
    const missed = useFlashcardStore.getState().card?.itemKey;
    useFlashcardStore.getState().missedIt();
    useFlashcardStore.getState().nextCard();

    const seen: (string | undefined)[] = [useFlashcardStore.getState().card?.itemKey];
    for (let i = 1; i < MISS_RETURN_AFTER; i += 1) {
      useFlashcardStore.getState().gotIt();
      seen.push(useFlashcardStore.getState().card?.itemKey);
    }
    expect(seen.slice(0, -1)).not.toContain(missed);
    expect(seen.at(-1)).toBe(missed);
  });

  it('"Show answer" reveals without grading, and grading still works after', () => {
    useFlashcardStore.getState().showAnswer();
    expect(useFlashcardStore.getState().phase).toBe('revealed');
    expect(useFlashcardStore.getState().scores.major).toBeUndefined();

    useFlashcardStore.getState().gotIt();
    expect(useFlashcardStore.getState().scores.major?.correct).toBe(1);
  });

  it('keeps scores per mode, and Reset score clears only the current one', () => {
    useFlashcardStore.getState().gotIt();
    useFlashcardStore.getState().setMode('minor');
    useFlashcardStore.getState().gotIt();
    useFlashcardStore.getState().gotIt();

    expect(useFlashcardStore.getState().scores.major?.total).toBe(1);
    expect(useFlashcardStore.getState().scores.minor?.total).toBe(2);

    useFlashcardStore.getState().resetScore();
    expect(useFlashcardStore.getState().scores.minor?.total).toBe(0);
    expect(useFlashcardStore.getState().scores.major?.total).toBe(1);
  });

  it('changing mode rebuilds the deck from that mode', () => {
    useFlashcardStore.getState().setMode('augmented');
    for (let i = 0; i < 30; i += 1) {
      expect(useFlashcardStore.getState().card?.quality).toBe('aug');
      useFlashcardStore.getState().gotIt();
    }
    expect(useFlashcardStore.getState().deck?.itemKeys).toHaveLength(12);
  });
});

describe('recording', () => {
  beforeEach(() => useFlashcardStore.getState().hydrate());

  it('stores each grade as an answer in one chord-flashcards practice session', async () => {
    const first = useFlashcardStore.getState().card;
    useFlashcardStore.getState().gotIt();
    useFlashcardStore.getState().missedIt();
    await settle();

    const sessions = await getDataStore().listSessions('chord-flashcards');
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ mode: 'chord-flashcards', kind: 'practice', level: 1 });

    const answers = await getDataStore().getSessionAnswers(sessions[0]?.id ?? '');
    expect(answers).toHaveLength(2);
    const [got, missed] = [...answers].sort((a, b) => a.answeredAt.localeCompare(b.answeredAt));
    expect(got).toMatchObject({
      mode: 'chord-flashcards',
      itemKey: first?.itemKey,
      correct: true,
      instrument: 'piano',
    });
    expect(got?.itemKey).toMatch(/^maj:[A-G](b|#)?$/);
    expect(missed?.correct).toBe(false);
  });

  it('does not create a session for just looking', async () => {
    useFlashcardStore.getState().showAnswer();
    await useFlashcardStore.getState().endSession();
    expect(await getDataStore().listSessions('chord-flashcards')).toHaveLength(0);
  });

  it('closes the session on mode change with the right totals', async () => {
    useFlashcardStore.getState().gotIt();
    useFlashcardStore.getState().gotIt();
    useFlashcardStore.getState().missedIt();
    await settle();
    useFlashcardStore.getState().setMode('all');
    await settle();

    const [session] = await getDataStore().listSessions('chord-flashcards');
    expect(session).toMatchObject({ correctCount: 2, bestCombo: 2 });
    expect(session?.accuracy).toBeCloseTo(2 / 3);
    expect(session?.endedAt).toBeDefined();

    useFlashcardStore.getState().gotIt();
    await settle();
    const sessions = await getDataStore().listSessions('chord-flashcards');
    expect(sessions).toHaveLength(2);
    expect(sessions.map((s) => s.level).sort()).toEqual([1, 7]);
  });

  it('keeps going when storage fails', async () => {
    const store = getDataStore();
    vi.spyOn(store, 'startSession').mockRejectedValueOnce(new Error('offline and broken'));
    useFlashcardStore.getState().gotIt();
    await settle();
    expect(useFlashcardStore.getState().scores.major?.correct).toBe(1);
  });
});

describe('hear it', () => {
  it('unlocks audio before awaiting anything, then plays arpeggio + chord', async () => {
    useFlashcardStore.getState().hydrate();
    const playing = useFlashcardStore.getState().hearIt();
    // Synchronously, inside the "tap".
    expect(engine.unlock).toHaveBeenCalledTimes(1);
    expect(engine.playSequence).not.toHaveBeenCalled();
    await playing;
    expect(engine.playSequence).toHaveBeenCalledTimes(1);
    expect(useFlashcardStore.getState().isPlaying).toBe(false);
  });
});
