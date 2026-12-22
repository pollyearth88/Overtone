/**
 * The live drill session — one store for every mode.
 *
 * Zustand rather than React state because three separate things need to read
 * and drive it — the drill screen, the feedback bar and the keyboard shortcut
 * handler — and because the audio callbacks that resolve mid-question are not
 * tied to a render.
 *
 * The store owns *session* state only. Durable progress goes through
 * `DataStore`; the rules for how an answer changes progress live in
 * `lib/learning`; what a mode asks and how it labels things lives in its
 * `ModeDefinition` (`lib/modes/registry`). This file decides nothing about
 * progression — it sequences the session and reports what happened.
 *
 * ## Multi-part questions
 *
 * A progression has four slots and a dictated melody one per note. Each part
 * is entered with `answer()` (which fills the next slot), can be taken back
 * with `undoPart()`, and the whole question is graded by `submitParts()`. Every
 * part is then recorded and reviewed as its own answer — the spec's "score
 * each slot" — while the combo counts whole questions.
 *
 * ## Several modes in one session
 *
 * Mixed review pulls questions from every mode. Each question carries its own
 * mode and level, and the store keeps one `sessions` row and one progress
 * record per mode it touches, so the data layer never sees a session that
 * mixes modes.
 */

import { create } from 'zustand';

import { getAudioEngine } from '../audio/ToneAudioEngine';
import { concatEvents, type AudioEvent } from '../audio/events';
import type { InstrumentId } from '../audio/instruments';
import { getDataStore } from '../data/activeStore';
import type { DataStore, SkillProgress } from '../data/types';
import { applyAnswer, applyLevelTest, newSkillProgress, setLevel } from '../learning/progress';
import { ADAPTIVE_WINDOW } from '../learning/adaptive';
import {
  LEVEL_TEST_QUESTION_COUNT,
  PRACTICE_QUESTION_COUNT,
  summariseAnswers,
} from '../learning/mastery';
import { getMode } from '../modes/registry';
import type { ModeId, Question, SessionKind } from '../modes/types';
import { currentSettings } from '../settings/store';
import { DEFAULT_USER_SETTINGS, type UserSettings } from '../settings/types';
import { keyId } from '../theory/keys';

/** Where the drill is in the question loop. */
export type DrillPhase = 'idle' | 'loading' | 'asking' | 'feedback' | 'summary' | 'error';

/** One scored unit: a whole single-part question, or one slot of a multi-part one. */
export interface GivenAnswer {
  questionId: string;
  mode: ModeId;
  itemKey: string;
  chosenId: string;
  correctId: string;
  correct: boolean;
  responseMs: number;
}

/** The result of one question, shown in the feedback bar. */
export interface QuestionResult extends GivenAnswer {
  /** Per-slot results, for multi-part questions. */
  parts?: readonly GivenAnswer[];
}

/** Kept as a named type because "drill settings" is what the session calls them. */
export type DrillSettings = UserSettings;

/** The fallback, for a session started before settings have hydrated. */
export const DEFAULT_DRILL_SETTINGS: DrillSettings = DEFAULT_USER_SETTINGS;

interface StartOptions {
  /** Defaults to scale degrees, the mode the store was first built for. */
  mode?: ModeId;
  level: number;
  kind: Extract<SessionKind, 'practice' | 'test'>;
  settings?: Partial<DrillSettings>;
  /** Fixed seed, for replaying a set. Defaults to a fresh random one. */
  seed?: string;
}

/** What `startWith` needs: questions already generated, and the modes they span. */
export interface PreparedSession {
  questions: readonly Question[];
  /** Progress per mode, already adjusted to the level being asked. */
  progressByMode: Partial<Record<ModeId, SkillProgress>>;
}

interface DrillState {
  phase: DrillPhase;
  error: string | null;

  /** `mixed` for a mixed-review session. */
  mode: ModeId | 'mixed';
  kind: SessionKind;
  level: number;
  seed: string;

  /** One per mode in the session. `sessionId` is the first, for single-mode callers. */
  sessionIds: Partial<Record<ModeId, string>>;
  sessionId: string | null;

  questions: readonly Question[];
  index: number;
  /** Every scored unit so far, in order. What the summary and test grade read. */
  answers: readonly GivenAnswer[];
  /** Slots entered so far on a multi-part question. */
  pending: readonly string[];

  combo: number;
  bestCombo: number;

  lastAnswer: QuestionResult | null;
  /** Set for one question when the adaptive rule just earned a new choice. */
  unlockedChoice: boolean;

  settings: DrillSettings;
  progressByMode: Partial<Record<ModeId, SkillProgress>>;
  /** The single mode's progress (null in mixed review). */
  progress: SkillProgress | null;
  testPassed: boolean | null;
  unlockedLevel: number | null;

  isPlaying: boolean;
  /** Which part is sounding during a replay, so its slot can light up in time. */
  activePart: number | null;

  start(options: StartOptions): Promise<void>;
  /**
   * Starts a session from questions someone else generated — mixed review.
   * Opens one session record per mode the questions span.
   */
  startWith(prepared: PreparedSession, options: { mode: 'mixed'; seed: string }): Promise<void>;
  /** Plays the reference (if the question auto-plays it) then the question. */
  playQuestion(): Promise<void>;
  /** Plays just the question — the big round button. */
  replayNote(): Promise<void>;
  /** Plays just the reference — the "Replay cadence" button. */
  replayCadence(): Promise<void>;
  /** Plays one part on its own. */
  playPart(partIndex: number): Promise<void>;
  /** Plays the feedback audio, lighting each part as it sounds. */
  replayFeedback(): Promise<void>;
  /** Plays a note tapped on the piano or fretboard. Does not answer. */
  playTap(note: string, instrument: InstrumentId): Promise<void>;
  /** Single-part: answers. Multi-part: fills the next slot. */
  answer(choiceId: string): Promise<void>;
  undoPart(): void;
  /** Grades a multi-part question once every slot is filled. */
  submitParts(): Promise<void>;
  next(): Promise<void>;
  finish(): Promise<void>;
  reset(): void;
}

/** Monotonic clock for response times, so a system clock change can't skew them. */
function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function randomSeed(): string {
  return `s${Math.trunc(Math.random() * 0xffffffff)}`;
}

/** The question's playback: reference then question, with the larger of the two gaps. */
export function questionPlayback(question: Question, gapSeconds: number): AudioEvent[] {
  if (!question.autoPlayReference || question.reference.length === 0) return [...question.audio];
  const gap = Math.max(0, gapSeconds, question.referenceGap ?? 0);
  return concatEvents(question.reference, question.audio, gap);
}

/** Splits a question and its entries into the scored units it records. */
export function scoreQuestion(
  question: Question,
  chosen: readonly string[],
  responseMs: number,
): QuestionResult {
  const base = { questionId: question.id, mode: question.mode };

  if (!question.parts) {
    const chosenId = chosen[0] ?? '';
    return {
      ...base,
      itemKey: question.itemKey,
      chosenId,
      correctId: question.correctChoiceId,
      correct: chosenId === question.correctChoiceId,
      responseMs,
    };
  }

  // A slot's time is the question's time shared out evenly. Honest enough for
  // the adaptive rule's median, which only needs "fast" vs "slow".
  const perPart = Math.round(responseMs / Math.max(1, question.parts.length));
  const parts = question.parts.map((part, index) => {
    const chosenId = chosen[index] ?? '';
    return {
      ...base,
      itemKey: part.itemKey,
      chosenId,
      correctId: part.correctChoiceId,
      correct: chosenId === part.correctChoiceId,
      responseMs: perPart,
    };
  });

  return {
    ...base,
    itemKey: question.itemKey,
    chosenId: parts.map((part) => part.chosenId).join(' '),
    correctId: question.correctChoiceId,
    correct: parts.every((part) => part.correct),
    responseMs,
    parts,
  };
}

/** The units a result records: its parts, or itself. */
function unitsOf(result: QuestionResult): GivenAnswer[] {
  if (result.parts) return [...result.parts];
  return [
    {
      questionId: result.questionId,
      mode: result.mode,
      itemKey: result.itemKey,
      chosenId: result.chosenId,
      correctId: result.correctId,
      correct: result.correct,
      responseMs: result.responseMs,
    },
  ];
}

export const useDrillStore = create<DrillState>((set, getState) => {
  /** When the current question's audio finished, for the response timer. */
  let askedAt = 0;
  let autoAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
  let partTimers: ReturnType<typeof setTimeout>[] = [];

  const clearAutoAdvance = () => {
    if (autoAdvanceTimer !== null) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
  };

  const clearPartTimers = () => {
    for (const timer of partTimers) clearTimeout(timer);
    partTimers = [];
    if (getState().activePart !== null) set({ activePart: null });
  };

  /** Plays events and keeps `isPlaying` honest even if playback throws. */
  const play = async (events: readonly AudioEvent[]) => {
    const engine = getAudioEngine();
    set({ isPlaying: true });
    try {
      await engine.unlock();
      await engine.playSequence(events);
    } finally {
      set({ isPlaying: false });
    }
  };

  /** Plays the feedback, lighting parts on the schedule the question gives. */
  const playFeedback = async (question: Question) => {
    clearPartTimers();
    const times = question.feedbackPartTimes;
    if (times) {
      partTimers = times.map((seconds, part) =>
        setTimeout(() => set({ activePart: part }), seconds * 1000),
      );
    }
    try {
      await play(question.feedbackAudio);
    } finally {
      clearPartTimers();
    }
  };

  /** Writes one question's units and applies Leitner + the adaptive rule. */
  const persist = async (store: DataStore, question: Question, units: readonly GivenAnswer[]) => {
    const state = getState();
    const mode = question.mode;
    const sessionId = state.sessionIds[mode];
    const definition = getMode(mode);

    for (const unit of units) {
      if (!sessionId) break;
      await store.recordAnswer({
        sessionId,
        mode,
        level: question.level,
        itemKey: unit.itemKey,
        chosenId: unit.chosenId,
        correctId: unit.correctId,
        correct: unit.correct,
        responseMs: unit.responseMs,
        instrument: question.voicing.instrument,
        octave: question.voicing.octave,
        keyId: keyId(question.voicing.key),
      });
    }

    const progress = state.progressByMode[mode];
    if (!progress) return;

    const stats = await store.getItemStats(mode);
    const totalChoices = definition.levelChoiceCount(question.level);

    // Every unit moves its own Leitner box. The adaptive rule is evaluated once,
    // after all of them are recorded, and only while practising: a test must
    // not move the goalposts it is measuring against.
    let latest = progress;
    let unlocked = false;
    for (const [position, unit] of units.entries()) {
      const isLast = position === units.length - 1;
      const adapt = isLast && state.kind === 'practice' && question.level === progress.level;
      const recent = adapt
        ? await store.getRecentAnswers({
            mode,
            level: question.level,
            since: progress.choicesUnlockedAt,
            limit: ADAPTIVE_WINDOW,
          })
        : [];
      const stat = stats.find((candidate) => candidate.itemKey === unit.itemKey) ?? null;
      const result = applyAnswer({
        progress: latest,
        stat,
        itemKey: unit.itemKey,
        correct: unit.correct,
        // getRecentAnswers is newest-first; the window wants chronological.
        answersSinceUnlock: [...recent].reverse(),
        totalChoices,
      });
      await store.saveItemStat(result.stat);
      if (adapt) {
        latest = result.progress;
        unlocked = result.unlockedChoice;
      }
    }

    if (state.kind === 'practice' && latest !== progress) {
      await store.saveSkillProgress(latest);
      const progressByMode = { ...getState().progressByMode, [mode]: latest };
      set({
        progressByMode,
        progress: getState().mode === mode ? latest : getState().progress,
        unlockedChoice: unlocked,
      });
    }
  };

  /** Shared tail of `answer` and `submitParts`. */
  const grade = async (question: Question, chosen: readonly string[]) => {
    const state = getState();
    const responseMs = Math.max(0, Math.round(now() - askedAt));
    const result = scoreQuestion(question, chosen, responseMs);
    const units = unitsOf(result);
    const combo = result.correct ? state.combo + 1 : 0;

    set({
      answers: [...state.answers, ...units],
      combo,
      bestCombo: Math.max(state.bestCombo, combo),
      lastAnswer: result,
      phase: 'feedback',
      unlockedChoice: false,
    });

    try {
      await persist(getDataStore(), question, units);
    } catch {
      // A storage failure must not cost the user their session. The answer is
      // already in memory and the summary will still be right.
    }

    const after = getState();

    // A level test shows no feedback, so it advances straight away.
    if (after.kind === 'test') {
      await after.next();
      return;
    }

    if (result.correct && after.settings.autoAdvance) {
      clearAutoAdvance();
      autoAdvanceTimer = setTimeout(() => {
        autoAdvanceTimer = null;
        void getState().next();
      }, after.settings.autoAdvanceMs);
    } else if (!result.correct) {
      await playFeedback(question);
    }
  };

  const freshSession = {
    error: null,
    sessionIds: {},
    sessionId: null,
    questions: [],
    index: 0,
    answers: [],
    pending: [],
    combo: 0,
    bestCombo: 0,
    lastAnswer: null,
    unlockedChoice: false,
    testPassed: null,
    unlockedLevel: null,
    activePart: null,
  } satisfies Partial<DrillState>;

  /** Opens a `sessions` row per mode, then starts asking. */
  const begin = async (
    store: DataStore,
    questions: readonly Question[],
    progressByMode: Partial<Record<ModeId, SkillProgress>>,
    seed: string,
    kind: Extract<SessionKind, 'practice' | 'test'>,
  ) => {
    const sessionIds: Partial<Record<ModeId, string>> = {};
    const modes = [...new Set(questions.map((question) => question.mode))];
    for (const mode of modes) {
      const own = questions.filter((question) => question.mode === mode);
      const session = await store.startSession({
        mode,
        level: own[0]?.level ?? 1,
        kind,
        seed,
        questionCount: own.length,
      });
      sessionIds[mode] = session.id;
    }

    const mode = getState().mode;
    set({
      sessionIds,
      sessionId: modes[0] ? (sessionIds[modes[0]] ?? null) : null,
      questions,
      progressByMode,
      progress: mode === 'mixed' ? null : (progressByMode[mode] ?? null),
      phase: 'asking',
    });

    // Warm the instruments this session will use, so the first question does
    // not sit silent while samples arrive.
    const engine = getAudioEngine();
    await Promise.all(
      [...new Set(questions.map((question) => question.voicing.instrument))].map((id) =>
        engine.loadInstrument(id),
      ),
    );
  };

  return {
    phase: 'idle',
    mode: 'scaleDegrees',
    kind: 'practice',
    level: 1,
    seed: '',
    settings: DEFAULT_DRILL_SETTINGS,
    progressByMode: {},
    progress: null,
    isPlaying: false,
    ...freshSession,

    async start(options) {
      clearAutoAdvance();
      clearPartTimers();
      const store = getDataStore();
      const mode = options.mode ?? 'scaleDegrees';
      const definition = getMode(mode);
      // The user's stored preferences are the baseline; `options.settings`
      // still overrides, which is how Listen mode fixes an instrument.
      const settings = { ...currentSettings(), ...options.settings };
      const seed = options.seed ?? randomSeed();

      set({
        ...freshSession,
        phase: 'loading',
        mode,
        kind: options.kind,
        level: options.level,
        seed,
        settings,
      });

      try {
        const existing = (await store.getSkillProgress(mode)) ?? newSkillProgress(mode);

        // A level starts with everything the level below it ended with, plus
        // its first new item. Whether those carry forward depends on having
        // actually mastered the level below.
        const carriedForward = definition.carriesForward(options.level, existing.masteredLevels);
        const progress = setLevel(
          existing,
          options.level,
          definition.starterCount(options.level, carriedForward),
        );
        if (progress !== existing) await store.saveSkillProgress(progress);

        const count = options.kind === 'test' ? LEVEL_TEST_QUESTION_COUNT : PRACTICE_QUESTION_COUNT;

        const { questions } = definition.generator.generate({
          seed,
          level: options.level,
          count,
          kind: options.kind,
          dueItemKeys: await store.getDueItemKeys(mode),
          settings: {
            instruments: settings.instruments,
            // A test measures the level, so it asks the whole level. Practice
            // only asks what the adaptive rule has unlocked.
            ...(options.kind === 'test'
              ? {}
              : {
                  unlockedChoiceIds: definition.unlockedChoiceIds(
                    options.level,
                    progress.unlockedChoices,
                    carriedForward,
                  ),
                }),
          },
        });

        await begin(store, questions, { [mode]: progress }, seed, options.kind);
      } catch (cause) {
        set({
          phase: 'error',
          error: cause instanceof Error ? cause.message : String(cause),
        });
      }
    },

    async startWith(prepared, options) {
      clearAutoAdvance();
      clearPartTimers();
      set({
        ...freshSession,
        phase: 'loading',
        mode: options.mode,
        kind: 'practice',
        level: 0,
        seed: options.seed,
        settings: currentSettings(),
      });
      try {
        await begin(
          getDataStore(),
          prepared.questions,
          prepared.progressByMode,
          options.seed,
          'practice',
        );
      } catch (cause) {
        set({ phase: 'error', error: cause instanceof Error ? cause.message : String(cause) });
      }
    },

    async playQuestion() {
      const { questions, index } = getState();
      const question = questions[index];
      if (!question) return;

      // Floor for the response clock, in case the user answers while the audio
      // is still playing — without this, an early answer would be measured
      // against the *previous* question and come out absurdly long.
      askedAt = now();

      await play(questionPlayback(question, getState().settings.cadenceGapMs / 1000));

      // Normally the clock starts when the sound stops, so a long cadence is
      // not counted as thinking time.
      askedAt = now();
    },

    async replayNote() {
      const { questions, index } = getState();
      const question = questions[index];
      if (!question) return;
      await play(question.audio);
    },

    async replayCadence() {
      const { questions, index } = getState();
      const question = questions[index];
      if (!question || question.reference.length === 0) return;
      await play(question.reference);
    },

    async playPart(partIndex) {
      const { questions, index } = getState();
      const part = questions[index]?.parts?.[partIndex];
      if (!part) return;
      clearPartTimers();
      set({ activePart: partIndex });
      try {
        await play(part.audio);
      } finally {
        set({ activePart: null });
      }
    },

    async replayFeedback() {
      const { questions, index } = getState();
      const question = questions[index];
      if (!question) return;
      await playFeedback(question);
    },

    async playTap(note, instrument) {
      const engine = getAudioEngine();
      try {
        await engine.unlock();
        await engine.playNote(note, 0.9, 0, { instrument });
      } catch {
        // A tap that cannot sound is not worth an error state.
      }
    },

    async answer(choiceId) {
      const state = getState();
      const question = state.questions[state.index];
      if (!question || state.phase !== 'asking') return;

      if (question.parts) {
        if (state.pending.length >= question.parts.length) return;
        set({ pending: [...state.pending, choiceId] });
        return;
      }

      await grade(question, [choiceId]);
    },

    undoPart() {
      const state = getState();
      if (state.phase !== 'asking' || state.pending.length === 0) return;
      set({ pending: state.pending.slice(0, -1) });
    },

    async submitParts() {
      const state = getState();
      const question = state.questions[state.index];
      if (!question?.parts || state.phase !== 'asking') return;
      if (state.pending.length < question.parts.length) return;
      await grade(question, state.pending);
    },

    async next() {
      clearAutoAdvance();
      clearPartTimers();
      const state = getState();
      if (state.index + 1 >= state.questions.length) {
        await state.finish();
        return;
      }

      // Advancing does not play the question. The drill screen has an effect
      // that plays whichever question is current, so playing here too would
      // sound every question twice.
      set({
        index: state.index + 1,
        phase: 'asking',
        lastAnswer: null,
        pending: [],
        unlockedChoice: false,
      });
    },

    async finish() {
      clearAutoAdvance();
      clearPartTimers();
      const state = getState();
      getAudioEngine().stopAll();

      let testPassed: boolean | null = null;
      let unlockedLevel: number | null = null;

      try {
        const store = getDataStore();

        if (state.kind === 'test' && state.progress && state.mode !== 'mixed') {
          const result = applyLevelTest({
            progress: state.progress,
            level: state.level,
            answers: state.answers,
            maxLevel: getMode(state.mode).generator.maxLevel,
          });
          testPassed = result.passed;
          unlockedLevel = result.unlockedLevel;
          await store.saveSkillProgress(result.progress);
          set({
            progress: result.progress,
            progressByMode: { ...state.progressByMode, [state.mode]: result.progress },
          });
        }

        for (const [mode, sessionId] of Object.entries(state.sessionIds)) {
          if (!sessionId) continue;
          const own = state.answers.filter((answer) => answer.mode === mode);
          const summary = summariseAnswers(own);
          await store.finishSession(sessionId, {
            correctCount: summary.correct,
            accuracy: summary.accuracy,
            medianMs: summary.medianMs,
            // Combo is a whole-session figure; in mixed review it spans modes.
            bestCombo: state.bestCombo,
            ...(testPassed === null ? {} : { passed: testPassed }),
          });
        }
      } catch {
        // Same reasoning as in `grade`: never lose the summary to storage.
      }

      set({ phase: 'summary', testPassed, unlockedLevel });
    },

    reset() {
      clearAutoAdvance();
      clearPartTimers();
      getAudioEngine().stopAll();
      set({ ...freshSession, phase: 'idle', isPlaying: false });
    },
  };
});
