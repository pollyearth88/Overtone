'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';

import { FriendButton } from './FriendButton';
import { PlayerMenu } from './PlayerMenu';

export type FriendGroup = 'incoming' | 'friends' | 'outgoing' | 'blocked';
export type FriendAction = 'accept' | 'decline' | 'remove' | 'cancel' | 'unblock';

/** One person, with what can be done about them in this list. */
export function FriendRow({
  username,
  group,
  busy,
  error,
  onAction,
  onChange,
}: {
  username: string;
  group: FriendGroup;
  /** Something in the section is already under way. */
  busy: boolean;
  /** What went wrong with this row's last action. */
  error: string | null;
  onAction: (action: FriendAction) => void;
  /** The player menu changed something. */
  onChange: () => void;
}) {
  const question = useId();
  const [confirming, setConfirming] = useState(false);
  const remove = useRef<HTMLButtonElement>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const swapped = useRef(false);

  // The button that was pressed is gone, so focus goes to what replaced it.
  useEffect(() => {
    if (swapped.current) (confirming ? keep : remove).current?.focus();
  }, [confirming]);

  const confirm = (next: boolean) => {
    swapped.current = true;
    setConfirming(next);
  };

  const action = (kind: FriendAction, label: string, primary = false) => (
    <FriendButton
      variant={primary ? 'primary' : 'outline'}
      busy={busy}
      aria-label={`${label} @${username}`}
      onClick={() => onAction(kind)}
      className="px-3 text-sm"
    >
      {label}
    </FriendButton>
  );

  return (
    // Focusable from code only: the section moves here when a row above vanishes.
    <li tabIndex={-1} className="py-1.5">
      {confirming ? (
        <div
          role="group"
          aria-labelledby={question}
          className="flex flex-wrap items-center justify-end gap-2"
        >
          <p id={question} className="mr-auto min-w-0 text-sm wrap-anywhere">
            Remove @{username} as a friend?
          </p>
          <div className="flex gap-2">
            <FriendButton
              ref={keep}
              variant="outline"
              busy={busy}
              onClick={() => confirm(false)}
              className="px-3 text-sm"
            >
              Keep
            </FriendButton>
            {action('remove', 'Remove', true)}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-x-3">
          <div className="mr-auto max-w-full min-w-0">
            {group === 'blocked' ? (
              <span className="font-mono text-sm">@{username}</span>
            ) : (
              // "Add friend" is no use once a request is waiting, either way.
              <PlayerMenu username={username} isFriend onChange={onChange} />
            )}
          </div>
          <div className="flex gap-2">
            {group === 'incoming' ? (
              <>
                {action('accept', 'Accept', true)}
                {action('decline', 'Decline')}
              </>
            ) : null}
            {group === 'friends' ? (
              <>
                <Link
                  href={`/challenge/new?opponent=${encodeURIComponent(username)}`}
                  aria-label={`Challenge @${username}`}
                  className="rounded-control border-border text-text hover:bg-track/60 inline-flex min-h-11 items-center border px-3 text-sm font-medium transition-colors duration-150"
                >
                  Challenge
                </Link>
                <FriendButton
                  ref={remove}
                  variant="ghost"
                  busy={busy}
                  aria-label={`Remove @${username}`}
                  onClick={() => confirm(true)}
                  className="px-3 text-sm"
                >
                  Remove
                </FriendButton>
              </>
            ) : null}
            {group === 'outgoing' ? action('cancel', 'Cancel') : null}
            {group === 'blocked' ? action('unblock', 'Unblock') : null}
          </div>
        </div>
      )}
      {error ? (
        <p role="alert" className="text-danger mt-1 text-sm">
          {error}
        </p>
      ) : null}
    </li>
  );
}
