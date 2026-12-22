'use client';

import { CheckIcon, XIcon } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import type { ChoiceDescription } from '@/lib/modes/registry';

export interface SlotRowProps {
  /** How many slots the question has. */
  count: number;
  /** What the user has entered so far. */
  entered: readonly string[];
  /** After grading: the right answer per slot. `null` while still asking. */
  correct: readonly string[] | null;
  describe: (choiceId: string) => ChoiceDescription;
  /** Slot sounding right now during a replay, lit in time with it. */
  activePart?: number | null;
  /** After grading, tapping a slot replays just that part. */
  onPlayPart?: (index: number) => void;
  /** e.g. `Chord` or `Note`, for the accessible names. */
  partName: string;
}

/**
 * The answer slots of a multi-part question — four chords of a progression,
 * the notes of a dictated melody.
 *
 * While asking, slots fill left to right and the next empty one is outlined.
 * After grading, each slot shows the right answer with a check or an X (never
 * colour alone) and, when it was wrong, what was entered instead. Each graded
 * slot is a button that replays just that part — the spec's "replay any single
 * note" — and the slot that is sounding during a full replay is lit.
 */
export function SlotRow({
  count,
  entered,
  correct,
  describe,
  activePart = null,
  onPlayPart,
  partName,
}: SlotRowProps) {
  const graded = correct !== null;

  return (
    <ol className="flex flex-wrap justify-center gap-2" aria-label={`${partName}s`}>
      {Array.from({ length: count }, (_, index) => {
        const value = entered[index];
        const right = correct?.[index];
        const isRight = graded && value === right;
        const isNext = !graded && index === entered.length;
        const lit = activePart === index;
        const shown =
          graded && right !== undefined ? describe(right) : value ? describe(value) : null;

        const body = (
          <>
            {graded ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-1 right-1 flex size-4 items-center justify-center rounded-full',
                  isRight ? 'bg-success text-success-tint' : 'bg-danger text-danger-tint',
                )}
              >
                {isRight ? <CheckIcon className="size-2.5" /> : <XIcon className="size-2.5" />}
              </span>
            ) : null}
            <span className="font-mono text-lg leading-none font-medium">
              {shown ? shown.label : '·'}
            </span>
            {graded && !isRight ? (
              // Not struck through: a line through a lone "I" or "V" makes it
              // unreadable. "you: IV" says the same thing legibly.
              <span className="text-danger font-mono text-[11px] leading-none">
                you: {value ? describe(value).label : '—'}
              </span>
            ) : shown?.sublabel ? (
              <span className="text-muted text-[10px] leading-none">{shown.sublabel}</span>
            ) : null}
          </>
        );

        const name = graded
          ? `${partName} ${index + 1}: ${right ? describe(right).label : ''}, ${
              isRight ? 'correct' : `you entered ${value ? describe(value).label : 'nothing'}`
            }${onPlayPart ? ', play it' : ''}`
          : `${partName} ${index + 1}: ${value ? describe(value).label : 'empty'}`;

        const className = cn(
          'rounded-control relative flex min-h-14 min-w-14 flex-col items-center justify-center gap-1 border px-2',
          !graded && (value ? 'bg-surface border-border' : 'border-border border-dashed'),
          isNext && 'border-primary border-solid',
          graded && (isRight ? 'bg-success-tint border-success' : 'bg-danger-tint border-danger'),
          lit && 'ring-primary ring-2',
        );

        return (
          <li key={index}>
            {graded && onPlayPart ? (
              <button
                type="button"
                className={cn(className, 'hover:border-primary')}
                onClick={() => onPlayPart(index)}
                aria-label={name}
              >
                {body}
              </button>
            ) : (
              <div className={className} aria-label={name} role="group">
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
