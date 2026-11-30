import { Piano } from '@/components/instruments/Piano';
import { XIcon } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { FLASHCARD_QUALITY_INFO, type ChordCard } from '@/lib/modes/chordFlashcards';
import { noteLabel } from '@/lib/theory/notes';

export interface AnswerPanelProps {
  card: ChordCard;
  /** Graded wrong: the drill's incorrect styling, and the "comes back" note. */
  missed: boolean;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The back of the card: the triad on a two-octave piano from C4, its spelling
 * and the interval formula for its quality.
 *
 * A miss borrows `FeedbackBar`'s wrong-answer look — danger tint, X icon and
 * words — so it reads as the same "not this time" the drill uses.
 */
export function AnswerPanel({ card, missed }: AnswerPanelProps) {
  const quality = FLASHCARD_QUALITY_INFO[card.quality];
  const spokenTones = card.tones.map(noteLabel).join(', ');

  return (
    <section
      aria-label={`Answer: ${card.name}`}
      role="status"
      aria-live="polite"
      className={cn(
        'rounded-card border p-4',
        missed ? 'bg-danger-tint border-danger/40' : 'bg-surface border-border',
      )}
    >
      {missed ? (
        <div className="mb-3 flex items-start gap-3">
          <span
            aria-hidden="true"
            className="bg-danger text-danger-tint mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full"
          >
            <XIcon className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="text-danger font-medium">Missed it — {card.name}</p>
            <p className="text-muted mt-0.5 text-sm">This one will come back in a few cards.</p>
          </div>
        </div>
      ) : null}

      <Piano
        from="C4"
        octaves={2}
        highlights={card.notes.map((note, index) => ({
          note,
          label: noteLabel(card.tones[index] ?? ''),
        }))}
        label={`Piano from C4, ${card.name} highlighted: ${spokenTones}`}
      />

      <p className="mt-3 font-mono text-xl font-medium" data-testid="chord-spelling">
        {card.spelling}
      </p>
      <p className="text-muted mt-1 text-sm">
        {capitalise(quality.name)}: <span className="font-mono">{card.formula}</span>
      </p>
    </section>
  );
}
