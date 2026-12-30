import { TrophyIcon, XIcon } from '@/components/ui/icons';
import type { Outcome } from '@/lib/challenges/summary';
import { cn } from '@/lib/cn';

const TONES: Record<Outcome, string> = {
  won: 'bg-success-tint text-success',
  lost: 'bg-danger-tint text-danger',
  tied: 'bg-track text-text',
};

/** Decoration beside the words, which say the same thing. */
export function OutcomeMark({ outcome, small = false }: { outcome: Outcome; small?: boolean }) {
  const size = small ? 'size-4' : 'size-5';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full',
        small ? 'size-7' : 'size-8',
        TONES[outcome],
      )}
    >
      {outcome === 'won' ? (
        <TrophyIcon className={size} />
      ) : outcome === 'lost' ? (
        <XIcon className={size} />
      ) : (
        <span className="font-mono text-base leading-none">=</span>
      )}
    </span>
  );
}
