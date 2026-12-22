import Link from 'next/link';

import { LevelLadder } from '@/components/learn/LevelLadder';
import { cn } from '@/lib/cn';
import { availableModes, modeBySlug } from '@/lib/modes/registry';

interface PageProps {
  searchParams: Promise<{ mode?: string }>;
}

/**
 * Every skill and its ladder. One mode at a time, picked with `?mode=` so a
 * drill's close button can return to the ladder it came from.
 */
export default async function LearnPage({ searchParams }: PageProps) {
  const modes = availableModes();
  const selected = modeBySlug((await searchParams).mode ?? '') ?? modes[0];

  return (
    <main id="main" className="pt-2">
      <h1 className="text-2xl font-semibold tracking-tight">Learn</h1>
      <p className="text-muted mt-1 text-sm">
        Every skill and its level ladder — locked, unlocked and mastered.
      </p>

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
    </main>
  );
}
