'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatPill } from '@/components/ui/StatPill';
import {
  CheckIcon,
  FlameIcon,
  TargetIcon,
  ClockIcon,
  SwordsIcon,
  XIcon,
} from '@/components/ui/icons';
import {
  levelTestPassMark,
  summariseAnswers,
  weakestItems,
  type BreakdownAnswer,
} from '@/lib/learning/mastery';
import { newChallengePath } from '@/lib/challenges/paths';
import { describeItem } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';

export interface SessionSummaryProps {
  answers: readonly BreakdownAnswer[];
  /** Shown above the title, e.g. `Intervals · level 2 practice`. */
  heading: string;
  /** `null` in mixed review, which can't be sent to a friend. */
  mode: ModeId | null;
  level: number;
  /** The mode's last level, or `null` when there is no level test (mixed review). */
  maxLevel: number | null;
  bestCombo: number;
  kind: 'practice' | 'test';
  /** Test only. */
  passed?: boolean | null;
  unlockedLevel?: number | null;
  onPracticeAgain: () => void;
  onTakeTest: () => void;
  back?: { href: string; label: string };
}

/** How an item reads. The mode comes from the itemKey, so mixed review works too. */
function label(itemKey: string, id: string): string {
  const description = describeItem(itemKey, id);
  return description.sublabel
    ? `${description.label} · ${description.sublabel}`
    : description.label;
}

/**
 * Groups by item rather than by answer id, so `3` in dictation and `3` in
 * scale degrees stay apart in a mixed review. In a single mode the two are
 * the same thing.
 */
function byItem(answers: readonly BreakdownAnswer[]): BreakdownAnswer[] {
  return answers.map((answer) => ({
    ...answer,
    correctId: `${answer.itemKey.split(':')[0]}|${answer.correctId}`,
  }));
}

function idOf(grouped: string): string {
  return grouped.slice(grouped.indexOf('|') + 1);
}

export function SessionSummary({
  answers,
  heading,
  mode,
  level,
  maxLevel,
  bestCombo,
  kind,
  passed = null,
  unlockedLevel = null,
  onPracticeAgain,
  onTakeTest,
  back = { href: '/learn', label: 'Back to Learn' },
}: SessionSummaryProps) {
  const title = useRef<HTMLHeadingElement>(null);
  // Says the screen has changed. What had focus went with the drill.
  useEffect(() => title.current?.focus(), []);

  const summary = summariseAnswers(answers);
  const weakest = weakestItems(byItem(answers));
  const isTest = kind === 'test';
  const nothingAnswered = summary.total === 0;
  const canTest = maxLevel !== null && level <= maxLevel;

  return (
    <main id="main" className="flex flex-col gap-5 pt-2">
      <header>
        <p className="text-muted font-mono text-xs tracking-wide uppercase">{heading}</p>
        <h1
          ref={title}
          tabIndex={-1}
          className="mt-1 text-2xl font-semibold tracking-tight outline-none"
        >
          {nothingAnswered
            ? 'Session ended'
            : isTest
              ? passed
                ? 'Test passed'
                : 'Test not passed'
              : 'Session complete'}
        </h1>
      </header>

      {isTest ? (
        <Card
          className={
            passed ? 'border-success/40 bg-success-tint' : 'border-danger/40 bg-danger-tint'
          }
        >
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${
                passed ? 'bg-success text-success-tint' : 'bg-danger text-danger-tint'
              }`}
            >
              {passed ? <CheckIcon className="size-4" /> : <XIcon className="size-4" />}
            </span>
            <div>
              <p className={`font-medium ${passed ? 'text-success' : 'text-danger'}`}>
                {summary.correct} of {summary.total} correct — {levelTestPassMark(summary.total)}{' '}
                needed to pass
              </p>
              <p className="mt-1 text-sm">
                {passed
                  ? unlockedLevel !== null
                    ? `Level ${unlockedLevel} is now unlocked.`
                    : 'This was the last level — the whole ladder is yours.'
                  : 'Nothing was lost. Practise a little more and retake it whenever you like.'}
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      {nothingAnswered ? (
        <p className="text-muted text-sm">
          You stopped before answering anything, so there’s nothing to show.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <StatPill
              label="Accuracy"
              value={`${Math.round(summary.accuracy * 100)}%`}
              icon={<TargetIcon className="size-4" />}
            />
            <StatPill
              label="Median"
              value={`${(summary.medianMs / 1000).toFixed(1)}s`}
              icon={<ClockIcon className="size-4" />}
            />
            <StatPill
              label="Best combo"
              value={String(bestCombo)}
              icon={<FlameIcon className="size-4" />}
            />
          </div>

          <section aria-labelledby="weakest">
            <h2 id="weakest" className="mb-2 text-base font-semibold">
              {weakest.length > 0 ? 'Worth another look' : 'Nothing missed'}
            </h2>

            {weakest.length === 0 ? (
              <Card>
                <p className="text-sm">
                  Everything correct. Try the level test, or move up a level.
                </p>
              </Card>
            ) : (
              <ul className="flex flex-col gap-2">
                {weakest.map((item) => (
                  <li key={item.itemKey}>
                    <Card className="flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-medium">
                          {label(item.itemKey, idOf(item.id))}
                        </p>
                        {item.confusedWith.length > 0 ? (
                          <p className="text-muted mt-0.5 text-xs">
                            heard as{' '}
                            {item.confusedWith
                              .map((confusion) => label(item.itemKey, confusion.id))
                              .join(', ')}
                          </p>
                        ) : null}
                      </div>
                      <span className="text-muted shrink-0 font-mono text-xs whitespace-nowrap">
                        {item.correct}/{item.seen}
                      </span>
                    </Card>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <div className="flex flex-col gap-2">
        <Button fullWidth size="lg" onClick={onPracticeAgain}>
          Practice again
        </Button>
        {canTest ? (
          <Button fullWidth size="lg" variant="outline" onClick={onTakeTest}>
            {isTest ? 'Retake level test' : 'Take level test'}
          </Button>
        ) : null}
        {mode ? (
          <Link
            href={newChallengePath({ mode, level })}
            className="border-border hover:bg-track/60 rounded-control flex min-h-13 items-center justify-center gap-2 border px-5 font-medium"
          >
            <SwordsIcon className="size-5" />
            Challenge a friend
          </Link>
        ) : null}
        <Link
          href={back.href}
          className="text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm"
        >
          {back.label}
        </Link>
      </div>
    </main>
  );
}
