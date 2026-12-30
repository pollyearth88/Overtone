'use client';

import { useEffect, useRef } from 'react';

import { AnswerPanel } from './AnswerPanel';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatPill } from '@/components/ui/StatPill';
import {
  CheckIcon,
  ChevronRightIcon,
  FlameIcon,
  SpeakerIcon,
  TargetIcon,
  TrophyIcon,
  XIcon,
} from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import {
  EMPTY_SCORE,
  FLASHCARD_MODES,
  flashcardMode,
  scorePercent,
} from '@/lib/modes/chordFlashcards';
import { useFlashcardStore } from '@/lib/session/flashcardStore';

/**
 * Self-graded triad flashcards: read the chord, play it on your instrument,
 * then say whether you got it.
 */
export function ChordFlashcards() {
  const hydrated = useFlashcardStore((state) => state.hydrated);
  const mode = useFlashcardStore((state) => state.mode);
  const card = useFlashcardStore((state) => state.card);
  const phase = useFlashcardStore((state) => state.phase);
  const isPlaying = useFlashcardStore((state) => state.isPlaying);
  const score = useFlashcardStore((state) => state.scores[state.mode] ?? EMPTY_SCORE);

  const setMode = useFlashcardStore((state) => state.setMode);
  const gotIt = useFlashcardStore((state) => state.gotIt);
  const missedIt = useFlashcardStore((state) => state.missedIt);
  const showAnswer = useFlashcardStore((state) => state.showAnswer);
  const nextCard = useFlashcardStore((state) => state.nextCard);
  const hearIt = useFlashcardStore((state) => state.hearIt);
  const soundFailed = useFlashcardStore((state) => state.soundFailed);
  const resetScore = useFlashcardStore((state) => state.resetScore);

  const nextRef = useRef<HTMLButtonElement>(null);

  // Read the stored mode and deal. Leaving the tab closes the session.
  useEffect(() => {
    const store = useFlashcardStore.getState();
    store.hydrate();
    const onPageHide = () => void useFlashcardStore.getState().endSession();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      void useFlashcardStore.getState().endSession();
    };
  }, []);

  // The Missed button disappears on a miss; hand focus to what replaces it.
  useEffect(() => {
    if (phase === 'missed') nextRef.current?.focus();
  }, [phase]);

  /**
   * Desktop shortcuts, on `window` like the drill's. Handled keys are
   * `preventDefault`ed so a focused button does not also fire on Space/Enter.
   */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      const state = useFlashcardStore.getState();
      if (!state.card) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      // A focused button or link answers these itself.
      const onControl =
        event.target instanceof Element && event.target.closest('a, button, summary');
      if (onControl && (key === ' ' || key === 'Enter')) return;

      if (key === ' ') {
        event.preventDefault();
        state.showAnswer();
      } else if (key === 'ArrowRight' || key === 'g') {
        event.preventDefault();
        state.gotIt();
      } else if (key === 'ArrowLeft' || key === 'm') {
        event.preventDefault();
        state.missedIt();
      } else if (key === 'h') {
        event.preventDefault();
        if (state.phase !== 'front') void state.hearIt();
      } else if (key === 'Enter') {
        event.preventDefault();
        state.nextCard();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const percent = scorePercent(score);
  const revealed = phase !== 'front';

  return (
    <main id="main" className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Chord Flashcards</h1>
      <p className="text-muted mt-1 text-sm">
        Play each triad on your instrument, then say how it went. Nothing listens — it is your call,
        so these scores stay off the leaderboards.
      </p>

      <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Chord types">
        {FLASHCARD_MODES.map((option) => {
          const selected = hydrated && option.id === mode;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setMode(option.id)}
              className={cn(
                'rounded-control min-h-11 border px-3 py-2 text-sm font-medium transition-colors duration-150',
                selected
                  ? 'bg-primary text-primary-fg border-primary'
                  : 'border-border text-text hover:bg-track/60',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <StatPill
          label="Score"
          value={`${score.correct}/${score.total}${percent === null ? '' : ` · ${percent}%`}`}
          icon={<TargetIcon className="size-4" />}
        />
        <StatPill
          label="Streak"
          value={String(score.streak)}
          icon={<FlameIcon className="size-4" />}
        />
        <StatPill
          label="Best"
          value={String(score.best)}
          icon={<TrophyIcon className="size-4" />}
        />
        <Button
          variant="ghost"
          onClick={resetScore}
          disabled={score.total === 0}
          className="ml-auto"
          aria-label={`Reset score for ${flashcardMode(mode).label}`}
        >
          Reset score
        </Button>
      </div>

      {!hydrated || !card ? (
        <div
          className="border-border bg-surface rounded-card mt-4 min-h-40 animate-pulse border motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : (
        <>
          <Card className="mt-4 flex min-h-40 flex-col items-center justify-center text-center">
            <p className="text-muted font-mono text-xs tracking-wide uppercase">Play this chord</p>
            <p
              className="mt-2 text-4xl font-semibold tracking-tight"
              aria-live="polite"
              data-testid="chord-name"
            >
              {card.name}
            </p>
            <p className="text-muted mt-1 font-mono text-lg" aria-label={`Symbol ${card.symbol}`}>
              {card.symbol}
            </p>
          </Card>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {phase === 'missed' ? (
              <Button ref={nextRef} size="lg" className="col-span-2" onClick={nextCard}>
                Next card
                <ChevronRightIcon className="size-5" />
              </Button>
            ) : (
              <>
                <Button size="lg" onClick={gotIt}>
                  <CheckIcon className="size-5" />
                  Got it
                </Button>
                <Button size="lg" variant="outline" onClick={missedIt}>
                  <XIcon className="size-5" />
                  Missed it
                </Button>
              </>
            )}

            {revealed ? (
              <Button
                size="lg"
                variant="outline"
                className="col-span-2 sm:col-span-1"
                onClick={() => void hearIt()}
                aria-pressed={isPlaying ? true : undefined}
              >
                <SpeakerIcon className="size-5" />
                {isPlaying ? 'Playing…' : soundFailed ? 'Try the sound again' : 'Hear it'}
              </Button>
            ) : (
              <Button
                size="lg"
                variant="outline"
                className="col-span-2 sm:col-span-1"
                onClick={showAnswer}
              >
                Show answer
              </Button>
            )}
          </div>

          {revealed ? (
            <div className="mt-3">
              <AnswerPanel card={card} missed={phase === 'missed'} />
            </div>
          ) : null}

          <p className="text-muted mt-4 hidden text-center text-xs sm:block">
            Space shows the answer · → or G got it · ← or M missed it · H hears it · Enter for next
            after a miss
          </p>
        </>
      )}
    </main>
  );
}
