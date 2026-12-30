import Link from 'next/link';

import { Card } from '@/components/ui/Card';
import type { ModeDefinition } from '@/lib/modes/registry';
import { RANGE_LABEL, type StatsRange } from '@/lib/stats/range';
import { statsHref } from './StatsPickers';

const PRIMARY_LINK =
  'bg-primary text-primary-fg rounded-control flex min-h-11 items-center justify-center px-4 font-medium transition-opacity duration-150 hover:opacity-90';
const OUTLINE_LINK =
  'border-border hover:bg-track/60 rounded-control flex min-h-11 items-center justify-center border px-4 font-medium transition-colors duration-150';

const COMING = [
  ['Accuracy and speed', 'How each skill is changing, over a month, three months or all of it.'],
  ['Your weakest items', 'What you miss most, what you hear it as, and a session of just those.'],
  ['Your practice days', 'Twelve weeks at a glance, and every streak you’ve had.'],
] as const;

export function StatsBrandNew({ definition }: { definition: ModeDefinition }) {
  return (
    <Card>
      <h2 className="text-lg font-semibold">Your progress will show up here</h2>
      <p className="mt-1 text-sm">Answer a few questions and this page starts filling in.</p>
      <dl className="mt-4 flex flex-col gap-3">
        {COMING.map(([title, text]) => (
          <div key={title}>
            <dt className="text-sm font-medium">{title}</dt>
            <dd className="text-muted text-sm">{text}</dd>
          </div>
        ))}
      </dl>
      <Link href={`/drill/${definition.slug}`} className={`${PRIMARY_LINK} mt-5`}>
        Start with {definition.name.toLowerCase()}
      </Link>
    </Card>
  );
}

/** One mode with nothing in this range. */
export function StatsModeEmpty({
  definition,
  range,
  everPractised,
}: {
  definition: ModeDefinition;
  range: StatsRange;
  everPractised: boolean;
}) {
  const name = definition.name.toLowerCase();
  return (
    <Card>
      <h3 className="font-medium">
        {everPractised
          ? `No ${name} practice in the last ${RANGE_LABEL[range]}`
          : `You haven’t practised ${name} yet`}
      </h3>
      <p className="text-muted mt-1 text-sm">
        {everPractised
          ? 'Your earlier answers are still here. Look further back, or pick it up again.'
          : 'A few answers are enough to start the charts.'}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <Link href={`/drill/${definition.slug}`} className={PRIMARY_LINK}>
          Practise {name}
        </Link>
        {everPractised ? (
          <Link
            href={statsHref(definition.id, 'all')}
            replace
            scroll={false}
            className={OUTLINE_LINK}
          >
            Show all time
          </Link>
        ) : null}
      </div>
    </Card>
  );
}
