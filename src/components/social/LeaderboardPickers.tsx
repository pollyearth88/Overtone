'use client';

import { useId } from 'react';

import { cn } from '@/lib/cn';
import type { Board } from '@/lib/social/client';
import type { BoardChoice, BoardFilter } from '@/lib/social/leaderboard';

const BOARD_OPTIONS: readonly { value: Board; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This week' },
  { value: 'all', label: 'All time' },
];

const FILTER_OPTIONS: readonly { value: BoardFilter; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'friends', label: 'Friends' },
];

/** One row of joined-up radio buttons. Native radios, so arrow keys work. */
function Segments<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="border-border bg-surface rounded-control border">
      <legend className="sr-only">{legend}</legend>
      <div className="flex">
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'rounded-control has-focus-visible:ring-primary has-focus-visible:ring-offset-bg relative flex min-h-11 flex-1 cursor-pointer items-center justify-center px-2 text-sm transition-colors duration-150 has-focus-visible:ring-2 has-focus-visible:ring-offset-2',
              value === option.value
                ? 'bg-primary text-primary-fg font-medium'
                : 'hover:bg-track/60',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LeaderboardPickers({
  board,
  filter,
  onChoose,
}: BoardChoice & { onChoose: (choice: BoardChoice) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <Segments
        legend="Scores from"
        options={BOARD_OPTIONS}
        value={board}
        onChange={(next) => onChoose({ board: next, filter })}
      />
      <Segments
        legend="Players"
        options={FILTER_OPTIONS}
        value={filter}
        onChange={(next) => onChoose({ board, filter: next })}
      />
    </div>
  );
}
