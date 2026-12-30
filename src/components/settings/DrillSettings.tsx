'use client';

/**
 * The drill preferences: auto-advance, its timing, the cadence gap, and which
 * instruments the drill may use.
 *
 * These four were hard-coded in `DEFAULT_DRILL_SETTINGS` through Phase 3, with
 * a TODO saying Phase 4's Settings page should own them. This is that.
 *
 * `useSettingsStore` writes localStorage synchronously and pushes to
 * `profiles.settings` in the background, so every control here takes effect on
 * the next question with no save button.
 */

import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { supportsHaptics } from '@/lib/haptics';
import { INSTRUMENTS, INSTRUMENT_IDS } from '@/lib/audio/instruments';
import { toggleInstrument, useSettingsStore } from '@/lib/settings/store';
import {
  ANSWER_INPUTS,
  AUTO_ADVANCE_MS_RANGE,
  CADENCE_GAP_MS_RANGE,
  INSTRUMENT_LABEL_MODES,
  type AnswerInput,
} from '@/lib/settings/types';
import { INSTRUMENT_LABEL_NAMES } from '@/lib/modes/instrumentLabels';
import { useIsHydrated } from '@/lib/hooks/useIsHydrated';

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(ms % 1000 === 0 ? 1 : 2)}s`;
}

function Toggle({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange(next: boolean): void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p className="text-muted mt-0.5 text-xs">{description}</p>
      </span>

      {/*
        A real checkbox, visually styled as a switch. `role="switch"` on a
        checkbox is the pairing screen readers handle best, and it keeps native
        keyboard behaviour (space to toggle) for free.
      */}
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className={cn(
          'relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border transition-colors duration-150',
          'focus-visible:ring-primary/40 focus-visible:ring-2 focus-visible:outline-none',
          'before:absolute before:top-0.5 before:left-0.5 before:size-4.5 before:rounded-full',
          'before:transition-transform before:duration-150 before:content-[""]',
          'motion-reduce:transition-none motion-reduce:before:transition-none',
          checked
            ? 'bg-primary border-primary before:bg-primary-fg before:translate-x-5'
            : 'bg-track border-border before:bg-surface',
        )}
      />
    </div>
  );
}

function Slider({
  id,
  label,
  description,
  value,
  range,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  value: number;
  range: { min: number; max: number; step: number };
  onChange(next: number): void;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <span className="text-muted font-mono text-xs">{seconds(value)}</span>
      </div>
      <p className="text-muted mt-0.5 text-xs">{description}</p>
      <input
        id={id}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        // The native thumb is the only control here below 44px. `py-4` gives
        // the input a 44px-tall hit area without changing how the track looks.
        className="accent-primary mt-2.5 w-full cursor-pointer py-4"
      />
    </div>
  );
}

const ANSWER_INPUT_NAMES: Record<AnswerInput, string> = {
  buttons: 'Buttons',
  piano: 'Piano',
  fretboard: 'Fretboard',
};

function RadioGroup<T extends string>({
  name,
  legend,
  description,
  options,
  labels,
  value,
  onChange,
}: {
  name: string;
  legend: string;
  description: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange(next: T): void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{legend}</legend>
      <p className="text-muted mt-0.5 text-xs">{description}</p>
      <div className="mt-2 flex flex-col gap-0.5">
        {options.map((option) => (
          <label
            key={option}
            className="rounded-control flex min-h-11 cursor-pointer items-center gap-3 px-1 py-2"
          >
            <input
              type="radio"
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              className="accent-primary size-5 shrink-0 cursor-pointer"
            />
            <span className="text-sm">{labels[option]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DrillSettings() {
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  // Settings live in localStorage, so the stored values are only knowable
  // after hydration. Rendering the defaults first and correcting them would
  // flash the wrong state on every load.
  const hydrated = useIsHydrated();

  if (!hydrated) {
    return (
      <div
        className="border-border bg-surface rounded-card min-h-64 animate-pulse border motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }

  const onlyOneInstrument = settings.instruments.length === 1;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="font-medium">Drills</h2>

        <div className="mt-4 flex flex-col gap-5">
          <Toggle
            id="auto-advance"
            label="Auto-advance"
            description="Move to the next question automatically after a correct answer."
            checked={settings.autoAdvance}
            onChange={(autoAdvance) => update({ autoAdvance })}
          />

          {settings.autoAdvance ? (
            <Slider
              id="auto-advance-ms"
              label="Hold feedback for"
              description="Long enough to read the degree and its feel, before the next question."
              value={settings.autoAdvanceMs}
              range={AUTO_ADVANCE_MS_RANGE}
              onChange={(autoAdvanceMs) => update({ autoAdvanceMs })}
            />
          ) : null}

          <Slider
            id="cadence-gap-ms"
            label="Gap after the cadence"
            description="Silence between the key reference and the note you have to name."
            value={settings.cadenceGapMs}
            range={CADENCE_GAP_MS_RANGE}
            onChange={(cadenceGapMs) => update({ cadenceGapMs })}
          />

          {supportsHaptics() ? (
            <Toggle
              id="haptics"
              label="Vibrate on answers"
              description="A light buzz when you answer, and a longer one when it’s wrong."
              checked={settings.haptics}
              onChange={(haptics) => update({ haptics })}
            />
          ) : null}
        </div>
      </Card>

      <Card>
        <h2 className="font-medium">Piano and fretboard</h2>
        <div className="mt-4 flex flex-col gap-5">
          <RadioGroup
            name="instrument-labels"
            legend="Labels on keys and frets"
            description="What the on-screen piano and fretboard show, relative to the question's key."
            options={INSTRUMENT_LABEL_MODES}
            labels={INSTRUMENT_LABEL_NAMES}
            value={settings.instrumentLabels}
            onChange={(instrumentLabels) => update({ instrumentLabels })}
          />
          <RadioGroup
            name="answer-input"
            legend="Answer scale degrees and dictation with"
            description="You can also switch inside the drill."
            options={ANSWER_INPUTS}
            labels={ANSWER_INPUT_NAMES}
            value={settings.answerInput}
            onChange={(answerInput) => update({ answerInput })}
          />
        </div>
      </Card>

      <Card>
        <fieldset>
          <legend className="font-medium">Instruments in drills</legend>
          <p className="text-muted mt-1.5 text-xs">
            The drill rotates between these so you cannot learn a timbre instead of a pitch. The key
            reference always plays on piano.
          </p>

          <div className="mt-3.5 flex flex-col gap-1">
            {INSTRUMENT_IDS.map((id) => {
              const checked = settings.instruments.includes(id);
              // The last one cannot be unchecked: a drill with no instruments
              // cannot generate a question at all. Disabling it says so,
              // rather than letting the tap do nothing.
              const locked = checked && onlyOneInstrument;

              return (
                <label
                  key={id}
                  className={cn(
                    'rounded-control flex min-h-11 cursor-pointer items-center gap-3 px-1 py-2',
                    locked && 'cursor-not-allowed',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={() => toggleInstrument(id)}
                    className="accent-primary size-5 shrink-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span className="text-sm">{INSTRUMENTS[id].label}</span>
                  {locked ? (
                    <span className="text-muted ml-auto text-xs">keep at least one</span>
                  ) : null}
                </label>
              );
            })}
          </div>

          <p className="text-muted mt-2 text-xs">
            These are a preference, not a limit: if a level needs a range none of them can reach,
            the drill substitutes an instrument that can rather than failing.
          </p>
        </fieldset>
      </Card>
    </div>
  );
}
