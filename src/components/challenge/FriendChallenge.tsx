'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { DrillBody } from '@/components/drill/Drill';
import { useFixedAttempt } from '@/components/drill/useFixedAttempt';
import { PlayerMenu } from '@/components/social/PlayerMenu';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChallengeResults } from './ChallengeResults';
import { TimeLeft } from './TimeLeft';
import { isFinished, newChallengeAttempt, saveChallengeAttempt } from '@/lib/challenges/attempt';
import { challengeSet, type Challenge } from '@/lib/challenges/client';
import { sentTo } from '@/lib/challenges/sentTo';
import { useChallenge } from '@/lib/challenges/useChallenge';
import { useOnline } from '@/lib/offline/useOnline';
import { getMode } from '@/lib/modes/registry';
import type { Attempt } from '@/lib/ranked/attempt';
import type { FixedSet } from '@/lib/ranked/fixedSet';

/** The set, and which challenge it belongs to. */
type ChallengeSet = FixedSet & { challenge: Challenge };

/** Outside the component, so it stays the same function between renders. */
const save = ({ challenge }: ChallengeSet, attempt: Attempt) => {
  if (attempt.userId !== null) saveChallengeAttempt(challenge.id, attempt.userId, attempt);
};

const PRIMARY_LINK =
  'bg-primary text-primary-fg rounded-control flex min-h-13 items-center justify-center px-5 font-medium';
const QUIET_LINK =
  'text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm';

/** A screen with nothing to play: it says why, and offers a way on. */
function Message({
  title,
  children,
  actions,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <main id="main" className="flex flex-col gap-4 pt-4">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted text-sm">{children}</p>
      <div className="mt-2 flex flex-col gap-2">
        {actions}
        <Link href="/play" className={QUIET_LINK}>
          Back to Play
        </Link>
      </div>
    </main>
  );
}

/** `/challenge/[id]` for everybody: whoever made it, whoever was sent it, and visitors. */
export function FriendChallenge({ id }: { id: string }) {
  const router = useRouter();
  const { status: auth, userId } = useAuth();
  const state = useChallenge(id);
  const online = useOnline();
  const { playing, begin, reset, drillProps } = useFixedAttempt('challenge', save);

  const signIn = `/auth/sign-in?next=${encodeURIComponent(`/challenge/${id}`)}`;
  const close = () => {
    reset();
    router.push('/play');
  };

  if (playing) {
    const { set, attempt } = playing;
    return (
      <DrillBody
        {...drillProps}
        title="Friend challenge"
        level={set.level}
        summary={
          isFinished(attempt, set) ? (
            <ChallengeResults challenge={set.challenge} attempt={attempt} />
          ) : (
            <main id="main" />
          )
        }
        onClose={close}
      />
    );
  }

  if (auth === 'unconfigured') {
    return (
      <Message title="Challenges aren’t available">
        Accounts aren’t set up in this build, and challenges need one.
      </Message>
    );
  }

  if (state.status === 'loading') {
    return (
      <main id="main" className="pt-2">
        <p className="text-muted font-mono text-sm">Loading the challenge…</p>
      </main>
    );
  }

  if (state.status === 'error') {
    return (
      <Message
        title={online ? 'The challenge didn’t load' : 'You’re offline'}
        actions={
          <Button fullWidth size="lg" onClick={state.retry}>
            Try again
          </Button>
        }
      >
        {online
          ? 'Check your connection, then try again.'
          : 'Challenges need a connection. This one will still be here when you’re back.'}
      </Message>
    );
  }

  if (state.status === 'missing') {
    return (
      <Message
        title="This challenge isn’t available"
        actions={
          auth === 'signedOut' ? (
            <Link href={signIn} className={PRIMARY_LINK}>
              Sign in
            </Link>
          ) : null
        }
      >
        {auth === 'signedOut'
          ? 'Check the link. If you made this challenge, sign in to see it.'
          : 'Check the link, or ask for a new one.'}
      </Message>
    );
  }

  const { challenge, attempt } = state;
  const set = challengeSet(challenge);
  if (challenge.played || (attempt && set && isFinished(attempt, set))) {
    return <ChallengeResults challenge={challenge} attempt={attempt} />;
  }

  const answered = attempt?.results.length ?? 0;
  // One that was under way when time ran out may still be finished; the server allows an hour.
  if (challenge.expired && answered === 0) {
    return (
      <Message
        title="This challenge has expired"
        actions={
          <>
            <Link href="/challenge/new" className={PRIMARY_LINK}>
              Make a new one
            </Link>
            {auth === 'signedOut' ? (
              <Link href={signIn} className={QUIET_LINK}>
                Already played it? Sign in to see the result
              </Link>
            ) : null}
          </>
        }
      >
        {challenge.isCreator
          ? 'You had seven days to play it first.'
          : `Challenges stay open for seven days, and time ran out on this one from @${challenge.creatorUsername}.`}
      </Message>
    );
  }

  const mode = getMode(challenge.mode);
  const canPlay = set !== null && userId !== null;
  const recipient = challenge.isCreator ? sentTo(challenge.id) : null;

  return (
    <main id="main" className="flex min-h-[calc(100dvh-3rem)] flex-col gap-5 pt-4">
      <header>
        <p className="text-accent-strong font-mono text-xs tracking-wide uppercase">
          Friend challenge
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{mode.name}</h1>
        <p className="text-muted mt-1 text-sm">
          Level {challenge.level} · {mode.generator.levelLabel(challenge.level)}
        </p>
      </header>

      {challenge.isCreator ? null : (
        <Card tone="primary" className="p-5">
          <p className="text-primary-fg/80 text-sm">Score to beat</p>
          <p className="mt-1 font-mono text-4xl font-medium" data-testid="score-to-beat">
            {challenge.creatorScore}
            <span className="text-primary-fg/80 text-base"> / 1000</span>
          </p>
        </Card>
      )}

      {challenge.isCreator ? null : (
        <dl className="border-border divide-border flex flex-col divide-y border-y text-sm">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <dt className="text-muted">From</dt>
            <dd className="min-w-0">
              {canPlay ? (
                <PlayerMenu username={challenge.creatorUsername} onChange={state.refresh} />
              ) : (
                <span className="font-mono">@{challenge.creatorUsername}</span>
              )}
            </dd>
          </div>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <dt className="text-muted">Time to play</dt>
            <dd>
              {challenge.expired ? (
                'Closing now'
              ) : (
                <TimeLeft key={challenge.expiresAt} expiresAt={challenge.expiresAt} />
              )}
            </dd>
          </div>
        </dl>
      )}

      <Card>
        <ul className="flex flex-col gap-2 text-sm">
          <li>
            {challenge.isCreator
              ? `${challenge.questionCount} questions. You play first. ${
                  recipient ? `Then it goes to @${recipient}, and you` : 'Then you'
                } get a link to share.`
              : `${challenge.questionCount} questions, the same ones @${challenge.creatorUsername} had.`}
          </li>
          <li>One attempt. If you leave, you pick up where you stopped.</li>
          <li>Up to 100 points a question: 70 for being right, 30 for being quick.</li>
        </ul>
      </Card>
      <p className="text-muted text-sm">This doesn’t change your levels, whichever way it goes.</p>

      <div className="mt-auto flex flex-col gap-2 pb-2">
        {canPlay ? (
          <Button
            fullWidth
            size="lg"
            onClick={() =>
              void begin({ ...set, challenge }, attempt ?? newChallengeAttempt(set.seed, userId))
            }
          >
            {answered > 0 ? `Continue from question ${answered + 1}` : 'Start'}
          </Button>
        ) : (
          <Link href={signIn} className={PRIMARY_LINK}>
            Sign in to play
          </Link>
        )}
        <Button fullWidth variant="ghost" onClick={close}>
          Not now
        </Button>
      </div>
    </main>
  );
}
