'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { PlayIcon, TargetIcon } from '@/components/ui/icons';
import { getDataStore } from '@/lib/data/activeStore';
import { PRACTICE_QUESTION_COUNT, LEVEL_TEST_QUESTION_COUNT } from '@/lib/learning/mastery';
import { describeItem } from '@/lib/modes/registry';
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
          <Button
            fullWidth
            aria-label={`Practise ${skill.name}, ${PRACTICE_QUESTION_COUNT} questions`}
          >
            <PlayIcon className="size-4" /> Practice
          </Button>
        </Link>
        <Link href={`${drill}&kind=test`} className="flex-1">
          <Button
            fullWidth
            variant="outline"
            aria-label={`${skill.name} level test, ${LEVEL_TEST_QUESTION_COUNT} questions, no feedback`}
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
  const [skills, setSkills] = useState<SkillView[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void loadAllSkillViews(getDataStore()).then((views) => {
      if (!cancelled) setSkills(views);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!skills) {
    return <p className="text-muted font-mono text-sm">Loading…</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {skills.map((skill) => (
        <ModeCard key={skill.mode} skill={skill} />
      ))}

      <p className="text-muted text-xs">
        Pick a different level from the{' '}
        <Link href="/learn" className="underline">
          Learn
        </Link>{' '}
        tab — any level can be opened at any time. A level test is {LEVEL_TEST_QUESTION_COUNT}{' '}
        questions with no feedback.
      </p>
    </div>
  );
}
