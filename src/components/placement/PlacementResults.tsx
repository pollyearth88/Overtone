'use client';

import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getDataStore } from '@/lib/data/activeStore';
import type { SkillProgress } from '@/lib/data/types';
import { applyPlacement, type PlacementSuggestion } from '@/lib/learning/placement';
import { getMode } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';

type Current = Partial<Record<ModeId, SkillProgress>>;

/** A suggested level per mode, each of which can be changed before saving. */
export function PlacementResults({
  suggestions,
  onDone,
}: {
  suggestions: readonly PlacementSuggestion[];
  onDone(): void;
}) {
  const [current, setCurrent] = useState<Current | null>(null);
  const [chosen, setChosen] = useState<Partial<Record<ModeId, number>>>({});
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');

  const heading = useRef<HTMLHeadingElement>(null);

  // Announces the change of screen, and undoes the drill's scroll position.
  useEffect(() => heading.current?.focus(), []);

  useEffect(() => {
    let cancelled = false;
    void getDataStore()
      .getAllSkillProgress()
      .then((all) => {
        if (!cancelled) setCurrent(Object.fromEntries(all.map((p) => [p.mode, p])));
      })
      .catch(() => {
        if (!cancelled) setState('error');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const levelFor = ({ mode, level }: PlacementSuggestion) =>
    chosen[mode] ?? Math.max(level, current?.[mode]?.level ?? 1);

  const save = async () => {
    if (!current) return;
    setState('saving');
    try {
      const store = getDataStore();
      for (const suggestion of suggestions) {
        const existing = current[suggestion.mode] ?? null;
        const next = applyPlacement(existing, suggestion.mode, levelFor(suggestion));
        if (next !== existing) await store.saveSkillProgress(next);
      }
      onDone();
    } catch {
      setState('error');
    }
  };

  return (
    <main id="main" className="flex flex-col gap-4 pt-4">
      <header>
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none"
        >
          Your starting levels
        </h1>
        <p className="text-muted mt-1 text-sm">
          Change any that look wrong. You can open other levels from Learn at any time.
        </p>
      </header>

      <ul className="flex flex-col gap-2.5">
        {suggestions.map((suggestion) => {
          const mode = getMode(suggestion.mode);
          const existing = current?.[suggestion.mode];
          const floor = existing?.level ?? 1;
          const id = `placement-${suggestion.mode}`;
          return (
            <li key={suggestion.mode}>
              <Card>
                <label htmlFor={id} className="font-medium">
                  {mode.name}
                </label>
                <p className="text-muted mt-0.5 text-xs">
                  {existing && suggestion.level <= existing.level
                    ? `You’re already on level ${existing.level}, so that stays.`
                    : suggestion.reason}
                </p>
                <select
                  id={id}
                  value={levelFor(suggestion)}
                  disabled={!current}
                  onChange={(event) =>
                    setChosen({ ...chosen, [suggestion.mode]: Number(event.target.value) })
                  }
                  className="border-border bg-bg rounded-control mt-2.5 min-h-11 w-full border px-3 text-sm"
                >
                  {mode.levels
                    .filter((level) => level.level >= floor)
                    .map((level) => (
                      <option key={level.level} value={level.level}>
                        Level {level.level} · {level.label}
                      </option>
                    ))}
                </select>
              </Card>
            </li>
          );
        })}
      </ul>

      {state === 'error' ? (
        <p role="alert" className="text-danger text-sm">
          Your levels couldn’t be saved. Check your connection and try again.
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          fullWidth
          size="lg"
          disabled={!current || state === 'saving'}
          onClick={() => void save()}
        >
          {state === 'saving' ? 'Saving…' : 'Use these levels'}
        </Button>
        <Button fullWidth variant="ghost" onClick={onDone}>
          Leave everything as it was
        </Button>
      </div>
    </main>
  );
}
