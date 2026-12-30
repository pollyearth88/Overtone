'use client';

import { useId, useRef, useState } from 'react';

import { Button } from '@/components/ui/Button';
import {
  REPORT_REASONS,
  blockUser,
  friendRequestMessage,
  reportUser,
  sendFriendRequest,
  type ReportReason,
} from '@/lib/social/client';

type View = 'actions' | 'report' | 'block' | { done: string };

/**
 * Somebody else's username, as a button that opens what you can do about them:
 * add, report or block. Use it wherever another player's name is shown.
 *
 * A native `<dialog>`: it traps focus, closes on Escape and hands focus back.
 */
export function PlayerMenu({
  username,
  isFriend = false,
  onChange,
}: {
  username: string;
  /** Hides "Add friend". */
  isFriend?: boolean;
  /** Called after a request or a block, so the list around it can reload. */
  onChange?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [view, setView] = useState<View>('actions');
  const [reason, setReason] = useState<ReportReason>('username');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = () => {
    setView('actions');
    setError(null);
    dialog.current?.showModal();
  };

  /** Runs one action, showing its result in place of the choices. */
  const run = async (work: () => Promise<string>, changes: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setView({ done: await work() });
      if (changes) onChange?.();
    } catch {
      setError('That didn’t work. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const add = () =>
    run(async () => friendRequestMessage(await sendFriendRequest(username), username), true);
  const block = () =>
    run(async () => {
      await blockUser(username);
      return `@${username} is blocked. You can undo that in your friends list.`;
    }, true);
  const report = () =>
    run(async () => {
      const outcome = await reportUser(username, reason);
      return outcome === 'limit'
        ? 'You’ve sent a lot of reports today. Try again tomorrow.'
        : 'Thanks. We’ll take a look.';
    }, false);

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`@${username}, player options`}
        className="text-text hover:text-primary inline-flex min-h-11 max-w-full items-center font-mono text-sm underline decoration-dotted underline-offset-4"
      >
        <span className="truncate">@{username}</span>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby={title}
        // A click on the backdrop lands on the dialog itself.
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
        className="bg-surface text-text border-border rounded-card backdrop:bg-bg/80 m-auto w-[calc(100%-2rem)] max-w-sm border p-0"
      >
        <div className="flex flex-col gap-2 p-5">
          <h2 id={title} className="truncate font-mono text-base font-medium">
            @{username}
          </h2>

          {view === 'actions' ? (
            <>
              {isFriend ? null : (
                <Button variant="outline" disabled={busy} onClick={() => void add()}>
                  Add friend
                </Button>
              )}
              <Button variant="outline" onClick={() => setView('report')}>
                Report
              </Button>
              <Button variant="outline" onClick={() => setView('block')}>
                Block
              </Button>
            </>
          ) : null}

          {view === 'report' ? (
            <>
              <fieldset className="flex flex-col">
                <legend className="text-muted mb-1 text-sm">What’s wrong?</legend>
                {REPORT_REASONS.map(({ id, label }) => (
                  <label key={id} className="flex min-h-11 items-center gap-3 text-sm">
                    <input
                      type="radio"
                      name={`${title}-reason`}
                      checked={reason === id}
                      onChange={() => setReason(id)}
                      className="accent-primary size-5"
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <Button disabled={busy} onClick={() => void report()}>
                Send report
              </Button>
            </>
          ) : null}

          {view === 'block' ? (
            <>
              <p className="text-sm">
                Neither of you will be able to send the other friend requests or challenges. If
                you’re friends, that ends. They aren’t told.
              </p>
              <Button disabled={busy} onClick={() => void block()}>
                Block @{username}
              </Button>
            </>
          ) : null}

          <p role="status" className="text-sm empty:hidden">
            {typeof view === 'object' ? view.done : ''}
          </p>
          {error ? (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          ) : null}
          <Button variant="ghost" onClick={() => dialog.current?.close()}>
            {typeof view === 'object' ? 'Close' : 'Cancel'}
          </Button>
        </div>
      </dialog>
    </>
  );
}
