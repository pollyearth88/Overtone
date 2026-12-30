'use client';

import { useState } from 'react';
import Link from 'next/link';

import { PlayerMenu } from '@/components/social/PlayerMenu';
import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/icons';
import { TimeLeft } from './TimeLeft';
import {
  challengeUrl,
  inviteToChallenge,
  type Challenge,
  type InviteOutcome,
} from '@/lib/challenges/client';
import { sentTo } from '@/lib/challenges/sentTo';
import { getMode } from '@/lib/modes/registry';
import { shareOrCopy, type ShareOutcome } from '@/lib/share';

type Invite = 'sending' | 'failed' | InviteOutcome;

const INVITE_PROBLEMS: Partial<Record<Invite, string>> = {
  failed: 'That didn’t send. Check your connection and try again.',
  'already-played': 'They’ve already played this one.',
  'not-friends': 'You aren’t friends any more, so send them the link instead.',
  'not-found': 'This challenge can’t be sent any more.',
};

/** For whoever made it, once their score is in: the link, and friends to send it to. */
export function SharePanel({
  challenge,
  score,
  friends,
  first,
}: {
  challenge: Challenge;
  score: number;
  /** Friends who haven't played. `null` when the list couldn't be read. */
  friends: readonly string[] | null;
  /** Nobody has played yet, so sharing is the thing to do next. */
  first: boolean;
}) {
  const [shared, setShared] = useState<ShareOutcome | null>(null);
  // Whoever it was made for already has it.
  const [recipient] = useState(() => sentTo(challenge.id));
  const [invites, setInvites] = useState<Record<string, Invite>>(() =>
    recipient ? { [recipient]: 'sent' } : {},
  );

  if (challenge.expired) return null;

  const url = challengeUrl(challenge.id);
  const share = async () => {
    setShared(null);
    const text = `I scored ${score} on Overtone (${getMode(challenge.mode).name}, level ${challenge.level}). Can you beat it?`;
    setShared(await shareOrCopy({ text, url }));
  };

  const invite = async (friend: string) => {
    const mark = (outcome: Invite) => setInvites((all) => ({ ...all, [friend]: outcome }));
    mark('sending');
    mark(await inviteToChallenge(challenge.id, friend).catch(() => 'failed' as const));
  };

  return (
    <>
      <section aria-labelledby="share" className="flex flex-col gap-2">
        <h2 id="share" className="text-base font-semibold">
          {first ? 'Now send it to someone' : 'Challenge someone else'}
        </h2>
        <p className="text-muted text-sm">
          {first && recipient ? `It’s waiting for @${recipient}. ` : ''}
          Anyone with the link can play once. <TimeLeft expiresAt={challenge.expiresAt} />
        </p>
        <Button
          fullWidth
          size="lg"
          variant={first ? 'primary' : 'outline'}
          onClick={() => void share()}
        >
          Share the link
        </Button>
        <p role="status" className="text-center text-sm empty:hidden">
          {shared === 'copied' ? 'Link copied' : ''}
        </p>
        {shared === 'failed' ? (
          <p role="alert" className="text-sm">
            This browser wouldn’t share or copy it. Here’s the link:{' '}
            <span className="font-mono break-all select-all">{url}</span>
          </p>
        ) : null}
      </section>

      {friends === null ? null : (
        <section aria-labelledby="send-to-friend">
          <h2 id="send-to-friend" className="text-base font-semibold">
            Send to a friend
          </h2>
          {friends.length === 0 ? (
            <p className="text-muted mt-1 text-sm">
              {first ? 'Friends you add on the ' : 'No one else to send it to. Add friends on the '}
              <Link href="/play" className="text-text underline">
                Play tab
              </Link>
              {first ? ' show up here.' : '.'}
            </p>
          ) : (
            <ul className="divide-border divide-y">
              {friends.map((friend) => {
                const outcome = invites[friend];
                const problem = outcome && INVITE_PROBLEMS[outcome];
                return (
                  <li key={friend} className="py-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0">
                        <PlayerMenu username={friend} isFriend />
                      </span>
                      <span role="status" className="contents">
                        {outcome === 'sent' ? (
                          <span className="text-success inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
                            <CheckIcon className="size-4" />
                            Sent
                          </span>
                        ) : null}
                      </span>
                      {outcome === 'sent' ? null : (
                        <Button
                          variant="outline"
                          disabled={outcome === 'sending'}
                          aria-label={`Send to @${friend}`}
                          onClick={() => void invite(friend)}
                        >
                          Send
                        </Button>
                      )}
                    </div>
                    {problem ? (
                      <p role="alert" className="text-danger pb-1 text-xs">
                        {problem}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
