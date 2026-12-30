'use client';

import { cn } from '@/lib/cn';

export interface ChoiceCardOption<T extends string> {
  value: T;
  label: string;
  detail?: string;
}

/** A set of large radio buttons. Native radios, so arrow keys work. */
export function ChoiceCards<T extends string>({
  name,
  legend,
  options,
  value,
  onChange,
  columns = 1,
}: {
  name: string;
  legend: string;
  options: readonly ChoiceCardOption<T>[];
  value: T | null;
  onChange(value: T): void;
  columns?: 1 | 2;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className={cn('grid gap-2', columns === 2 && 'grid-cols-2')}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'rounded-control bg-surface has-focus-visible:ring-primary/40 flex min-h-11 cursor-pointer items-center gap-3 border px-3.5 py-2.5 transition-colors duration-150 has-focus-visible:ring-2',
              value === option.value ? 'border-primary' : 'border-border hover:border-primary/40',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="accent-primary size-4 shrink-0"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium">{option.label}</span>
              {option.detail ? (
                <span className="text-muted block text-xs">{option.detail}</span>
              ) : null}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
