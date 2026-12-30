'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Chip } from '@/components/ui/Chip';
import { PlayIcon, TargetIcon } from '@/components/ui/icons';
import { getDataStore } from '@/lib/data/activeStore';
import { describeItem, getMode } from '@/lib/modes/registry';
import { MIXED_REVIEW_QUESTION_COUNT } from '@/lib/modes/mixedReview';
import { loadAllSkillViews, type SkillView } from '@/lib/modes/skillView';

/** Up to this many due items are named on a card; the rest are counted. */
const DUE_SHOWN = 6;

function dueLabels(skill: SkillView): string[] {
  // Several itemKeys can describe the same answer (a rising and a falling M6),
  // so de-duplicate on what is shown.
  return [...new Set(skill.dueItemKeys.map((key) => describeItem(key).label))];
}

function ModeCard({ skill }: { skill: SkillView }) {
  const due = dueLabels(skill);
  const length = getMode(skill.mode).sessionLength;
  const drill = `/drill/${skill.slug}?level=${skill.level}`;

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-medium">{skill.name}</p>
        <span className="text-muted font-mono text-xs">Lv {skill.level}</span>
      </div>
      <p className="text-muted mt-0.5 text-xs">{skill.levelLabel}</p>

      {due.length > 0 ? (
        <div className="mt-3">
          <p className="text-muted font-mono text-[10px] tracking-wide uppercase">Due for review</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {due.slice(0, DUE_SHOWN).map((label) => (
              <Chip key={label} className="font-mono">
                {label}
              </Chip>
            ))}
            {due.length > DUE_SHOWN ? <Chip>+{due.length - DUE_SHOWN}</Chip> : null}
          </div>
        </div>
      ) : null}

      <div className="mt-3 flex gap-2">
        <Link href={`${drill}&kind=practice`} className="flex-1">
          <Button fullWidth aria-label={`Practice ${skill.name}, ${length.practice} questions`}>
            <PlayIcon className="size-4" /> Practice
          </Button>
        </Link>
        <Link href={`${drill}&kind=test`} className="flex-1">
          <Button
            fullWidth
            variant="outline"
            aria-label={`Level test for ${skill.name}, ${length.test} questions, no feedback`}
          >
            <TargetIcon className="size-4" /> Level test
          </Button>
        </Link>
      </div>
    </Card>
  );
}

/** Entry points into every mode's session, with whatever is due for review. */
export function PracticeOptions() {
  const { storeReady, userId } = useAuth();
  const [skills, setSkills] = useState<SkillView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    void loadAllSkillViews(getDataStore()).then(
      (views) => {
        if (cancelled) return;
        setSkills(views);
        setFailed(false);
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [storeReady, userId, version]);

  if (failed) {
    return <LoadError what="Your progress" onRetry={() => setVersion((v) => v + 1)} />;
  }

  if (!skills) {
    return <p className="text-muted font-mono text-sm">Loading…</p>;
  }

  const started = skills.filter((skill) => skill.started);
  const reviewing = started.length > 0 ? started : skills;
  const dueTotal = reviewing.reduce((sum, skill) => sum + skill.dueItemKeys.length, 0);

  return (
    <div className="flex flex-col gap-3 lg:grid lg:grid-cols-2 lg:gap-4">
      <Card tone="primary">
        <p className="text-primary-fg/80 font-mono text-xs tracking-wide uppercase">Mixed review</p>
        <p className="mt-1 text-lg font-semibold">
          {MIXED_REVIEW_QUESTION_COUNT} questions across{' '}
          {started.length > 0 ? 'every skill you’ve started' : 'every skill'}
        </p>
        <p className="text-primary-fg/80 mt-0.5 text-sm">
          {dueTotal > 0
            ? `${dueTotal} item${dueTotal === 1 ? '' : 's'} due for review come first.`
            : 'Nothing is due right now, so it mixes everything you have unlocked.'}{' '}
          {reviewing.map((skill) => skill.name).join(' · ')}
        </p>
        <ButtonLink
          href="/drill/mixed"
          fullWidth
          size="lg"
          variant="outline"
          className="bg-primary-fg text-primary border-primary-fg mt-4"
        >
          <PlayIcon className="size-4" /> Start mixed review
        </ButtonLink>
      </Card>

      {skills.map((skill) => (
        <ModeCard key={skill.mode} skill={skill} />
      ))}

      <p className="text-muted text-xs lg:col-span-2">
        Pick a different level from the{' '}
        <Link href="/learn" className="underline">
          Learn
        </Link>{' '}
        tab — any level can be opened at any time. A level test is 10 to 15 questions with no
        feedback.
      </p>
    </div>
  );
}
