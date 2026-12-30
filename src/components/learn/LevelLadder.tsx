'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { LoadError } from '@/components/ui/LoadError';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { CheckIcon, LockIcon, PlayIcon } from '@/components/ui/icons';
import { getDataStore } from '@/lib/data/activeStore';
import type { SkillProgress } from '@/lib/data/types';
import { isLevelMastered, isLevelUnlocked } from '@/lib/learning/progress';
import { getMode } from '@/lib/modes/registry';
import { loadSkillView, type SkillView } from '@/lib/modes/skillView';
import type { ModeId } from '@/lib/modes/types';
import { cn } from '@/lib/cn';

type LevelState = 'mastered' | 'current' | 'unlocked' | 'locked';

function levelState(progress: SkillProgress, level: number): LevelState {
  if (isLevelMastered(progress, level)) return 'mastered';
  if (level === progress.level) return 'current';
  return isLevelUnlocked(progress, level) ? 'unlocked' : 'locked';
}

export interface LevelLadderProps {
  mode: ModeId;
}

/**
 * One mode's ladder.
 *
 * Every level is openable regardless of state — the spec is explicit that "any
 * level can be opened manually". The lock icon is information ("you have not
 * passed the test below this"), not a gate; the only thing a test actually
 * changes is which level the app *suggests*.
 */
export function LevelLadder({ mode }: LevelLadderProps) {
  const definition = getMode(mode);
  const { storeReady, userId } = useAuth();
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const [view, setView] = useState<{ mode: ModeId; skill: SkillView } | null>(null);

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    void loadSkillView(getDataStore(), getMode(mode)).then(
      (skill) => {
        if (cancelled) return;
        setView({ mode, skill });
        setFailed(false);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [mode, storeReady, userId, version]);

  // Tagged with the mode, so switching tabs shows "loading" rather than the
  // previous mode's numbers for a frame.
  const skill = view?.mode === mode ? view.skill : null;
  if (failed) {
    return <LoadError what="Your progress" onRetry={() => setVersion((v) => v + 1)} />;
  }
  if (!skill) {
    return <p className="text-muted font-mono text-sm">Loading progress…</p>;
  }

  const { progress } = skill;
  const current = skill.level;
  const drill = `/drill/${definition.slug}`;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[2fr_3fr] lg:items-start lg:gap-8">
      <Card tone="primary" className="lg:sticky lg:top-8">
        <p className="text-primary-fg/80 font-mono text-xs tracking-wide uppercase">
          {definition.name}
        </p>
        <p className="mt-1 text-lg font-semibold">
          Level {current} · {skill.levelLabel}
        </p>
        <p className="text-primary-fg/80 mt-0.5 text-sm">
          {Math.min(progress.unlockedChoices, skill.totalChoices)} of {skill.totalChoices} answers
          unlocked
          {skill.carriedCount > 0 ? ` · ${skill.carriedCount} carried forward` : ''}
        </p>
        <ProgressBar
          className="mt-3"
          tone="onPrimary"
          value={skill.percent}
          label={`Level ${current} progress`}
        />
        {skill.testLeft ? (
          <p className="mt-2 text-sm font-medium">Pass the level test to finish</p>
        ) : null}

        <div className="mt-4 flex flex-col gap-2">
          <Link href={`${drill}?level=${current}&kind=practice`}>
            <Button
              fullWidth
              size="lg"
              variant="outline"
              className="bg-primary-fg text-primary border-primary-fg"
            >
              <PlayIcon className="size-4" /> Practice level {current}
            </Button>
          </Link>
          <div className="flex gap-2">
            <Link href={`${drill}?level=${current}&kind=test`} className="flex-1">
              <Button fullWidth variant="ghost" className="text-primary-fg hover:bg-primary-fg/15">
                Level test
              </Button>
            </Link>
            {definition.hasListen ? (
              <Link href={`/listen/${definition.slug}?level=${current}`} className="flex-1">
                <Button
                  fullWidth
                  variant="ghost"
                  className="text-primary-fg hover:bg-primary-fg/15"
                >
                  Listen
                </Button>
              </Link>
            ) : null}
          </div>
        </div>
      </Card>

      <section aria-labelledby="ladder">
        <h2 id="ladder" className="mb-2.5 text-base font-semibold">
          All levels
        </h2>
        <ul className="flex flex-col gap-2">
          {definition.levels.map((spec) => {
            const state = levelState(progress, spec.level);
            return (
              <li key={spec.level}>
                <Link
                  href={`${drill}?level=${spec.level}&kind=practice`}
                  className={cn(
                    'rounded-card flex min-h-11 items-center gap-3 border p-3.5 transition-colors duration-150',
                    state === 'current'
                      ? 'border-primary bg-surface'
                      : 'border-border bg-surface hover:border-primary/40',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-8 shrink-0 items-center justify-center rounded-full font-mono text-sm',
                      state === 'mastered' && 'bg-success-tint text-success',
                      state === 'current' && 'bg-primary text-primary-fg',
                      state === 'unlocked' && 'bg-track text-text',
                      state === 'locked' && 'bg-track text-muted',
                    )}
                    aria-hidden="true"
                  >
                    {state === 'mastered' ? <CheckIcon className="size-4" /> : spec.level}
                  </span>

                  <span className="min-w-0 flex-1">
                    <span className={cn('block font-medium', state === 'locked' && 'text-muted')}>
                      {spec.label}
                    </span>
                    <span className="text-muted block text-xs">
                      {spec.choiceCount} answers{spec.detail ? ` · ${spec.detail}` : ''}
                    </span>
                  </span>

                  {state === 'mastered' ? (
                    <Chip className="bg-success-tint text-success shrink-0">mastered</Chip>
                  ) : state === 'current' ? (
                    <Chip tone="accent" className="shrink-0">
                      current
                    </Chip>
                  ) : state === 'locked' ? (
                    <LockIcon
                      className="text-muted size-4 shrink-0"
                      aria-label="Not yet unlocked"
                    />
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="text-muted mt-2.5 text-xs">
          Any level can be opened at any time. Passing a level test at 90% unlocks the next one,
          marks this one mastered, and carries its answers forward so the next level starts where
          this one left off. Opening a level you have not earned starts you with a small, easy set
          and that level&rsquo;s first new answer.
        </p>
      </section>
    </div>
  );
}
