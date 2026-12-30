'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { LoadError } from '@/components/ui/LoadError';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { ChevronRightIcon } from '@/components/ui/icons';
import { getDataStore } from '@/lib/data/activeStore';
import { availableModes } from '@/lib/modes/registry';
import { loadAllSkillViews, type SkillView } from '@/lib/modes/skillView';

function SkillRow({ skill }: { skill: SkillView }) {
  return (
    <li>
      <Link
        href={`/learn?mode=${skill.slug}`}
        className="border-border bg-surface hover:border-primary/40 rounded-card flex min-h-11 items-center gap-3 border p-4 transition-colors duration-150"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-medium">{skill.name}</span>
            <span className="text-muted font-mono text-xs whitespace-nowrap">Lv {skill.level}</span>
          </div>
          <p className="text-muted mt-0.5 text-xs">{skill.levelLabel}</p>
          <ProgressBar
            className="mt-2.5"
            value={skill.percent}
            label={`${skill.name} level ${skill.level} progress`}
          />
          {skill.testLeft ? (
            <p className="mt-1.5 text-xs font-medium">Pass the level test to finish</p>
          ) : null}
        </div>
        <ChevronRightIcon width={18} height={18} className="text-muted shrink-0" />
      </Link>
    </li>
  );
}

/**
 * The Home screen's skills list — every ear-training mode, from real saved
 * progress. A client component because progress lives in IndexedDB, which
 * only exists on the client, so rows render their stored state on the second
 * paint.
 */
export function SkillList() {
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

  return (
    <section aria-labelledby="your-skills">
      <h2 id="your-skills" className="mb-2.5 text-base font-semibold">
        Your skills
      </h2>
      {failed ? <LoadError what="Your skills" onRetry={() => setVersion((v) => v + 1)} /> : null}
      <ul className={failed ? 'hidden' : 'flex flex-col gap-2.5'}>
        {skills
          ? skills.map((skill) => <SkillRow key={skill.mode} skill={skill} />)
          : availableModes().map((mode) => (
              <li
                key={mode.id}
                className="border-border bg-surface rounded-card min-h-20 animate-pulse border p-4 motion-reduce:animate-none"
                aria-hidden="true"
              />
            ))}
      </ul>
    </section>
  );
}
