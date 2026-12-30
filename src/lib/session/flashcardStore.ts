/**
 * The live chord-flashcard session.
 *
 * Zustand, like `drillStore`, because the card, the buttons and the keyboard
 * handler all drive the same state, and audio resolves outside any render.
 * The deck and score rules live in `lib/modes/chordFlashcards`; this file only
 * sequences them and records what happened.
 *
 * Two kinds of persistence, on purpose:
 *
 *  - **The last mode and the per-mode scores** go to localStorage. They are
 *    preferences and a running tally the user can reset, read synchronously on
 *    load — the same reasoning as `settings/store`. Answers are append-only,
 *    so "Reset score" could not be built on top of them anyway.
 *  - **Each graded card** is an answer through `DataStore`, inside a
 *    `chord-flashcards` practice session — so it works signed out, offline
 *    and synced exactly the way the drill does.
 */

import { create } from 'zustand';

import { getAudioEngine } from '../audio/ToneAudioEngine';
import { getDataStore } from '../data/activeStore';
import { summariseAnswers } from '../learning/mastery';
import {
  CHORD_FLASHCARDS_MODE,
  DEFAULT_FLASHCARD_MODE,
  EMPTY_SCORE,
  FLASHCARD_ROOT_OCTAVE,
  cardFromItemKey,
  cardsForMode,
  createDeck,
  dealNext,
  flashcardModeLevel,
  gradeScore,
  hearItEvents,
  isFlashcardModeId,
  parseScore,
  reinsertCurrent,
  type ChordCard,
  type DeckState,
  type FlashcardModeId,
  type FlashcardScore,
} from '../modes/chordFlashcards';

const STORAGE_KEY = 'overtone:chord-flashcards';

/**
 * `front` — just the chord name. `revealed` — the answer is showing but the
 * card is not graded yet. `missed` — graded wrong; the only way on is Next.
 */
export type FlashcardPhase = 'front' | 'revealed' | 'missed';

/** Stored on every answer: "got it" is the right answer, "missed" the wrong one. */
export const GOT_IT_ID = 'got';
export const MISSED_ID = 'missed';

type Scores = Partial<Record<FlashcardModeId, FlashcardScore>>;

interface Persisted {
  mode: FlashcardModeId;
  scores: Scores;
}

function readLocal(): Persisted {
  const fallback: Persisted = { mode: DEFAULT_FLASHCARD_MODE, scores: {} };
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return fallback;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const scores: Scores = {};
    if (typeof parsed.scores === 'object' && parsed.scores !== null) {
      for (const [id, score] of Object.entries(parsed.scores)) {
        if (isFlashcardModeId(id)) scores[id] = parseScore(score);
      }
    }
    return { mode: isFlashcardModeId(parsed.mode) ? parsed.mode : fallback.mode, scores };
  } catch {
    // Unparseable or blocked storage: start fresh rather than fail.
    return fallback;
  }
}

function writeLocal(value: Persisted): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Quota or private mode; the in-memory tally still works this visit.
  }
}

/** Monotonic clock for response times. */
function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function randomSeed(): string {
  return `f${Math.trunc(Math.random() * 0xffffffff)}`;
}

interface GradedCard {
  correct: boolean;
  responseMs: number;
}

interface FlashcardState {
  hydrated: boolean;
  mode: FlashcardModeId;
  scores: Scores;

  deck: DeckState | null;
  card: ChordCard | null;
  phase: FlashcardPhase;
  isPlaying: boolean;
  /** The last "Hear it" made no sound. Cleared by the next one. */
  soundFailed: boolean;

  /** Read localStorage and deal the first card. Only the first call does work. */
  hydrate(): void;
  /** Switch deck. Closes the running session and deals from the new mode. */
  setMode(mode: FlashcardModeId): void;
  gotIt(): void;
  missedIt(): void;
  showAnswer(): void;
  /** After a miss: move on. */
  nextCard(): void;
  /** Arpeggio then block chord. Call straight from a tap — it unlocks audio. */
  hearIt(): Promise<void>;
  /** Zero the current mode's score. History in the data layer is untouched. */
  resetScore(): void;
  /** Close the open session, if any. On leaving the tab and on mode change. */
  endSession(): Promise<void>;
}

export const useFlashcardStore = create<FlashcardState>((set, getState) => {
  /** When the current card went on the table, for `responseMs`. */
  let shownAt = 0;
  /**
   * The open session's id, started lazily on the first grade so that just
   * looking at the tab does not leave empty sessions behind. A promise, so two
   * quick grades share one session instead of racing to start two.
   */
  let session: Promise<string | null> | null = null;
  let graded: GradedCard[] = [];
  let bestStreak = 0;
  let streak = 0;

  const persist = () => {
    const { mode, scores } = getState();
    writeLocal({ mode, scores });
  };

  const freshDeck = (mode: FlashcardModeId): DeckState =>
    createDeck(
      cardsForMode(mode).map((card) => card.itemKey),
      randomSeed(),
    );

  /** Deal from `deck` and put that card on the table. */
  const deal = (deck: DeckState) => {
    const next = dealNext(deck);
    shownAt = now();
    set({
      deck: next,
      card: next.current === null ? null : cardFromItemKey(next.current),
      phase: 'front',
    });
  };

  const ensureSession = (): Promise<string | null> => {
    if (session) return session;
    const { mode, deck } = getState();
    session = getDataStore()
      .startSession({
        mode: CHORD_FLASHCARDS_MODE,
        level: flashcardModeLevel(mode),
        kind: 'practice',
        seed: deck?.seed ?? randomSeed(),
        // Open-ended, so the closest honest number is one pass of the deck.
        questionCount: Math.max(1, deck?.itemKeys.length ?? 1),
      })
      .then((record) => record.id)
      // A storage failure must not stop the drill. Answers just go unrecorded.
      .catch(() => null);
    return session;
  };

  /** Score it, record it. Recording runs in the background and never throws. */
  const grade = (correct: boolean) => {
    const { mode, scores, card } = getState();
    if (!card) return;

    const responseMs = Math.max(0, Math.round(now() - shownAt));
    const nextScores = { ...scores, [mode]: gradeScore(scores[mode] ?? EMPTY_SCORE, correct) };
    set({ scores: nextScores });
    persist();

    graded.push({ correct, responseMs });
    streak = correct ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);

    const level = flashcardModeLevel(mode);
    void ensureSession()
      .then((sessionId) => {
        if (!sessionId) return;
        return getDataStore().recordAnswer({
          sessionId,
          mode: CHORD_FLASHCARDS_MODE,
          level,
          itemKey: card.itemKey,
          chosenId: correct ? GOT_IT_ID : MISSED_ID,
          correctId: GOT_IT_ID,
          correct,
          responseMs,
          instrument: getAudioEngine().getInstrument(),
          octave: FLASHCARD_ROOT_OCTAVE,
          // No key in this drill; the chord itself is the nearest equivalent.
          keyId: `${card.root}-${card.quality}`,
        });
      })
      .catch(() => undefined);
  };

  return {
    hydrated: false,
    mode: DEFAULT_FLASHCARD_MODE,
    scores: {},
    deck: null,
    card: null,
    phase: 'front',
    isPlaying: false,
    soundFailed: false,

    hydrate() {
      if (getState().hydrated) return;
      const { mode, scores } = readLocal();
      set({ hydrated: true, mode, scores });
      deal(freshDeck(mode));
    },

    setMode(mode) {
      if (mode === getState().mode && getState().deck) return;
      void getState().endSession();
      getAudioEngine().stopAll();
      set({ mode });
      persist();
      deal(freshDeck(mode));
    },

    gotIt() {
      const { deck, phase } = getState();
      if (!deck || phase === 'missed') return;
      grade(true);
      deal(deck);
    },

    missedIt() {
      const { deck, phase } = getState();
      if (!deck || phase === 'missed') return;
      grade(false);
      set({ deck: reinsertCurrent(deck), phase: 'missed' });
    },

    showAnswer() {
      if (getState().phase === 'front') set({ phase: 'revealed' });
    },

    nextCard() {
      const { deck, phase } = getState();
      if (!deck || phase !== 'missed') return;
      getAudioEngine().stopAll();
      deal(deck);
    },

    async hearIt() {
      const { card } = getState();
      if (!card) return;
      const engine = getAudioEngine();
      // `unlock()` before any await: iOS only starts audio inside the tap.
      const unlocking = engine.unlock();
      set({ isPlaying: true, soundFailed: false });
      try {
        await unlocking;
        engine.stopAll();
        await engine.playSequence(hearItEvents(card));
      } catch {
        set({ soundFailed: true });
      } finally {
        set({ isPlaying: false });
      }
    },

    resetScore() {
      const { mode, scores } = getState();
      set({ scores: { ...scores, [mode]: EMPTY_SCORE } });
      persist();
    },

    async endSession() {
      const open = session;
      const answers = graded;
      const best = bestStreak;
      session = null;
      graded = [];
      bestStreak = 0;
      streak = 0;
      if (!open) return;

      const sessionId = await open;
      if (!sessionId || answers.length === 0) return;
      const summary = summariseAnswers(answers);
      try {
        await getDataStore().finishSession(sessionId, {
          correctCount: summary.correct,
          accuracy: summary.accuracy,
          medianMs: summary.medianMs,
          bestCombo: best,
        });
      } catch {
        // Left open; the answers are already stored.
      }
    },
  };
});
