'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

import { LevelLadder } from './LevelLadder';
import { cn } from '@/lib/cn';
import { availableModes, modeBySlug } from '@/lib/modes/registry';

/**
 * The mode picker and the picked mode's ladder. Picked with `?mode=` so a drill's
 * close button can return to the ladder it came from.
 */
export function SkillLadders() {
  const modes = availableModes();
  const selected = modeBySlug(useSearchParams().get('mode') ?? '') ?? modes[0];

  return (
    <>
      <nav aria-label="Skills" className="-mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {modes.map((mode) => {
          const active = mode.id === selected?.id;
          return (
            <Link
              key={mode.id}
              href={`/learn?mode=${mode.slug}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors duration-150',
                active
                  ? 'bg-primary text-primary-fg border-primary'
                  : 'bg-surface border-border hover:border-primary/40',
              )}
            >
              {mode.name}
            </Link>
          );
        })}
      </nav>

      <div className="mt-4">{selected ? <LevelLadder mode={selected.id} /> : null}</div>
    </>
  );
}
