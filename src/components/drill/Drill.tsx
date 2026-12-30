'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ChoiceGrid } from './ChoiceGrid';
import { DegreeGrid } from './DegreeGrid';
import { DrillSkeleton } from './DrillSkeleton';
import { DrillHeader } from './DrillHeader';
import { FeedbackBar } from './FeedbackBar';
import { PlayButton } from './PlayButton';
import { SessionSummary } from './SessionSummary';
import { SessionPanel } from './SessionPanel';
import { SlotRow } from './SlotRow';
import { SoundNotice } from './SoundNotice';
import { InputPicker, InstrumentInput } from './InstrumentInput';
import { MidiInput } from './MidiInput';
import { answerMarks } from '@/lib/modes/instrumentLabels';
import { useSettingsStore } from '@/lib/settings/store';
import { useDrillStore, type DrillKind } from '@/lib/session/drillStore';
import { getMode, type ModeDefinition } from '@/lib/modes/registry';
import { degreeForShortcut, numberFromKeyCode } from '@/lib/modes/degreeShortcuts';
import { indexFromKeyCode, indexShortcutLabel } from '@/lib/modes/choiceShortcuts';
import type { ModeId, Question } from '@/lib/modes/types';
import { cn } from '@/lib/cn';
import { noteFromMidi } from '@/lib/theory/notes';
import { ADAPTIVE_MIN_ACCURACY, ADAPTIVE_WINDOW } from '@/lib/learning/adaptive';

export interface DrillProps {
  mode: ModeId;
  level: number;
  kind: 'practice' | 'test';
}

/** The desktop's right-hand column. Important, to win over the grid's own `*:col-start-1`. */
const PANEL = 'lg:col-start-2! lg:row-span-9 lg:row-start-1';

/** Matches `--animate-shake` in globals.css. */
const SHAKE_MS = 320;

/** Which choice a key press means for this question, or `null`. */
function choiceForKey(
  definition: ModeDefinition,
  question: Question,
  event: KeyboardEvent,
): string | null {
  if (definition.shortcuts === 'degrees') {
    const number = numberFromKeyCode(event.code);
    if (number === null) return null;
    return degreeForShortcut(number, event.shiftKey, question.voicing.key.mode);
  }
  if (event.shiftKey) return null;
  const index = indexFromKeyCode(event.code);
  return index === null ? null : (question.choices[index]?.id ?? null);
}

/**
 * The drill screen, for every mode. The mode supplies its generator, answer
 * layout and feedback text through its `ModeDefinition`; this component only
 * lays them out and wires the keyboard.
 */
export function Drill({ mode, level, kind }: DrillProps) {
  const definition = getMode(mode);
  const router = useRouter();
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({
    id: null,
    nonce: 0,
  });

  const start = useDrillStore((state) => state.start);
  const reset = useDrillStore((state) => state.reset);

  // One session per mount. `reset` on unmount stops any audio still sounding.
  useEffect(() => {
    void start({ mode, level, kind });
    return () => reset();
  }, [start, reset, mode, level, kind]);

  useDrillKeyboard(setShake);

  const close = () => {
    reset();
    router.push(`/learn?mode=${definition.slug}`);
  };

  return (
    <DrillBody
      title={definition.name}
      level={level}
      kind={kind}
      maxLevel={definition.generator.maxLevel}
      shake={shake}
      setShake={setShake}
      onClose={close}
      onRestart={(nextKind) => void start({ mode, level, kind: nextKind })}
    />
  );
}

type ShakeState = { id: string | null; nonce: number };
type SetShake = (update: (previous: ShakeState) => ShakeState) => void;

/**
 * Keyboard shortcuts, registered on `window` because the drill has nothing that
 * holds focus. Space replays the question, C the reference, Enter checks or
 * advances, Backspace takes back a slot; everything else is the mode's
 * answer scheme. Each question's own mode decides, so mixed review works.
 */
export function useDrillKeyboard(setShake: SetShake) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Shift is part of the degree chord, so only the other modifiers bail.
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
        // The Buttons / Piano / Fretboard picker keeps focus after a click. Its own
        // keys are Space and the arrows; the rest still answer.
        if (tag === 'INPUT') {
          if ((target as HTMLInputElement).type !== 'radio' || event.key === ' ') return;
        }
        // A focused button or link already answers these itself.
        if ((event.key === 'Enter' || event.key === ' ') && target.closest('a, button')) return;
      }

      const state = useDrillStore.getState();
      const current = state.questions[state.index];
      if (!current) return;
      const definition = getMode(current.mode);

      if (event.key === ' ') {
        event.preventDefault();
        void state.replayNote();
        return;
      }
      if ((event.key === 'c' || event.key === 'C') && definition.referenceLabel) {
        event.preventDefault();
        void state.replayCadence();
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        if (state.phase === 'feedback') void state.next();
        else if (current.parts && state.pending.length === current.parts.length) {
          void state.submitParts();
        }
        return;
      }
      if (event.key === 'Backspace') {
        if (current.parts) {
          event.preventDefault();
          state.undoPart();
        }
        return;
      }

      if (state.phase !== 'asking') return;

      const id = choiceForKey(definition, current, event);
      if (!id) return;
      const choice = current.choices.find((candidate) => candidate.id === id);
      // Not on this level at all: not our key press.
      if (!choice) return;

      event.preventDefault();

      if (choice.locked) {
        // Say "not yet" rather than silently swallowing the press.
        setShake((previous) => ({ id: choice.id, nonce: previous.nonce + 1 }));
        return;
      }

      void state.answer(choice.id);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setShake]);
}

export interface DrillBodyProps {
  title: string;
  level: number;
  kind: DrillKind;
  /** `null` for a session with no level test (mixed review, daily, challenge, placement). */
  maxLevel: number | null;
  /** Shown instead of the practice summary when the session ends. */
  summary?: ReactNode;
  shake: ShakeState;
  setShake: (value: ShakeState) => void;
  onClose: () => void;
  onRestart: (kind: 'practice' | 'test') => void;
  /** Where the practice summary leads. Defaults to Learn. */
  back?: { href: string; label: string };
}

/** Everything below the session lifecycle, shared by every kind of session. */
export function DrillBody({
  title,
  level,
  kind,
  maxLevel,
  summary,
  shake,
  setShake,
  onClose,
  onRestart,
  back,
}: DrillBodyProps) {
  const phase = useDrillStore((state) => state.phase);
  const storeMode = useDrillStore((state) => state.mode);
  const questions = useDrillStore((state) => state.questions);
  const index = useDrillStore((state) => state.index);
  const answers = useDrillStore((state) => state.answers);
  const total = useDrillStore((state) => state.total);
  const answerable = useDrillStore((state) => state.answerable);
  const pending = useDrillStore((state) => state.pending);
  const combo = useDrillStore((state) => state.combo);
  const bestCombo = useDrillStore((state) => state.bestCombo);
  const lastAnswer = useDrillStore((state) => state.lastAnswer);
  const unlockedChoice = useDrillStore((state) => state.unlockedChoice);
  const isPlaying = useDrillStore((state) => state.isPlaying);
  const sound = useDrillStore((state) => state.sound);
  const results = useDrillStore((state) => state.results);
  const playQuestion = useDrillStore((state) => state.playQuestion);
  const activePart = useDrillStore((state) => state.activePart);
  const settings = useDrillStore((state) => state.settings);
  const testPassed = useDrillStore((state) => state.testPassed);
  const unlockedLevel = useDrillStore((state) => state.unlockedLevel);

  const answer = useDrillStore((state) => state.answer);
  const undoPart = useDrillStore((state) => state.undoPart);
  const submitParts = useDrillStore((state) => state.submitParts);
  const passQuestion = useDrillStore((state) => state.passQuestion);
  const next = useDrillStore((state) => state.next);
  const finish = useDrillStore((state) => state.finish);
  const replayNote = useDrillStore((state) => state.replayNote);
  const replayCadence = useDrillStore((state) => state.replayCadence);
  const replayFeedback = useDrillStore((state) => state.replayFeedback);
  const playPart = useDrillStore((state) => state.playPart);
  const playTap = useDrillStore((state) => state.playTap);

  const answerInput = useSettingsStore((state) => state.settings.answerInput);
  const instrumentLabels = useSettingsStore((state) => state.settings.instrumentLabels);
  const updateSettings = useSettingsStore((state) => state.update);

  /** A short line under the instrument: "♭3 isn't unlocked yet". */
  const [notice, setNotice] = useState<{ text: string; nonce: number } | null>(null);
  /** The slot last tapped in feedback, tagged with its question. */
  const [inspected, setInspected] = useState<{ questionId: string; part: number } | null>(null);

  const question = questions[index];

  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 2200);
    return () => clearTimeout(timer);
  }, [notice]);

  // Clear the shake once its animation has run, so the class comes back off.
  useEffect(() => {
    if (shake.id === null) return;
    const timer = setTimeout(() => setShake({ id: null, nonce: 0 }), SHAKE_MS);
    return () => clearTimeout(timer);
  }, [shake, setShake]);

  /**
   * Plays whichever question has just become current.
   *
   * This is the *only* place a question is played automatically — the store
   * deliberately does not play on advancing, or every question after the first
   * would sound twice. Keyed on the question id so a re-render mid-question
   * does not replay it.
   */
  const questionId = question?.id;
  useEffect(() => {
    if (phase !== 'asking' || questionId === undefined) return;
    // After the question is on screen, so fetching its sounds can't hold it up.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => void useDrillStore.getState().playQuestion(), 0);
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [phase, questionId]);

  if (phase === 'error') {
    return (
      <main id="main" className="pt-2">
        <h1 className="text-xl font-semibold">This session didn’t start</h1>
        <p role="alert" className="text-muted mt-2 text-sm">
          Something it needs didn’t load. Check your connection and try again.
        </p>
        <div className="mt-4 flex gap-2">
          <Button onClick={() => onRestart(kind === 'test' ? 'test' : 'practice')}>
            Try again
          </Button>
          <Button variant="outline" onClick={onClose}>
            Go back
          </Button>
        </div>
      </main>
    );
  }

  if (phase === 'summary' && summary !== undefined) return <>{summary}</>;

  if (phase === 'summary') {
    return (
      <SessionSummary
        answers={answers}
        heading={
          maxLevel === null
            ? title
            : `${title} · level ${level} ${kind === 'test' ? 'test' : 'practice'}`
        }
        mode={maxLevel === null ? null : (questions[0]?.mode ?? null)}
        level={level}
        maxLevel={maxLevel}
        bestCombo={bestCombo}
        kind={kind === 'test' ? 'test' : 'practice'}
        passed={testPassed}
        unlockedLevel={unlockedLevel}
        onPracticeAgain={() => onRestart('practice')}
        onTakeTest={() => onRestart('test')}
        back={back}
      />
    );
  }

  if (phase === 'loading' || !question) {
    return (
      <DrillSkeleton prompt={storeMode === 'mixed' ? 'Mixed review' : getMode(storeMode).prompt} />
    );
  }

  const definition = getMode(question.mode);
  const parts = question.parts;
  const unlockedCount = question.choices.filter((choice) => !choice.locked).length;
  const lockedCount = question.choices.length - unlockedCount;
  const showFeedback = phase === 'feedback' && lastAnswer !== null;
  // Auto-advance handles the Next button on a correct answer, so showing one
  // would just race the timer.
  const showNextButton = showFeedback && !(lastAnswer.correct && settings.autoAdvance);
  const slotsFull = parts !== undefined && pending.length === parts.length;
  const instrumentInput =
    definition.instrumentInput && answerInput !== 'buttons' ? answerInput : null;

  /**
   * A note from the piano, the fretboard or a MIDI keyboard: it sounds (on
   * the instrument showing), and while asking it also answers — or fills the
   * next slot — if the degree it lands on is available. A MIDI keyboard can
   * turn the sound off, and only the first note of a chord answers.
   */
  const onInstrumentNote = (note: string, { sound = true, answers = true } = {}) => {
    if (sound) void playTap(note, instrumentInput === 'fretboard' ? 'guitar-acoustic' : 'piano');
    if (!answers || phase !== 'asking' || slotsFull) return;
    const id = definition.choiceForNote?.(question, note) ?? null;
    if (id === null) return;
    const choice = question.choices.find((candidate) => candidate.id === id);
    const name = definition.describe(id).label;
    if (!choice) {
      setNotice((previous) => ({
        text: `${name} isn't one of this level's answers`,
        nonce: (previous?.nonce ?? 0) + 1,
      }));
      return;
    }
    if (choice.locked) {
      setNotice((previous) => ({
        text: `${name} isn't unlocked yet`,
        nonce: (previous?.nonce ?? 0) + 1,
      }));
      return;
    }
    void answer(choice.id);
  };

  const gridProps = {
    choices: question.choices,
    onAnswer: (choiceId: string) => void answer(choiceId),
    disabled: phase !== 'asking' || slotsFull || !answerable,
    // A multi-part answer is shown in the slots, not on the grid.
    correctId: showFeedback && !parts ? lastAnswer.correctId : null,
    chosenId: showFeedback && !parts ? lastAnswer.chosenId : null,
    shakeId: shake.id,
    shakeNonce: shake.nonce,
  };

  const partScore =
    showFeedback && lastAnswer.parts
      ? {
          correct: lastAnswer.parts.filter((part) => part.correct).length,
          total: lastAnswer.parts.length,
        }
      : undefined;

  return (
    // One column on a phone. From 1024px the instrument, or how the session is
    // going, sits beside the question; `lg:col-start-2` is what moves it.
    <main
      id="main"
      data-wide
      className="flex min-h-[calc(100dvh-5rem)] flex-col gap-4 pt-1 lg:grid lg:min-h-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:grid-rows-[repeat(12,auto)] lg:items-start lg:gap-x-12 lg:*:col-start-1"
    >
      <DrillHeader
        questionNumber={index + 1}
        questionCount={total}
        combo={combo}
        onClose={onClose}
      />

      <div className="flex flex-wrap gap-2">
        {maxLevel === null ? <Chip>{definition.name}</Chip> : null}
        {definition.chips(question).map((chip) => (
          <Chip key={chip}>{chip}</Chip>
        ))}
        <Chip>
          {index + 1}/{total}
        </Chip>
        {kind === 'test' ? <Chip tone="accent">Level {level} test</Chip> : null}
      </div>

      <div className="flex flex-col items-center gap-3 py-2">
        <PlayButton
          // After a silent start, the whole question: the key as well as the note.
          onClick={() => void (sound === 'ready' ? replayNote() : playQuestion())}
          isPlaying={isPlaying}
          label={definition.replayLabel}
        />
        <SoundNotice sound={sound} onRetry={() => void playQuestion()} />
        {definition.referenceLabel ? (
          <Button
            variant="ghost"
            onClick={() => void replayCadence()}
            disabled={question.reference.length === 0}
          >
            {definition.referenceLabel}
          </Button>
        ) : null}
      </div>

      <h1 className="text-center text-lg font-semibold">{question.promptText}</h1>

      {parts ? (
        <div className="flex flex-col items-center gap-2">
          <SlotRow
            count={parts.length}
            entered={
              showFeedback ? (lastAnswer.parts?.map((part) => part.chosenId) ?? []) : pending
            }
            correct={showFeedback ? parts.map((part) => part.correctChoiceId) : null}
            describe={definition.describe}
            activePart={activePart}
            onPlayPart={
              showFeedback
                ? (part) => {
                    setInspected({ questionId: question.id, part });
                    void playPart(part);
                  }
                : undefined
            }
            partName={definition.partName ?? 'Part'}
          />
          {phase === 'asking' ? (
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={undoPart}
                disabled={pending.length === 0}
                aria-label="Undo the last entry"
              >
                Undo
              </Button>
              <Button onClick={() => void submitParts()} disabled={!slotsFull || !answerable}>
                Check
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {definition.instrumentInput ? (
        <InputPicker
          value={answerInput}
          onChange={(value) => updateSettings({ answerInput: value })}
        />
      ) : null}

      {instrumentInput ? (
        <div className="flex flex-col gap-1.5 lg:col-start-2! lg:row-span-3 lg:row-start-1">
          <InstrumentInput
            input={instrumentInput}
            musicalKey={question.voicing.key}
            labels={instrumentLabels}
            marks={
              showFeedback
                ? answerMarks(
                    question,
                    lastAnswer,
                    activePart ?? (inspected?.questionId === question.id ? inspected.part : null),
                  )
                : []
            }
            onNote={onInstrumentNote}
            isLocked={(midi) => {
              const id = definition.choiceForNote?.(question, noteFromMidi(midi)) ?? null;
              const choice = question.choices.find((candidate) => candidate.id === id);
              return choice === undefined || choice.locked === true;
            }}
          />
          <p role="status" aria-live="polite" className="text-muted min-h-4 text-center text-xs">
            {notice?.text ?? ''}
          </p>
        </div>
      ) : definition.shortcuts === 'degrees' ? (
        <DegreeGrid {...gridProps} keyMode={question.voicing.key.mode} />
      ) : (
        <ChoiceGrid {...gridProps} shortcutFor={(_, position) => indexShortcutLabel(position)} />
      )}

      {definition.instrumentInput ? (
        <MidiInput
          onNote={onInstrumentNote}
          notice={instrumentInput ? null : (notice?.text ?? '')}
        />
      ) : null}

      {lockedCount > 0 ? (
        <p className="text-muted text-center text-xs">
          {unlockedCount} of {question.choices.length} unlocked — get{' '}
          {Math.round(ADAPTIVE_MIN_ACCURACY * 100)}% over {ADAPTIVE_WINDOW} answers to unlock the
          next one
        </p>
      ) : null}

      <p className="text-muted touch:hidden text-center text-xs" data-shortcut-hint>
        {shortcutHint(definition, parts !== undefined)}
      </p>

      <aside
        aria-label="This session"
        className={cn('hidden lg:block', PANEL, instrumentInput && 'lg:row-start-4')}
      >
        <SessionPanel
          results={results}
          total={total}
          bestCombo={bestCombo}
          hideResults={kind === 'test' || kind === 'placement'}
        />
      </aside>

      <div className="mt-auto pt-2">
        {showFeedback ? (
          <div className="flex flex-col gap-2">
            <FeedbackBar
              correct={lastAnswer.correct}
              target={definition.describe(lastAnswer.correctId)}
              picked={definition.describe(lastAnswer.chosenId)}
              responseMs={lastAnswer.responseMs}
              revealText={question.revealText}
              partScore={partScore}
              unlockedChoice={unlockedChoice}
              onNext={() => void next()}
              showNext={showNextButton}
            />
            <Button variant="ghost" fullWidth onClick={() => void replayFeedback()}>
              Hear it again
            </Button>
          </div>
        ) : kind === 'placement' ? (
          <Button variant="outline" fullWidth onClick={() => void passQuestion()}>
            Not sure
          </Button>
        ) : kind === 'daily' ? (
          <p className="text-muted text-center text-xs">
            One attempt a day. Faster right answers score more.
          </p>
        ) : kind === 'challenge' ? (
          <p className="text-muted text-center text-xs">
            One attempt. Faster right answers score more.
          </p>
        ) : kind === 'test' ? (
          <p className="text-muted text-center text-xs">No feedback during a test</p>
        ) : (
          <Button variant="ghost" fullWidth onClick={() => void finish()}>
            End session early
          </Button>
        )}
      </div>
    </main>
  );
}

function shortcutHint(definition: ModeDefinition, multiPart: boolean): string {
  const answerKeys =
    definition.shortcuts === 'degrees'
      ? 'Number = degree · Shift = altered'
      : 'Keys in the corners answer';
  return [
    answerKeys,
    `Space replays the ${definition.questionNoun}`,
    definition.referenceNoun ? `C replays the ${definition.referenceNoun}` : null,
    multiPart ? 'Backspace undoes · Enter checks' : null,
    'Enter for next',
  ]
    .filter(Boolean)
    .join(' · ');
}
