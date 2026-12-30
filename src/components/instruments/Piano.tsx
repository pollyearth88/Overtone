'use client';

import { useRef, useState, type KeyboardEvent } from 'react';

import { cn } from '@/lib/cn';
import { midiOf, noteFromMidi, noteLabel, type NoteName } from '@/lib/theory/notes';

export interface PianoHighlight {
  /** Any spelling: `Cb5` lights the key that sounds B4. */
  note: NoteName;
  /** Written under the key, e.g. the spelled name `C♭`. */
  label?: string;
}

/** A key marked after an answer. Always paired with an icon-free label strip or text elsewhere. */
export interface PianoMark {
  midi: number;
  tone: 'success' | 'danger';
}

export interface PianoProps {
  /** The lowest key. Should be a C, so the octave reads the usual way. */
  from?: NoteName;
  octaves?: 1 | 2;
  highlights?: readonly PianoHighlight[];
  /** Accessible description of what the keyboard is showing. */
  label?: string;
  className?: string;
  /**
   * Makes the keys playable. Called with the key's note on tap, click, or
   * Enter/Space on the focused key. Without it the piano is a picture.
   */
  onKeyPress?: (note: NoteName, midi: number) => void;
  /** Text printed on each key — a degree, solfège or note name. */
  keyLabel?: (midi: number) => string | null;
  /** Correct/wrong marks after an answer. */
  marks?: readonly PianoMark[];
  /** Keys whose answer isn't available yet: dimmed, and said in the key's name. */
  isLocked?: (midi: number) => boolean;
  disabled?: boolean;
}

/** Chroma of each black key, with the white key it sits after (0-6). */
const BLACK_KEYS: readonly { chroma: number; after: number }[] = [
  { chroma: 1, after: 0 },
  { chroma: 3, after: 1 },
  { chroma: 6, after: 3 },
  { chroma: 8, after: 4 },
  { chroma: 10, after: 5 },
];
const WHITE_CHROMAS = [0, 2, 4, 5, 7, 9, 11] as const;

// viewBox units; the SVG scales to its container's width.
const WHITE_W = 24;
const WHITE_H = 100;
const BLACK_W = 15;
const BLACK_H = 62;
const LABEL_H = 22;
/**
 * How wide a black key is to touch: 45px on a 360px phone, against 29px drawn.
 * Neighbouring black keys are 24 apart, so they never overlap. The white keys
 * give up some of their top, and keep all of the part below.
 */
const BLACK_HIT_W = 23;

interface KeyShape {
  midi: number;
  x: number;
  center: number;
  black: boolean;
}

function keyFill(key: KeyShape, lit: boolean, mark: PianoMark['tone'] | undefined): string {
  if (mark === 'success') return 'fill-success';
  if (mark === 'danger') return 'fill-danger';
  if (lit) return 'fill-accent-strong';
  return key.black ? 'fill-key-black' : 'fill-key-white';
}

function labelFill(key: KeyShape, lit: boolean, mark: PianoMark['tone'] | undefined): string {
  if (mark === 'success') return 'fill-success-tint';
  if (mark === 'danger') return 'fill-danger-tint';
  if (lit) return 'fill-accent-fg';
  return key.black ? 'fill-key-white' : 'fill-key-black';
}

/**
 * An SVG keyboard — a picture for the Chord Flashcards, an input for the
 * drills.
 *
 * **Display**: highlighting is by pitch, labelling by spelling. E♯ lights the F
 * key but is still written E♯, which is the whole point when the card is
 * about spelling. Those labels sit in a strip under the keys, because a black
 * key is too narrow for `F𝄪` at a readable size on a phone.
 *
 * **Input** (`onKeyPress`): every key is a button. One tab stop for the whole
 * keyboard (roving focus): arrows move between keys in pitch order, Home/End
 * jump to the ends, Enter or Space plays the focused key. Short labels
 * (`keyLabel`) are printed on the keys themselves.
 *
 * Colours are tokens only: `key-white` / `key-black` keep black keys dark in
 * both themes. A highlighted or marked key is never the only signal — the
 * flashcards label it underneath, the drill states the answer in words.
 */
export function Piano({
  from = 'C4',
  octaves = 2,
  highlights = [],
  label,
  className,
  onKeyPress,
  keyLabel,
  marks = [],
  isLocked,
  disabled = false,
}: PianoProps) {
  const low = midiOf(from);
  const whiteCount = octaves * 7;
  const width = whiteCount * WHITE_W;
  const interactive = onKeyPress !== undefined;
  const hasStrip = highlights.some((highlight) => highlight.label !== undefined);

  const lit = new Map<number, string | undefined>();
  for (const highlight of highlights) lit.set(midiOf(highlight.note), highlight.label);
  const marked = new Map(marks.map((mark) => [mark.midi, mark.tone]));

  const whites: KeyShape[] = Array.from({ length: whiteCount }, (_, index) => {
    const octave = Math.floor(index / 7);
    const midi = low + octave * 12 + (WHITE_CHROMAS[index % 7] ?? 0);
    return { midi, x: index * WHITE_W, center: index * WHITE_W + WHITE_W / 2, black: false };
  });

  const blacks: KeyShape[] = Array.from({ length: octaves }, (_, octave) =>
    BLACK_KEYS.map(({ chroma, after }) => {
      const x = (octave * 7 + after + 1) * WHITE_W - BLACK_W / 2;
      return { midi: low + octave * 12 + chroma, x, center: x + BLACK_W / 2, black: true };
    }),
  ).flat();

  /** Pitch order, for arrow-key navigation. */
  const ordered = [...whites, ...blacks].sort((a, b) => a.midi - b.midi);
  const [focusMidi, setFocusMidi] = useState<number>(low);
  const keyRefs = useRef(new Map<number, SVGGElement>());

  const moveFocus = (midi: number) => {
    setFocusMidi(midi);
    keyRefs.current.get(midi)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<SVGGElement>, key: KeyShape) => {
    const position = ordered.findIndex((candidate) => candidate.midi === key.midi);
    const go = (offset: number) => {
      const target = ordered[Math.max(0, Math.min(ordered.length - 1, position + offset))];
      if (target) moveFocus(target.midi);
    };
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        event.preventDefault();
        go(1);
        break;
      case 'ArrowLeft':
      case 'ArrowDown':
        event.preventDefault();
        go(-1);
        break;
      case 'Home':
        event.preventDefault();
        if (ordered[0]) moveFocus(ordered[0].midi);
        break;
      case 'End':
        event.preventDefault();
        if (ordered.at(-1)) moveFocus(ordered.at(-1)!.midi);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        // Keep the drill's own Space/Enter handlers from also firing.
        event.stopPropagation();
        if (!disabled) onKeyPress?.(noteFromMidi(key.midi), key.midi);
        break;
      default:
    }
  };

  const renderKey = (key: KeyShape) => {
    const isLit = lit.has(key.midi);
    const mark = marked.get(key.midi);
    const text = keyLabel?.(key.midi) ?? null;
    const locked = isLocked?.(key.midi) ?? false;
    const shape = key.black ? (
      <rect
        x={key.x}
        y={0.5}
        width={BLACK_W}
        height={BLACK_H}
        rx={2}
        className={cn(keyFill(key, isLit, mark), 'stroke-key-black')}
      />
    ) : (
      <rect
        x={key.x + 0.5}
        y={0.5}
        width={WHITE_W - 1}
        height={WHITE_H - 1}
        rx={3}
        className={cn(keyFill(key, isLit, mark), 'stroke-key-edge')}
      />
    );
    const onKey = text ? (
      <text
        x={key.center}
        y={key.black ? BLACK_H - 7 : WHITE_H - 9}
        textAnchor="middle"
        aria-hidden="true"
        className={cn(
          labelFill(key, isLit, mark),
          'pointer-events-none font-mono font-medium',
          key.black ? 'text-[8px]' : 'text-[9px]',
          locked && mark === undefined && 'opacity-35',
        )}
      >
        {text}
      </text>
    ) : null;

    if (!interactive) {
      return (
        <g key={key.midi}>
          {shape}
          {onKey}
        </g>
      );
    }

    const name = noteLabel(noteFromMidi(key.midi));
    return (
      <g
        key={key.midi}
        ref={(element) => {
          if (element) keyRefs.current.set(key.midi, element);
          else keyRefs.current.delete(key.midi);
        }}
        role="button"
        tabIndex={key.midi === focusMidi ? 0 : -1}
        aria-label={[name, text, locked ? 'locked' : null].filter(Boolean).join(', ')}
        aria-disabled={disabled || undefined}
        onClick={() => {
          setFocusMidi(key.midi);
          if (!disabled) onKeyPress(noteFromMidi(key.midi), key.midi);
        }}
        onKeyDown={(event) => onKeyDown(event, key)}
        className={cn(
          'cursor-pointer outline-none',
          'focus-visible:[&>rect]:stroke-primary focus-visible:[&>rect]:stroke-[2.5]',
          disabled && 'cursor-not-allowed',
        )}
      >
        {shape}
        {key.black ? (
          <path
            data-hit
            d={`M${key.center - BLACK_HIT_W / 2} 0h${BLACK_HIT_W}v${BLACK_H + 1}h-${BLACK_HIT_W}z`}
            className="fill-transparent"
          />
        ) : null}
        {onKey}
      </g>
    );
  };

  const stripLabels = [...whites, ...blacks].filter(({ midi }) => lit.get(midi) !== undefined);
  const height = WHITE_H + (hasStrip || !interactive ? LABEL_H : 1);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role={interactive ? 'group' : 'img'}
      aria-label={label ?? 'Piano keyboard'}
      className={cn('block h-auto w-full touch-manipulation select-none', className)}
    >
      {whites.map(renderKey)}
      {blacks.map(renderKey)}
      {stripLabels.map(({ midi, center }) => (
        <text
          key={midi}
          x={center}
          y={WHITE_H + LABEL_H - 6}
          textAnchor="middle"
          className="fill-text font-mono text-[12px] font-medium"
        >
          {lit.get(midi)}
        </text>
      ))}
    </svg>
  );
}
