'use client';

import { useRef, useState, type KeyboardEvent } from 'react';

import { cn } from '@/lib/cn';
import {
  FRET_COUNT,
  INLAY_FRETS,
  STANDARD_TUNING,
  fretMidi,
  type FretPosition,
} from '@/lib/theory/fretboard';
import { noteFromMidi, noteLabel, type NoteName } from '@/lib/theory/notes';

export interface FretMark extends FretPosition {
  tone: 'success' | 'danger';
}

export interface FretboardProps {
  /** Called with the note at a tapped position. */
  onPlay?: (note: NoteName, midi: number, position: FretPosition) => void;
  /** Text shown at each position — a degree, solfège or note name. */
  positionLabel?: (midi: number) => string | null;
  /** Notes whose answer isn't available yet: dimmed, and said in the position's name. */
  isLocked?: (midi: number) => boolean;
  marks?: readonly FretMark[];
  disabled?: boolean;
  label?: string;
  className?: string;
}

// viewBox units. Cells are drawn 44 units square and the SVG is never
// rendered narrower than its viewBox width, so every position is ≥44px.
const OPEN_W = 44;
const FRET_W = 44;
const STRING_GAP = 44;
const TOP = 6;
const NUMBERS_H = 18;
const STRINGS = STANDARD_TUNING.length;
const WIDTH = OPEN_W + FRET_COUNT * FRET_W;
const BOARD_H = STRINGS * STRING_GAP;
const HEIGHT = TOP + BOARD_H + NUMBERS_H;

const key = ({ string, fret }: FretPosition) => `${string}:${fret}`;

/**
 * Six strings, frets 0–12, standard tuning — drawn as tab is, high E on top.
 *
 * Every position is a button: tap or click it, or move with the arrow keys
 * (left/right along a string, up/down across strings) and press Enter or
 * Space. One tab stop for the whole board.
 *
 * Wider than a phone, deliberately: twelve frets at 44px each is the only way
 * to keep every target at the project's minimum size, so the board scrolls
 * sideways inside its container instead of shrinking.
 */
export function Fretboard({
  onPlay,
  positionLabel,
  isLocked,
  marks = [],
  disabled = false,
  label,
  className,
}: FretboardProps) {
  const [focus, setFocus] = useState<FretPosition>({ string: 1, fret: 0 });
  const refs = useRef(new Map<string, SVGGElement>());
  const marked = new Map(marks.map((mark) => [key(mark), mark.tone]));

  const moveTo = (position: FretPosition) => {
    const next = {
      string: Math.max(1, Math.min(STRINGS, position.string)),
      fret: Math.max(0, Math.min(FRET_COUNT, position.fret)),
    };
    setFocus(next);
    refs.current.get(key(next))?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<SVGGElement>, position: FretPosition) => {
    const moves: Record<string, FretPosition> = {
      ArrowRight: { ...position, fret: position.fret + 1 },
      ArrowLeft: { ...position, fret: position.fret - 1 },
      ArrowUp: { ...position, string: position.string - 1 },
      ArrowDown: { ...position, string: position.string + 1 },
      Home: { ...position, fret: 0 },
      End: { ...position, fret: FRET_COUNT },
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      moveTo(move);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      const midi = fretMidi(position);
      if (!disabled) onPlay?.(noteFromMidi(midi), midi, position);
    }
  };

  const cellX = (fret: number) => (fret === 0 ? 0 : OPEN_W + (fret - 1) * FRET_W);
  const cellW = (fret: number) => (fret === 0 ? OPEN_W : FRET_W);
  const stringY = (string: number) => TOP + (string - 0.5) * STRING_GAP;

  return (
    <div className={cn('-mx-1 overflow-x-auto px-1 pb-1', className)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="group"
        aria-label={label ?? 'Guitar fretboard, standard tuning, frets 0 to 12'}
        className="block h-auto touch-manipulation select-none"
        style={{ width: WIDTH, minWidth: WIDTH }}
      >
        <rect
          x={OPEN_W}
          y={TOP}
          width={WIDTH - OPEN_W}
          height={BOARD_H}
          rx={4}
          className="fill-track"
        />

        {INLAY_FRETS.map((fret) =>
          fret === 12 ? (
            [1.5, 4.5].map((row) => (
              <circle
                key={`${fret}-${row}`}
                cx={cellX(fret) + FRET_W / 2}
                cy={TOP + row * STRING_GAP}
                r={5}
                className="fill-border"
              />
            ))
          ) : (
            <circle
              key={fret}
              cx={cellX(fret) + FRET_W / 2}
              cy={TOP + BOARD_H / 2}
              r={5}
              className="fill-border"
            />
          ),
        )}

        {/* The nut, then the frets. */}
        <rect x={OPEN_W - 3} y={TOP} width={4} height={BOARD_H} className="fill-muted" />
        {Array.from({ length: FRET_COUNT }, (_, index) => (
          <rect
            key={index}
            x={OPEN_W + (index + 1) * FRET_W - 1}
            y={TOP}
            width={2}
            height={BOARD_H}
            className="fill-border"
          />
        ))}

        {STANDARD_TUNING.map((open, index) => (
          <line
            key={open}
            x1={0}
            x2={WIDTH}
            y1={stringY(index + 1)}
            y2={stringY(index + 1)}
            // Lower strings are drawn thicker, as they are.
            strokeWidth={1 + index * 0.35}
            className="stroke-muted"
          />
        ))}

        {STANDARD_TUNING.map((_, stringIndex) =>
          Array.from({ length: FRET_COUNT + 1 }, (_, fret) => {
            const position = { string: stringIndex + 1, fret };
            const midi = fretMidi(position);
            const tone = marked.get(key(position));
            const text = positionLabel?.(midi) ?? null;
            const locked = isLocked?.(midi) ?? false;
            const x = cellX(fret);
            const width = cellW(fret);
            const cx = x + width / 2;
            const cy = stringY(position.string);
            const focused = focus.string === position.string && focus.fret === fret;

            return (
              <g
                key={key(position)}
                ref={(element) => {
                  if (element) refs.current.set(key(position), element);
                  else refs.current.delete(key(position));
                }}
                role="button"
                tabIndex={focused ? 0 : -1}
                aria-label={`String ${position.string}, ${fret === 0 ? 'open' : `fret ${fret}`}: ${noteLabel(noteFromMidi(midi))}${text ? `, ${text}` : ''}${locked ? ', locked' : ''}`}
                aria-disabled={disabled || undefined}
                onClick={() => {
                  setFocus(position);
                  if (!disabled) onPlay?.(noteFromMidi(midi), midi, position);
                }}
                onKeyDown={(event) => onKeyDown(event, position)}
                className={cn(
                  'group cursor-pointer outline-none',
                  disabled && 'cursor-not-allowed',
                )}
              >
                {/* Transparent hit area: the whole 44×44 cell. */}
                <rect
                  x={x}
                  y={cy - STRING_GAP / 2}
                  width={width}
                  height={STRING_GAP}
                  className="group-focus-visible:stroke-primary fill-transparent group-focus-visible:stroke-2"
                />
                {tone ? (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={13}
                    className={tone === 'success' ? 'fill-success' : 'fill-danger'}
                  />
                ) : text ? (
                  <circle cx={cx} cy={cy} r={11} className="fill-surface stroke-border" />
                ) : null}
                {text ? (
                  <text
                    x={cx}
                    y={cy + 4}
                    textAnchor="middle"
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none font-mono text-[11px] font-medium',
                      tone === 'success'
                        ? 'fill-success-tint'
                        : tone === 'danger'
                          ? 'fill-danger-tint'
                          : 'fill-text',
                      locked && !tone && 'opacity-35',
                    )}
                  >
                    {text}
                  </text>
                ) : null}
              </g>
            );
          }),
        )}

        {Array.from({ length: FRET_COUNT + 1 }, (_, fret) => (
          <text
            key={fret}
            x={cellX(fret) + cellW(fret) / 2}
            y={HEIGHT - 4}
            textAnchor="middle"
            aria-hidden="true"
            className="fill-muted font-mono text-[10px]"
          >
            {fret === 0 ? 'open' : fret}
          </text>
        ))}
      </svg>
    </div>
  );
}
