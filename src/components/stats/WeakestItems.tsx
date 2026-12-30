import Link from 'next/link';

import { Card } from '@/components/ui/Card';
import { focusHref } from '@/lib/modes/focus';
import type { ModeDefinition } from '@/lib/modes/registry';
import { MIN_ATTEMPTS, type ModeHistory } from '@/lib/stats/history';
import { answerName, itemName, percentLabel } from '@/lib/stats/labels';

/** How many wrong answers to name per item. */
const CONFUSIONS = 2;

export function WeakestItems({
  definition,
  history: { weakest, enoughToJudge },
}: {
  definition: ModeDefinition;
  history: Pick<ModeHistory, 'weakest' | 'enoughToJudge'>;
}) {
  return (
    <Card>
      <h3 className="font-medium">Weakest items</h3>
      {weakest.length === 0 ? (
        <p className="text-muted mt-1 text-sm">
          {enoughToJudge
            ? 'Nothing missed among the items you’ve heard often enough. Nice work.'
            : `Once something has come up ${MIN_ATTEMPTS} times, the ones you miss most show here.`}
        </p>
      ) : (
        <>
          <p className="text-muted mt-0.5 text-xs">
            Out of everything that came up at least {MIN_ATTEMPTS} times.
          </p>
          <ol className="divide-border mt-2 divide-y">
            {weakest.map((item) => (
              <li key={item.itemKey} className="flex items-baseline justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{itemName(item.itemKey)}</p>
                  <p className="text-muted mt-0.5 text-xs">
                    heard as{' '}
                    {item.confusedWith
                      .slice(0, CONFUSIONS)
                      .map(({ id }) => answerName(item.itemKey, id))
                      .join(', or ')}
                  </p>
                </div>
                <p className="shrink-0 text-sm whitespace-nowrap">
                  <span className="font-mono font-medium">{percentLabel(item.accuracy)}</span>{' '}
                  <span className="text-muted text-xs">of {item.seen}</span>
                </p>
              </li>
            ))}
          </ol>
          <Link
            href={focusHref(
              definition,
              weakest.map((item) => item.itemKey),
            )}
            className="bg-primary text-primary-fg rounded-control mt-2 flex min-h-11 items-center justify-center px-4 font-medium transition-opacity duration-150 hover:opacity-90"
          >
            Practice these
          </Link>
        </>
      )}
    </Card>
  );
}
