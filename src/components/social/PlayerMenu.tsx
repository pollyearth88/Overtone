'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { FriendButton } from './FriendButton';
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
  /**
   * Called after a request or a block, once the dialog has closed, so the list
   * around it can reload. Any sooner and a reload that drops this row would
   * take the dialog, and its message, with it.
   */
  onChange?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const changed = useRef(false);
  const title = useId();
  const [view, setView] = useState<View>('actions');
  const [reason, setReason] = useState<ReportReason>('username');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Changing view removes the button that was pressed, and focus with it.
  useEffect(() => {
    if (view === 'actions' || !dialog.current?.open) return;
    (typeof view === 'object' ? close : heading).current?.focus();
  }, [view]);

  const tellParent = () => {
    if (!changed.current) return;
    changed.current = false;
    onChange?.();
  };

  const open = () => {
    setView('actions');
    setError(null);
    dialog.current?.showModal();
  };

  const show = (next: 'report' | 'block') => {
    setError(null);
    setView(next);
  };

  /** Runs one action, showing its result in place of the choices. */
  const run = async (work: () => Promise<string>, changes: boolean) => {
    setBusy(true);
    setError(null);
    try {
      setView({ done: await work() });
      changed.current ||= changes;
      // Closed while this was on its way.
      if (!dialog.current?.open) tellParent();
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
      if (outcome === 'limit') return 'You’ve sent a lot of reports today. Try again tomorrow.';
      if (outcome === 'not-found') return `There’s nobody called @${username} any more.`;
      return 'Thanks. We’ll take a look.';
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
        onClose={tellParent}
        // A click on the backdrop lands on the dialog itself.
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current?.close();
        }}
        className="bg-surface text-text border-border rounded-card backdrop:bg-bg/80 m-auto w-[calc(100%-2rem)] max-w-sm border p-0 text-left"
      >
        <div className="flex flex-col gap-2 p-5">
          <h2 id={title} ref={heading} tabIndex={-1} className="mb-1 text-base font-medium">
            {view === 'report' ? 'Report ' : view === 'block' ? 'Block ' : null}
            <span className="font-mono wrap-anywhere">@{username}</span>
          </h2>

          {view === 'actions' ? (
            <>
              {isFriend ? null : (
                <FriendButton variant="outline" busy={busy} onClick={() => void add()}>
                  Add friend
                </FriendButton>
              )}
              <FriendButton variant="outline" busy={busy} onClick={() => show('report')}>
                Report
              </FriendButton>
              <FriendButton variant="outline" busy={busy} onClick={() => show('block')}>
                Block
              </FriendButton>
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
              <FriendButton busy={busy} onClick={() => void report()}>
                Send report
              </FriendButton>
            </>
          ) : null}

          {view === 'block' ? (
            <>
              <p className="mb-2 text-sm">
                Neither of you will be able to send the other friend requests or challenges. If
                you’re friends, that ends. They aren’t told.
              </p>
              <FriendButton busy={busy} onClick={() => void block()}>
                Block
              </FriendButton>
            </>
          ) : null}

          {/* Always rendered: a live region that appears with its text may not be read. */}
          <p
            role="status"
            className={typeof view === 'object' ? 'mb-1 text-sm wrap-anywhere' : 'sr-only'}
          >
            {typeof view === 'object' ? view.done : ''}
          </p>
          {error ? (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          ) : null}
          <Button ref={close} variant="ghost" onClick={() => dialog.current?.close()}>
            {typeof view === 'object' ? 'Close' : 'Cancel'}
          </Button>
        </div>
      </dialog>
    </>
  );
}
