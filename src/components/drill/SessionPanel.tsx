'use client';

import { Card } from '@/components/ui/Card';
import { CheckIcon, XIcon } from '@/components/ui/icons';
import { summariseAnswers } from '@/lib/learning/mastery';
import { getMode } from '@/lib/modes/registry';
import type { QuestionResult } from '@/lib/session/drillStore';

const RECENT = 8;

/**
 * How the session is going, beside the drill on a desktop. Tests and placement
 * say nothing about answers until the end, so there it only counts them.
 */
export function SessionPanel({
  results,
  total,
  bestCombo,
  hideResults,
}: {
  results: readonly QuestionResult[];
  total: number;
  bestCombo: number;
  hideResults: boolean;
}) {
  const answers = results.flatMap((result) => result.parts ?? [result]);
  const summary = summariseAnswers(answers);
  const none = results.length === 0;
  const stats = [
    { label: 'Answered', value: `${results.length} of ${total}` },
    ...(hideResults
      ? []
      : [
          { label: 'Accuracy', value: none ? '–' : `${Math.round(summary.accuracy * 100)}%` },
          { label: 'Median time', value: none ? '–' : `${(summary.medianMs / 1000).toFixed(1)}s` },
          { label: 'Best run', value: none ? '–' : String(bestCombo) },
        ]),
  ];

  return (
    <Card>
      <h2 className="font-medium">This session</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
        {stats.map(({ label, value }) => (
          <div key={label}>
            <dt className="text-muted text-xs">{label}</dt>
            <dd className="font-mono text-lg">{value}</dd>
          </div>
        ))}
      </dl>
      {hideResults ? (
        <p className="text-muted mt-3 text-xs">You’ll see how you did at the end.</p>
      ) : none ? null : (
        <>
          <h3 className="text-muted mt-5 text-xs">Latest first</h3>
          <ol className="divide-border mt-1 divide-y">
            {[...results]
              .reverse()
              .slice(0, RECENT)
              .map((result) => {
                const { describe } = getMode(result.mode);
                const name = (id: string) =>
                  id
                    .split(' ')
                    .map((part) => describe(part).label)
                    .join(' ');
                return (
                  <li key={result.questionId} className="flex items-center gap-2.5 py-2 text-sm">
                    {result.correct ? (
                      <CheckIcon className="text-success size-4 shrink-0" />
                    ) : (
                      <XIcon className="text-danger size-4 shrink-0" />
                    )}
                    <span className="sr-only">{result.correct ? 'Right:' : 'Wrong:'}</span>
                    <span className="min-w-0 font-mono">
                      {name(result.correctId)}
                      {result.correct ? null : (
                        <span className="text-muted"> · you said {name(result.chosenId)}</span>
                      )}
                    </span>
                  </li>
                );
              })}
          </ol>
        </>
      )}
    </Card>
  );
}
