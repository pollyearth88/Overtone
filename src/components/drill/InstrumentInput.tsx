'use client';

import { Fretboard } from '@/components/instruments/Fretboard';
import { Piano } from '@/components/instruments/Piano';
import { cn } from '@/lib/cn';
import { positionsOfChroma } from '@/lib/theory/fretboard';
import { instrumentLabel, type ChromaMark } from '@/lib/modes/instrumentLabels';
import type { AnswerInput, InstrumentLabelMode } from '@/lib/settings/types';
import type { Key } from '@/lib/theory/keys';

/** The piano answers on one octave from C4: wide enough keys for a thumb. */
const PIANO_FROM = 'C4';
const PIANO_LOW_MIDI = 60;

export interface InstrumentInputProps {
  input: Exclude<AnswerInput, 'buttons'>;
  musicalKey: Key;
  labels: InstrumentLabelMode;
  marks: readonly ChromaMark[];
  onNote: (note: string) => void;
  isLocked?: (midi: number) => boolean;
  disabled?: boolean;
}

/**
 * The piano or fretboard as an answer pad. It reports the note played; which
 * degree that means is the mode's business (`ModeDefinition.choiceForNote`),
 * and playing the sound is the store's.
 */
export function InstrumentInput({
  input,
  musicalKey,
  labels,
  marks,
  onNote,
  isLocked,
  disabled = false,
}: InstrumentInputProps) {
  const label = (midi: number) => instrumentLabel(midi, musicalKey, labels);

  if (input === 'piano') {
    return (
      <Piano
        from={PIANO_FROM}
        octaves={1}
        onKeyPress={(note) => onNote(note)}
        keyLabel={label}
        isLocked={isLocked}
        marks={marks.map((mark) => ({ midi: PIANO_LOW_MIDI + mark.chroma, tone: mark.tone }))}
        disabled={disabled}
        label="Piano: play the note to answer"
      />
    );
  }

  return (
    <Fretboard
      onPlay={(note) => onNote(note)}
      positionLabel={label}
      isLocked={isLocked}
      marks={marks.flatMap((mark) =>
        positionsOfChroma(mark.chroma).map((position) => ({ ...position, tone: mark.tone })),
      )}
      disabled={disabled}
      label="Guitar fretboard: play the note to answer"
    />
  );
}

const OPTIONS: readonly { id: AnswerInput; label: string }[] = [
  { id: 'buttons', label: 'Buttons' },
  { id: 'piano', label: 'Piano' },
  { id: 'fretboard', label: 'Fretboard' },
];

export interface InputPickerProps {
  value: AnswerInput;
  onChange: (value: AnswerInput) => void;
}

/** Buttons / Piano / Fretboard — a native radio group, styled as a segmented control. */
export function InputPicker({ value, onChange }: InputPickerProps) {
  return (
    <fieldset className="flex justify-center">
      <legend className="sr-only">Answer with</legend>
      <div className="bg-track rounded-control inline-flex gap-1 p-1">
        {OPTIONS.map((option) => (
          <label
            key={option.id}
            className={cn(
              'rounded-control flex min-h-11 cursor-pointer items-center px-3.5 text-sm transition-colors duration-150',
              'has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-2',
              value === option.id ? 'bg-surface text-text font-medium shadow-sm' : 'text-text',
            )}
          >
            <input
              type="radio"
              name="answer-input"
              value={option.id}
              checked={value === option.id}
              onChange={() => onChange(option.id)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
