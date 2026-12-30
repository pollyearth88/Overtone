'use client';

/**
 * Deleting things. Two different operations, kept visibly apart:
 *
 *  * **Reset my progress** — wipes levels, sessions, answers and review state,
 *    keeps the account. Someone who wants to start the ladder over.
 *  * **Delete my account** — removes the auth user, and every table
 *    referencing it cascades. Irreversible.
 *
 * Both require typing a confirmation word. That is not ceremony: these are the
 * only two buttons in the app that destroy work, there is no undo, and a
 * mis-tap on a phone is cheap. Typing is the standard way to make the cost of
 * the action match its consequence.
 *
 * Account deletion goes through the `delete_account()` RPC rather than a
 * DELETE from the client, because removing a row from `auth.users` is not
 * something the `authenticated` role may do. The function is SECURITY DEFINER,
 * takes no argument and deletes `auth.uid()`, so there is nothing a caller can
 * point at someone else.
 */

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { getDataStore, getLocalStore } from '@/lib/data/activeStore';
import { SyncedStore } from '@/lib/data/SyncedStore';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

type Pending = 'none' | 'reset' | 'delete';

function ConfirmField({
  id,
  word,
  value,
  onChange,
}: {
  id: string;
  word: string;
  value: string;
  onChange(next: string): void;
}) {
  const field = useRef<HTMLInputElement>(null);
  // The button that opened this has gone, and focus with it.
  useEffect(() => field.current?.focus(), []);

  return (
    <div className="mt-3">
      <label htmlFor={id} className="text-sm">
        Type <span className="text-text font-mono font-medium">{word}</span> to confirm
      </label>
      <input
        id={id}
        ref={field}
        type="text"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-control border-border bg-bg text-text focus:border-danger focus:ring-danger/30 mt-1.5 min-h-11 w-full border px-3.5 py-2.5 font-mono text-[15px] focus:ring-2 focus:outline-none"
      />
    </div>
  );
}

export function DeleteAccount() {
  const router = useRouter();
  const { status, userId } = useAuth();

  const [pending, setPending] = useState<Pending>('none');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const open = (next: Pending) => {
    setPending(next);
    setTyped('');
    setError(null);
    setDone(null);
  };

  const cancel = () => {
    // Back to the button that opened it, once it's there again.
    const opener = pending;
    setTimeout(() => document.getElementById(`open-${opener}`)?.focus(), 0);
    setPending('none');
    setTyped('');
    setError(null);
  };

  const resetProgress = async () => {
    setBusy(true);
    setError(null);

    try {
      // Whichever store is active. Signed in that is `SyncedStore`, which
      // clears the queue, the local mirror and the server rows — in that
      // order, so pending writes cannot resurrect what was just deleted.
      await getDataStore().clear();
      setDone('Your progress has been reset.');
      setPending('none');
      setTyped('');
      // The Learn, Home and Practice screens all read progress on mount, so a
      // refresh is what makes the wipe visible rather than leaving stale
      // numbers on screen.
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || userId === null) return;

    setBusy(true);
    setError(null);

    try {
      const { error: rpcError } = await supabase.rpc('delete_account');
      if (rpcError) throw new Error(rpcError.message);

      // The server rows went with the auth user. What is left is this
      // device's mirror and its queue — both have to go, or signing in as
      // somebody else would inherit them.
      const store = getDataStore();
      if (store instanceof SyncedStore) {
        await store.forgetLocal();
      } else {
        await getLocalStore().clear();
      }

      // The user no longer exists, so there is no session to end politely.
      // `signOut` is called to clear the cookies; a failure here is irrelevant.
      await supabase.auth.signOut().catch(() => undefined);
      window.location.replace('/');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setBusy(false);
    }
  };

  const signedIn = status === 'signedIn';

  return (
    <Card className="border-danger/30">
      <h2 className="font-medium">Delete</h2>

      {done ? (
        <p role="status" className="text-success mt-1.5 text-sm">
          {done}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-danger mt-1.5 text-sm">
          {error}
        </p>
      ) : null}

      {/* --- reset progress --- */}

      <div className="mt-3">
        <p className="text-sm font-medium">Reset my progress</p>
        <p className="text-muted mt-0.5 text-xs">
          Clears every level, session, answer and review item, and your streak
          {signedIn ? ' on your account' : ''}.
          {signedIn
            ? ' Your account stays, with your daily and friend challenge results.'
            : ' Nothing leaves this device either way.'}
        </p>

        {pending === 'reset' ? (
          <>
            <ConfirmField id="confirm-reset" word="RESET" value={typed} onChange={setTyped} />
            <div className="mt-3 flex gap-2">
              <Button
                className="bg-danger border-danger text-accent-fg flex-1"
                disabled={busy || typed.trim() !== 'RESET'}
                onClick={() => void resetProgress()}
              >
                {busy ? 'Resetting…' : 'Reset everything'}
              </Button>
              <Button variant="outline" className="flex-1" disabled={busy} onClick={cancel}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <Button
            variant="outline"
            className="mt-2.5"
            id="open-reset"
            onClick={() => open('reset')}
          >
            Reset my progress
          </Button>
        )}
      </div>

      {/* --- delete account --- */}

      {signedIn ? (
        <div className="border-border mt-5 border-t pt-5">
          <p className="text-sm font-medium">Delete my account</p>
          <p className="text-muted mt-0.5 text-xs">
            Removes your account and what’s in it: profile, username, progress, every session and
            answer, your streak, scores, challenges and friendships. This can’t be undone, and
            someone else can then take your username. The{' '}
            <Link href="/privacy#delete" className="text-text underline">
              privacy policy
            </Link>{' '}
            lists the few things that stay.
          </p>

          {pending === 'delete' ? (
            <>
              <ConfirmField id="confirm-delete" word="DELETE" value={typed} onChange={setTyped} />
              <div className="mt-3 flex gap-2">
                <Button
                  className="bg-danger border-danger text-accent-fg flex-1"
                  disabled={busy || typed.trim() !== 'DELETE'}
                  onClick={() => void deleteAccount()}
                >
                  {busy ? 'Deleting…' : 'Delete my account'}
                </Button>
                <Button variant="outline" className="flex-1" disabled={busy} onClick={cancel}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <Button
              variant="outline"
              className="border-danger/40 text-danger mt-2.5"
              id="open-delete"
              onClick={() => open('delete')}
            >
              Delete my account
            </Button>
          )}
        </div>
      ) : null}
    </Card>
  );
}
