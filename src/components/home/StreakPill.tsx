'use client';

import { FlameIcon } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import type { Streak } from '@/lib/streaks/streak';

/** Everything the pill's number leaves out, for screen readers and the tooltip. */
export function streakLabel(streak: Streak): string {
  const days = `${streak.current} day streak, best ${streak.best}`;
  const today = streak.activeToday ? 'Today counts.' : 'Practise today to add a day.';
  const freeze = streak.freezeAvailable
    ? 'Streak freeze available this week.'
    : 'This week’s streak freeze is used.';
  return `${days}. ${today} ${freeze}`;
}

export function StreakPill({ streak }: { streak: Streak | null }) {
  const label = streak ? streakLabel(streak) : 'Streak loading';
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-testid="streak-pill"
      className="border-border bg-surface inline-flex min-h-9 items-center gap-1.5 rounded-full border px-2.5 py-1"
    >
      <FlameIcon
        width={16}
        height={16}
        // Lit once today counts. The label says so in words.
        className={cn(streak?.activeToday ? 'text-accent' : 'text-muted')}
      />
      <span className="font-mono text-sm font-medium" aria-hidden="true">
        {streak ? streak.current : '–'}
      </span>
    </span>
  );
}
