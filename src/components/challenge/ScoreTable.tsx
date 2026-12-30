import { PlayerMenu } from '@/components/social/PlayerMenu';
import type { ChallengeScore } from '@/lib/challenges/client';
import { cn } from '@/lib/cn';

const ROWS: { label: string; value: (score: ChallengeScore) => string }[] = [
  { label: 'Score', value: ({ score }) => String(score) },
  { label: 'Accuracy', value: ({ accuracy }) => `${Math.round(accuracy * 100)}%` },
  { label: 'Median time', value: ({ medianMs }) => `${(medianMs / 1000).toFixed(1)}s` },
];

/** Two players side by side. */
export function ScoreTable({
  mine,
  theirs,
  isFriend,
  bare = false,
}: {
  mine: ChallengeScore;
  theirs: ChallengeScore;
  isFriend: boolean;
  /** Without its own card, for use inside one. */
  bare?: boolean;
}) {
  return (
    <div className={cn(!bare && 'border-border bg-surface rounded-card border px-4 py-2')}>
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr>
            <td className="w-[30%]" />
            <th scope="col" className="w-[25%] text-right font-medium">
              You
            </th>
            <th scope="col" className="pl-3 text-right font-medium">
              <PlayerMenu username={theirs.username} isFriend={isFriend} />
            </th>
          </tr>
        </thead>
        <tbody className="divide-border divide-y">
          {ROWS.map(({ label, value }, index) => (
            <tr key={label}>
              <th scope="row" className="text-muted py-2.5 text-left font-normal">
                {label}
              </th>
              {[mine, theirs].map((score) => (
                <td
                  key={score.username}
                  className={cn('text-right font-mono', index === 0 && 'text-xl font-medium')}
                >
                  {value(score)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
