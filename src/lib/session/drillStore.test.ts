/**
 * The live session flow: start, answer, advance, finish.
 *
 * The audio engine and IndexedDB are both faked, so what is under test is the
 * sequencing — combo tracking, when progress is written, how a test differs
 * from practice, and that each question is played exactly once.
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

const played: string[] = [];

const engine = {
  unlock: vi.fn(async () => {}),
  isUnlocked: vi.fn(() => true),
  loadInstrument: vi.fn(async () => {}),
  isInstrumentLoaded: vi.fn(() => true),
  setInstrument: vi.fn(),
  getInstrument: vi.fn(() => 'piano' as const),
  playNote: vi.fn(async () => {}),
  playChord: vi.fn(async () => {}),
  playSequence: vi.fn(async (events: { kind: string }[]) => {
    played.push(events.map((event) => event.kind).join('+'));
  }),
  playNoiseBurst: vi.fn(async () => {}),
  stopAll: vi.fn(),
  setVolume: vi.fn(),
  getVolume: vi.fn(() => 0.8),
  dispose: vi.fn(),
};

vi.mock('../audio/ToneAudioEngine', () => ({
  getAudioEngine: () => engine,
  resetAudioEngine: () => {},
}));

const { useDrillStore } = await import('./drillStore');
const { getDataStore } = await import('../data/activeStore');
const { newSkillProgress } = await import('../learning/progress');
const { LEVEL_TEST_QUESTION_COUNT, PRACTICE_QUESTION_COUNT } = await import('../learning/mastery');
const { prepareMixedReview } = await import('../modes/mixedReview');

/** Answers the current question correctly or not, then advances. */
async function answerAll(correct: (index: number) => boolean) {
  for (let guard = 0; guard < 60; guard += 1) {
    const state = useDrillStore.getState();
    if (state.phase === 'summary') break;

    const question = state.questions[state.index];
    if (!question) break;

    const wrong = question.choices.find(
      (choice) => !choice.locked && choice.id !== question.correctChoiceId,
    );
    const choice = correct(state.index)
      ? question.correctChoiceId
      : (wrong?.id ?? question.correctChoiceId);

    await state.answer(choice);

    // Practice waits for the user; a test advances itself.
    if (useDrillStore.getState().phase === 'feedback') {
      await useDrillStore.getState().next();
    }
  }
}

describe('the drill session', () => {
  beforeEach(() => {
    kv.clear();
    played.length = 0;
    vi.clearAllMocks();
    useDrillStore.getState().reset();
  });

  describe('start', () => {
    it('generates a full practice session and begins asking', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const state = useDrillStore.getState();
      expect(state.phase).toBe('asking');
      expect(state.questions).toHaveLength(PRACTICE_QUESTION_COUNT);
      expect(state.index).toBe(0);
      expect(state.sessionId).toBeTruthy();
    });

    it('uses the shorter question count for a level test', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'test', seed: 'fixed' });
      expect(useDrillStore.getState().questions).toHaveLength(LEVEL_TEST_QUESTION_COUNT);
    });

    it('creates progress on first run, at the level asked for', async () => {
      await useDrillStore.getState().start({ level: 3, kind: 'practice', seed: 'fixed' });
      const progress = await getDataStore().getSkillProgress('scaleDegrees');
      expect(progress?.level).toBe(3);
      // Nothing mastered below it, so level 3 opens cold with its starter set:
      // 1, 5 and its first new degree, 6.
      expect(progress?.unlockedChoices).toBe(3);
    });

    it('opens a level cold with 1, 5 and its first new degree', async () => {
      await useDrillStore.getState().start({ level: 4, kind: 'practice', seed: 'fixed' });
      const asked = new Set(
        useDrillStore.getState().questions.map((question) => question.correctChoiceId),
      );
      for (const degree of asked) expect(['1', '5', '7']).toContain(degree);
    });

    it('carries mastered degrees forward instead of restarting at two', async () => {
      // Master level 5, then open level 6: the seven major degrees should come
      // with it, plus b7 — not a reset to 1 vs b2.
      const store = getDataStore();
      const seeded = await store.getSkillProgress('scaleDegrees');
      await store.saveSkillProgress({
        ...(seeded ?? newSkillProgress('scaleDegrees')),
        level: 5,
        masteredLevels: [5],
        highestUnlockedLevel: 6,
      });

      await useDrillStore.getState().start({ level: 6, kind: 'practice', seed: 'fixed' });
      const progress = await store.getSkillProgress('scaleDegrees');
      expect(progress?.unlockedChoices).toBe(8);

      const unlocked = useDrillStore
        .getState()
        .questions[0]!.choices.filter((choice) => !choice.locked)
        .map((choice) => choice.id);
      expect(unlocked).toContain('b7');
      expect(unlocked).not.toContain('b2');
    });

    it('limits practice to unlocked choices but tests to the whole level', async () => {
      await useDrillStore.getState().start({ level: 4, kind: 'practice', seed: 'fixed' });
      const practice = useDrillStore.getState().questions;
      // Cold open at level 4 unlocks three: 1, 5 and the first new degree.
      expect(
        new Set(practice.map((question) => question.correctChoiceId)).size,
      ).toBeLessThanOrEqual(3);

      await useDrillStore.getState().start({ level: 4, kind: 'test', seed: 'fixed' });
      const test = useDrillStore.getState().questions;
      expect(test.every((question) => question.choices.every((choice) => !choice.locked))).toBe(
        true,
      );
    });

    it('records the seed so the set can be replayed', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'replay-me' });
      const state = useDrillStore.getState();
      const session = await getDataStore().getSession(state.sessionId!);
      expect(session?.seed).toBe('replay-me');
    });
  });

  describe('playback', () => {
    it('plays a question exactly once when it becomes current', async () => {
      // The store must not play on advancing — the drill screen owns that, and
      // doing both would sound every question twice.
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      played.length = 0;

      await useDrillStore.getState().playQuestion();
      expect(played).toHaveLength(1);

      await useDrillStore.getState().next();
      expect(played).toHaveLength(1);
    });

    it('replays just the note, and just the cadence, on request', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      played.length = 0;

      await useDrillStore.getState().replayNote();
      expect(played).toEqual(['note']);

      played.length = 0;
      await useDrillStore.getState().replayCadence();
      // A cadence is four chords plus a trailing rest.
      expect(played[0]).toMatch(/^chord\+chord\+chord\+chord/);
    });
  });

  describe('answering', () => {
    it('tracks combo and resets it on a miss', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });

      const first = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(first.correctChoiceId);
      expect(useDrillStore.getState().combo).toBe(1);

      await useDrillStore.getState().next();
      const second = useDrillStore.getState().questions[1]!;
      await useDrillStore.getState().answer(second.correctChoiceId);
      expect(useDrillStore.getState().combo).toBe(2);
      expect(useDrillStore.getState().bestCombo).toBe(2);

      await useDrillStore.getState().next();
      const third = useDrillStore.getState().questions[2]!;
      const wrong = third.choices.find(
        (choice) => !choice.locked && choice.id !== third.correctChoiceId,
      )!;
      await useDrillStore.getState().answer(wrong.id);
      expect(useDrillStore.getState().combo).toBe(0);
      // The best is remembered.
      expect(useDrillStore.getState().bestCombo).toBe(2);
    });

    it('moves to feedback on a practice answer', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);

      const state = useDrillStore.getState();
      expect(state.phase).toBe('feedback');
      expect(state.lastAnswer?.correct).toBe(true);
      expect(state.lastAnswer?.correctId).toBe(question.correctChoiceId);
    });

    it('records a non-negative response time', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      await useDrillStore.getState().playQuestion();
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);

      const answer = useDrillStore.getState().lastAnswer!;
      expect(answer.responseMs).toBeGreaterThanOrEqual(0);
      expect(answer.responseMs).toBeLessThan(60_000);
    });

    it('persists the answer with its instrument, octave and key', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const state = useDrillStore.getState();
      const question = state.questions[0]!;
      await state.answer(question.correctChoiceId);

      const stored = await getDataStore().getSessionAnswers(state.sessionId!);
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({
        itemKey: question.itemKey,
        correctId: question.correctChoiceId,
        correct: true,
        instrument: question.voicing.instrument,
        octave: question.voicing.octave,
      });
      expect(stored[0]?.keyId).toBeTruthy();
    });

    it('advances a level test immediately, with no feedback phase', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'test', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);

      const state = useDrillStore.getState();
      expect(state.phase).toBe('asking');
      expect(state.index).toBe(1);
    });

    it('ignores an answer when not asking', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);
      // Already in feedback; a second answer must not double-count.
      await useDrillStore.getState().answer(question.correctChoiceId);
      expect(useDrillStore.getState().answers).toHaveLength(1);
    });

    it('updates Leitner state for the item answered', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);

      const stats = await getDataStore().getItemStats('scaleDegrees');
      const stat = stats.find((candidate) => candidate.itemKey === question.itemKey);
      expect(stat?.box).toBe(2);
      expect(stat?.seen).toBe(1);
    });

    it('still schedules review during a test, even without feedback', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'test', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);

      const stats = await getDataStore().getItemStats('scaleDegrees');
      expect(stats.length).toBeGreaterThan(0);
    });

    it('does not move the adaptive goalposts during a test', async () => {
      await useDrillStore.getState().start({ level: 4, kind: 'test', seed: 'fixed' });
      await answerAll(() => true);
      const progress = await getDataStore().getSkillProgress('scaleDegrees');
      // Passing the test unlocks the next level, but never adds choices: level
      // 4 opened cold with three and still has three.
      expect(progress?.unlockedChoices).toBe(3);
    });
  });

  describe('finishing', () => {
    it('summarises a practice session', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      await answerAll((index) => index % 2 === 0);

      const state = useDrillStore.getState();
      expect(state.phase).toBe('summary');
      expect(state.answers).toHaveLength(PRACTICE_QUESTION_COUNT);
      expect(state.answers.filter((answer) => answer.correct)).toHaveLength(10);
    });

    it('writes the outcome to the session record', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const sessionId = useDrillStore.getState().sessionId!;
      await answerAll(() => true);

      const session = await getDataStore().getSession(sessionId);
      expect(session?.endedAt).toBeTruthy();
      expect(session?.accuracy).toBe(1);
      expect(session?.correctCount).toBe(PRACTICE_QUESTION_COUNT);
    });

    it('passes a level test at 90% and unlocks the next level', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'test', seed: 'fixed' });
      await answerAll(() => true);

      const state = useDrillStore.getState();
      expect(state.phase).toBe('summary');
      expect(state.testPassed).toBe(true);
      expect(state.unlockedLevel).toBe(2);

      const progress = await getDataStore().getSkillProgress('scaleDegrees');
      expect(progress?.masteredLevels).toEqual([1]);
      expect(progress?.highestUnlockedLevel).toBe(2);
    });

    it('fails a level test below the pass mark and changes nothing', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'test', seed: 'fixed' });
      // 10 of 15 is well short of the 14 needed.
      await answerAll((index) => index < 10);

      const state = useDrillStore.getState();
      expect(state.testPassed).toBe(false);
      expect(state.unlockedLevel).toBeNull();

      const progress = await getDataStore().getSkillProgress('scaleDegrees');
      expect(progress?.masteredLevels).toEqual([]);
      expect(progress?.highestUnlockedLevel).toBe(1);
    });

    it('can be ended early, and summarises only what was answered', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      const question = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(question.correctChoiceId);
      await useDrillStore.getState().finish();

      const state = useDrillStore.getState();
      expect(state.phase).toBe('summary');
      expect(state.answers).toHaveLength(1);
    });

    it('stops audio when finishing', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      await useDrillStore.getState().finish();
      expect(engine.stopAll).toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    it('clears the session and silences audio', async () => {
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'fixed' });
      useDrillStore.getState().reset();

      const state = useDrillStore.getState();
      expect(state.phase).toBe('idle');
      expect(state.questions).toEqual([]);
      expect(state.answers).toEqual([]);
      expect(engine.stopAll).toHaveBeenCalled();
    });
  });

  describe('the same seed replays the same session', () => {
    it('asks identical questions', async () => {
      await useDrillStore.getState().start({ level: 4, kind: 'test', seed: 'same' });
      const first = useDrillStore.getState().questions.map((q) => q.correctChoiceId);

      useDrillStore.getState().reset();
      await useDrillStore.getState().start({ level: 4, kind: 'test', seed: 'same' });
      const second = useDrillStore.getState().questions.map((q) => q.correctChoiceId);

      expect(second).toEqual(first);
    });
  });

  describe('other modes', () => {
    it('runs an interval session through the same store', async () => {
      await useDrillStore
        .getState()
        .start({ mode: 'intervals', level: 2, kind: 'practice', seed: 'iv' });
      const state = useDrillStore.getState();
      expect(state.phase).toBe('asking');
      expect(state.mode).toBe('intervals');
      expect(state.questions.every((question) => question.mode === 'intervals')).toBe(true);

      const session = await getDataStore().getSession(state.sessionId!);
      expect(session?.mode).toBe('intervals');
    });

    it('records interval answers and progress under the interval mode', async () => {
      await useDrillStore
        .getState()
        .start({ mode: 'intervals', level: 1, kind: 'practice', seed: 'iv' });
      await answerAll(() => true);

      const store = getDataStore();
      const progress = await store.getSkillProgress('intervals');
      expect(progress?.level).toBe(1);
      expect(await store.getSkillProgress('scaleDegrees')).toBeNull();
      const stats = await store.getItemStats('intervals');
      expect(stats.length).toBeGreaterThan(0);
      expect(stats.every((stat) => stat.itemKey.startsWith('intervals:'))).toBe(true);
    });

    it('passes an interval level test and opens the next level', async () => {
      await useDrillStore
        .getState()
        .start({ mode: 'intervals', level: 1, kind: 'test', seed: 't' });
      await answerAll(() => true);
      expect(useDrillStore.getState().testPassed).toBe(true);
      expect(useDrillStore.getState().unlockedLevel).toBe(2);
    });
  });

  describe('multi-part questions', () => {
    async function startProgressions() {
      await useDrillStore
        .getState()
        .start({ mode: 'progressions', level: 1, kind: 'practice', seed: 'pp' });
      const question = useDrillStore.getState().questions[0]!;
      return question.parts!.map((part) => part.correctChoiceId);
    }

    it('fills slots in order and only grades on submit', async () => {
      const answers = await startProgressions();
      for (const id of answers.slice(0, 3)) await useDrillStore.getState().answer(id);
      expect(useDrillStore.getState().pending).toEqual(answers.slice(0, 3));
      expect(useDrillStore.getState().phase).toBe('asking');

      // Not full yet: submitting does nothing.
      await useDrillStore.getState().submitParts();
      expect(useDrillStore.getState().phase).toBe('asking');

      await useDrillStore.getState().answer(answers[3]!);
      await useDrillStore.getState().submitParts();
      expect(useDrillStore.getState().phase).toBe('feedback');
      expect(useDrillStore.getState().lastAnswer?.correct).toBe(true);
    });

    it('takes back the last slot with undo', async () => {
      const answers = await startProgressions();
      await useDrillStore.getState().answer(answers[0]!);
      await useDrillStore.getState().answer('IV');
      useDrillStore.getState().undoPart();
      expect(useDrillStore.getState().pending).toEqual([answers[0]]);
    });

    it('scores and records each slot on its own', async () => {
      const answers = await startProgressions();
      const wrong = answers[2] === 'IV' ? 'V' : 'IV';
      for (const [index, id] of answers.entries()) {
        await useDrillStore.getState().answer(index === 2 ? wrong : id);
      }
      await useDrillStore.getState().submitParts();

      const state = useDrillStore.getState();
      expect(state.lastAnswer?.correct).toBe(false);
      expect(state.lastAnswer?.parts?.map((part) => part.correct)).toEqual([
        true,
        true,
        false,
        true,
      ]);
      expect(state.answers).toHaveLength(4);
      expect(state.combo).toBe(0);

      const stored = await getDataStore().getSessionAnswers(state.sessionId!);
      expect(stored).toHaveLength(4);
      expect(stored.map((answer) => answer.itemKey)).toEqual(
        answers.map((numeral) => `progressions:${numeral}`),
      );
      expect(stored.filter((answer) => !answer.correct)).toHaveLength(1);
    });

    it('replays the progression with each slot lit in time', async () => {
      await useDrillStore.getState().start({
        mode: 'progressions',
        level: 1,
        kind: 'practice',
        seed: 'pp',
        settings: { autoAdvance: false },
      });
      const answers = useDrillStore.getState().questions[0]!.parts!.map((p) => p.correctChoiceId);
      for (const id of answers) await useDrillStore.getState().answer(id);
      await useDrillStore.getState().submitParts();

      vi.useFakeTimers();
      try {
        // Playback lasts five (fake) seconds, so the slot timers fire inside it.
        engine.playSequence.mockImplementationOnce(
          () => new Promise<void>((resolve) => setTimeout(resolve, 5000)),
        );
        const replay = useDrillStore.getState().replayFeedback();
        vi.advanceTimersByTime(1200);
        expect(useDrillStore.getState().activePart).toBe(1);
        await vi.advanceTimersByTimeAsync(5000);
        await replay;
        expect(useDrillStore.getState().activePart).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('session length', () => {
    /** Answers every multi-part question, getting the first `wrongParts` parts wrong. */
    async function answerParts(wrongParts = 0) {
      let wrongLeft = wrongParts;
      for (let guard = 0; guard < 40; guard += 1) {
        const state = useDrillStore.getState();
        const question = state.questions[state.index];
        if (state.phase === 'summary' || !question?.parts) return;
        for (const part of question.parts) {
          const wrong = question.choices.find(
            (choice) => !choice.locked && choice.id !== part.correctChoiceId,
          )!;
          await useDrillStore.getState().answer(wrongLeft > 0 ? wrong.id : part.correctChoiceId);
          wrongLeft -= 1;
        }
        await useDrillStore.getState().submitParts();
        if (useDrillStore.getState().phase === 'feedback') await useDrillStore.getState().next();
      }
    }

    it.each(['progressions', 'dictation'] as const)(
      '%s practice is shorter but still long enough to earn a choice',
      async (mode) => {
        const { getMode } = await import('../modes/registry');
        const length = getMode(mode).sessionLength;
        // Level 2 opened cold has choices left to earn.
        await useDrillStore.getState().start({ mode, level: 2, kind: 'practice', seed: 'len' });
        const before = useDrillStore.getState().progress!.unlockedChoices;
        expect(useDrillStore.getState().questions).toHaveLength(length.practice);
        expect(length.practice).toBeLessThan(PRACTICE_QUESTION_COUNT);

        await answerParts();
        expect(useDrillStore.getState().phase).toBe('summary');
        const after = await getDataStore().getSkillProgress(mode);
        expect(after!.unlockedChoices).toBeGreaterThan(before);
      },
    );

    it.each(['progressions', 'dictation'] as const)(
      '%s level test passes at 90%% of its scored parts and fails just under',
      async (mode) => {
        await useDrillStore.getState().start({ mode, level: 1, kind: 'test', seed: 'len' });
        const parts = useDrillStore
          .getState()
          .questions.reduce((sum, question) => sum + question.parts!.length, 0);
        const allowed = parts - Math.ceil(parts * 0.9);

        await answerParts(allowed + 1);
        expect(useDrillStore.getState().testPassed).toBe(false);

        await useDrillStore.getState().start({ mode, level: 1, kind: 'test', seed: 'len' });
        await answerParts(allowed);
        expect(useDrillStore.getState().testPassed).toBe(true);
        expect(useDrillStore.getState().unlockedLevel).toBe(2);
      },
    );
  });

  describe('placement', () => {
    it('chooses questions as it goes, shows no feedback and leaves progress alone', async () => {
      const { createPlacementPlan } = await import('../learning/placement');
      const { INSTRUMENT_IDS } = await import('../audio/instruments');
      const store = getDataStore();
      const before = { ...newSkillProgress('scaleDegrees'), level: 3, unlockedChoices: 4 };
      await store.saveSkillProgress(before);

      const plan = createPlacementPlan({
        seed: 'p',
        experience: null,
        instruments: INSTRUMENT_IDS,
      });
      await useDrillStore.getState().startWith(
        {
          questions: [plan.next([])!],
          progressByMode: {},
          nextQuestion: plan.next,
          total: plan.total,
          sessions: [{ mode: 'scaleDegrees', level: 1, questionCount: 5 }],
        },
        { mode: 'mixed', seed: 'p', kind: 'placement' },
      );

      const first = useDrillStore.getState().questions[0]!;
      await useDrillStore.getState().answer(first.correctChoiceId);
      // Straight on to a harder one, with no feedback phase.
      expect(useDrillStore.getState().phase).toBe('asking');
      expect(useDrillStore.getState().questions[1]!.level).toBeGreaterThan(first.level);

      for (let i = 1; i < plan.total; i += 1) await useDrillStore.getState().passQuestion();
      const state = useDrillStore.getState();
      expect(state.phase).toBe('summary');
      expect(state.results).toHaveLength(plan.total);
      expect(state.results.filter((result) => result.correct)).toHaveLength(1);

      expect(await store.getSkillProgress('scaleDegrees')).toEqual(before);
      expect(await store.getItemStats('scaleDegrees')).toEqual([]);
      expect(await store.getRecentAnswers({ mode: 'scaleDegrees' })).toEqual([]);
      expect(await store.listActiveDays()).toEqual([]);
    });
  });

  describe('streak days', () => {
    it('counts a full practice session once, and not one ended early', async () => {
      const { localDay } = await import('../streaks/streak');
      const store = getDataStore();
      await useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'a' });
      await useDrillStore.getState().answer('1');
      await useDrillStore.getState().finish();
      expect(await store.listActiveDays()).toEqual([]);

      for (const seed of ['b', 'c']) {
        await useDrillStore.getState().start({ level: 1, kind: 'practice', seed });
        await answerAll(() => false);
      }
      expect(await store.listActiveDays()).toEqual([localDay()]);
    });
  });

  describe.each(['daily', 'challenge'] as const)('a timed %s set', (kind) => {
    async function startSet() {
      const { dailyQuestions } = await import('../daily/challenge');
      const questions = dailyQuestions({
        date: '2026-12-29',
        mode: 'intervals',
        level: 2,
        seed: 'daily-x',
        questionCount: 10,
      });
      await useDrillStore
        .getState()
        .startWith(
          { questions, progressByMode: {} },
          { mode: 'intervals', level: 2, seed: 'daily-x', kind },
        );
      return questions;
    }

    it('takes no answer until the last note has sounded, then times from the first', async () => {
      const { minimumResponseMs } = await import('../ranked/timing');
      const questions = await startSet();
      const floor = minimumResponseMs(questions[0]!);

      vi.useFakeTimers();
      try {
        engine.playSequence.mockImplementationOnce(
          () => new Promise<void>((resolve) => setTimeout(resolve, 3000)),
        );
        const playing = useDrillStore.getState().playQuestion();
        await vi.advanceTimersByTimeAsync(floor - 50);
        await useDrillStore.getState().answer(questions[0]!.correctChoiceId);
        expect(useDrillStore.getState().phase).toBe('asking');

        await vi.advanceTimersByTimeAsync(450);
        await useDrillStore.getState().answer(questions[0]!.correctChoiceId);
        const result = useDrillStore.getState().results[0]!;
        expect(result.correct).toBe(true);
        expect(result.responseMs).toBeGreaterThanOrEqual(floor);
        expect(result.responseMs).toBeLessThan(floor + 600);
        await vi.advanceTimersByTimeAsync(3000);
        await playing;
      } finally {
        vi.useRealTimers();
      }
    });

    it('leaves levels and review alone, and saves the outcome', async () => {
      const store = getDataStore();
      await startSet();
      const sessionId = useDrillStore.getState().sessionId!;
      for (let i = 0; i < 10; i += 1) {
        await useDrillStore.getState().playQuestion();
        const state = useDrillStore.getState();
        await state.answer(state.questions[state.index]!.correctChoiceId);
        await useDrillStore.getState().next();
      }
      expect(useDrillStore.getState().phase).toBe('summary');
      expect(await store.getSkillProgress('intervals')).toBeNull();
      expect(await store.getItemStats('intervals')).toEqual([]);
      expect(await store.getSession(sessionId)).toMatchObject({ kind, accuracy: 1 });
      // Only the daily counts toward a streak; a friend challenge can be made any time.
      expect(await store.listActiveDays()).toHaveLength(kind === 'daily' ? 1 : 0);
    });

    it('picks up where an interrupted attempt stopped', async () => {
      const questions = await startSet();
      for (let i = 0; i < 3; i += 1) {
        await useDrillStore.getState().playQuestion();
        await useDrillStore.getState().answer(questions[i]!.correctChoiceId);
        await useDrillStore.getState().next();
      }
      const saved = [...useDrillStore.getState().results];
      useDrillStore.getState().reset();

      await useDrillStore
        .getState()
        .startWith(
          { questions, progressByMode: {}, resume: saved },
          { mode: 'intervals', level: 2, seed: 'daily-x', kind },
        );
      const state = useDrillStore.getState();
      expect(state.index).toBe(3);
      expect(state.answers).toHaveLength(3);
      expect(state.combo).toBe(3);
      expect(state.total).toBe(10);
    });
  });

  describe('when the sound won’t play', () => {
    const begin = () =>
      useDrillStore.getState().start({ level: 1, kind: 'practice', seed: 'quiet' });

    it('says the sound failed, keeps the session, and recovers on another try', async () => {
      engine.isInstrumentLoaded.mockReturnValue(false);
      engine.loadInstrument.mockRejectedValue(new Error('offline'));
      try {
        await begin();
        expect(useDrillStore.getState().phase).toBe('asking');
        await useDrillStore.getState().playQuestion();
        expect(useDrillStore.getState()).toMatchObject({ sound: 'failed', isPlaying: false });
        expect(engine.playSequence).not.toHaveBeenCalled();

        engine.loadInstrument.mockResolvedValue(undefined);
        await useDrillStore.getState().playQuestion();
        expect(useDrillStore.getState().sound).toBe('ready');
        expect(engine.playSequence).toHaveBeenCalledTimes(1);
      } finally {
        engine.isInstrumentLoaded.mockReturnValue(true);
        engine.loadInstrument.mockResolvedValue(undefined);
      }
    });

    it('gives up on a load that never finishes', async () => {
      await begin();
      engine.isInstrumentLoaded.mockReturnValue(false);
      engine.loadInstrument.mockReturnValue(new Promise(() => undefined));
      vi.useFakeTimers();
      try {
        const playing = useDrillStore.getState().playQuestion();
        await vi.advanceTimersByTimeAsync(1000);
        expect(useDrillStore.getState().sound).toBe('loading');
        await vi.advanceTimersByTimeAsync(20_000);
        await playing;
        expect(useDrillStore.getState().sound).toBe('failed');
      } finally {
        vi.useRealTimers();
        engine.isInstrumentLoaded.mockReturnValue(true);
        engine.loadInstrument.mockResolvedValue(undefined);
      }
    });

    it('asks for a tap instead of queueing sound behind one', async () => {
      await begin();
      vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false } });
      engine.isUnlocked.mockReturnValue(false);
      engine.unlock.mockReturnValue(new Promise(() => undefined));
      try {
        await useDrillStore.getState().playQuestion();
        expect(useDrillStore.getState()).toMatchObject({ sound: 'blocked', isPlaying: false });
        expect(engine.unlock).not.toHaveBeenCalled();
        expect(engine.loadInstrument).not.toHaveBeenCalled();
        expect(engine.playSequence).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
        engine.isUnlocked.mockReturnValue(true);
        engine.unlock.mockResolvedValue(undefined);
      }
    });
  });

  describe('mixed review', () => {
    it('opens one session per mode and records each answer under its own mode', async () => {
      const store = getDataStore();
      // Start two modes so they are the ones mixed review draws from.
      await store.saveSkillProgress(newSkillProgress('scaleDegrees'));
      await store.saveSkillProgress(newSkillProgress('chords'));

      const prepared = await prepareMixedReview(store, 'mixed-seed', {
        instruments: ['piano'],
      });
      expect(prepared.modes.sort()).toEqual(['chords', 'scaleDegrees']);

      await useDrillStore.getState().startWith(prepared, { mode: 'mixed', seed: 'mixed-seed' });
      const state = useDrillStore.getState();
      expect(state.mode).toBe('mixed');
      expect(Object.keys(state.sessionIds).sort()).toEqual(['chords', 'scaleDegrees']);

      await answerAll(() => true);
      expect(useDrillStore.getState().phase).toBe('summary');

      for (const [mode, id] of Object.entries(useDrillStore.getState().sessionIds)) {
        const session = await store.getSession(id!);
        expect(session?.mode).toBe(mode);
        expect(session?.endedAt).toBeTruthy();
        const answers = await store.getSessionAnswers(id!);
        expect(answers.length).toBeGreaterThan(0);
        expect(answers.every((answer) => answer.mode === mode)).toBe(true);
      }
    });
  });
});
