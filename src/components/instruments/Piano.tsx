import { cn } from '@/lib/cn';
import { midiOf, type NoteName } from '@/lib/theory/notes';

export interface PianoHighlight {
  /** Any spelling: `Cb5` lights the key that sounds B4. */
  note: NoteName;
  /** Written under the key, e.g. the spelled name `C♭`. */
  label?: string;
}

export interface PianoProps {
  /** The lowest key. Should be a C, so the octave reads the usual way. */
  from?: NoteName;
  octaves?: 1 | 2;
  highlights?: readonly PianoHighlight[];
  /** Accessible description of what the keyboard is showing. */
  label?: string;
  className?: string;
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
const BLACK_W = 14;
const BLACK_H = 62;
const LABEL_H = 22;

/**
 * An SVG keyboard. Display only for now — highlighted keys and their labels.
 *
 * Highlighting is by pitch, labelling by spelling: E♯ lights the F key but is
 * still written E♯, which is the whole point when the card is about spelling.
 * Labels sit in a strip under the keys rather than on them, because a black
 * key is too narrow for `F𝄪` at a readable size on a phone.
 *
 * Colours are tokens only. A highlighted key uses `accent-strong` and is never
 * the only signal — it always carries a label too when one is given.
 */
export function Piano({ from = 'C4', octaves = 2, highlights = [], label, className }: PianoProps) {
  const low = midiOf(from);
  const whiteCount = octaves * 7;
  const width = whiteCount * WHITE_W;

  const lit = new Map<number, string | undefined>();
  for (const highlight of highlights) lit.set(midiOf(highlight.note), highlight.label);

  const whites = Array.from({ length: whiteCount }, (_, index) => {
    const octave = Math.floor(index / 7);
    const midi = low + octave * 12 + (WHITE_CHROMAS[index % 7] ?? 0);
    return { midi, x: index * WHITE_W, center: index * WHITE_W + WHITE_W / 2 };
  });

  const blacks = Array.from({ length: octaves }, (_, octave) =>
    BLACK_KEYS.map(({ chroma, after }) => {
      const x = (octave * 7 + after + 1) * WHITE_W - BLACK_W / 2;
      return { midi: low + octave * 12 + chroma, x, center: x + BLACK_W / 2 };
    }),
  ).flat();

  const labels = [...whites, ...blacks].filter(({ midi }) => lit.get(midi) !== undefined);

  return (
    <svg
      viewBox={`0 0 ${width} ${WHITE_H + LABEL_H}`}
      role="img"
      aria-label={label ?? 'Piano keyboard'}
      className={cn('block h-auto w-full', className)}
    >
      {whites.map(({ midi, x }) => (
        <rect
          key={midi}
          x={x + 0.5}
          y={0.5}
          width={WHITE_W - 1}
          height={WHITE_H - 1}
          rx={3}
          className={cn(lit.has(midi) ? 'fill-accent-strong' : 'fill-surface', 'stroke-border')}
        />
      ))}
      {blacks.map(({ midi, x }) => (
        <rect
          key={midi}
          x={x}
          y={0.5}
          width={BLACK_W}
          height={BLACK_H}
          rx={2}
          className={cn(
            lit.has(midi) ? 'fill-accent-strong stroke-surface' : 'fill-text stroke-text',
          )}
        />
      ))}
      {labels.map(({ midi, center }) => (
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
