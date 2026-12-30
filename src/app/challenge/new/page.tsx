import type { Metadata } from 'next';

import { FeatureGate } from '@/components/auth/FeatureGate';
import { NewChallenge } from '@/components/challenge/NewChallenge';
import { FocusLayer } from '@/components/FocusLayer';
import { SocialGate } from '@/components/social/SocialGate';
import { normaliseUsername, usernameProblem } from '@/lib/auth/types';
import { newChallengePath } from '@/lib/challenges/paths';
import { availableModes, modeBySlug, parseModeLevel } from '@/lib/modes/registry';

export const metadata: Metadata = {
  title: 'Challenge a friend — Overtone',
  description: 'Play ten questions, then send a friend the link to see who does better.',
};

interface PageProps {
  searchParams: Promise<Record<'mode' | 'level' | 'opponent', string | string[] | undefined>>;
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export default async function NewChallengePage({ searchParams }: PageProps) {
  const query = await searchParams;
  const mode = modeBySlug(first(query.mode) ?? '') ?? availableModes()[0]!;
  const level = parseModeLevel(mode, first(query.level));
  const asked = first(query.opponent) ?? '';
  const opponent = usernameProblem(asked) === null ? normaliseUsername(asked) : undefined;

  return (
    <FocusLayer>
      <main id="main" className="flex flex-col gap-5 pt-4">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Challenge a friend</h1>
          {opponent ? <p className="text-muted mt-1 font-mono text-sm">for @{opponent}</p> : null}
        </header>
        <FeatureGate feature="challenges">
          <SocialGate
            next={newChallengePath({ mode: mode.id, level, opponent })}
            why="Sign in to challenge a friend. It’s free, and other players only ever see your username."
          >
            <NewChallenge mode={mode.id} level={level} opponent={opponent} />
          </SocialGate>
        </FeatureGate>
      </main>
    </FocusLayer>
  );
}
