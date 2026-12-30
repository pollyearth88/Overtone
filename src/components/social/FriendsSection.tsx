'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { FriendAddForm } from './FriendAddForm';
import { FriendButton } from './FriendButton';
import { FriendRow, type FriendAction, type FriendGroup } from './FriendRow';
import { useAuth } from '@/components/auth/AuthProvider';
import { Card } from '@/components/ui/Card';
import {
  fetchFriends,
  removeFriend,
  respondToRequest,
  unblockUser,
  type Friends,
} from '@/lib/social/client';

const HEADINGS: Record<FriendGroup, string> = {
  incoming: 'Requests for you',
  friends: 'Your friends',
  outgoing: 'Waiting for an answer',
  blocked: 'Blocked',
};

/** Does it, and says what happened. */
async function perform(action: FriendAction, username: string): Promise<string> {
  switch (action) {
    case 'accept':
      return (await respondToRequest(username, true))
        ? `You and @${username} are friends now.`
        : `@${username} took that request back.`;
    case 'decline':
      await respondToRequest(username, false);
      return `Request from @${username} declined.`;
    case 'remove':
      await removeFriend(username);
      return `@${username} is no longer a friend.`;
    case 'cancel':
      await removeFriend(username);
      return `Request to @${username} cancelled.`;
    case 'unblock':
      await unblockUser(username);
      return `@${username} is unblocked.`;
  }
}

/** The Play tab's friends list. */
export function FriendsSection() {
  const { profile } = useAuth();
  const [lists, setLists] = useState<Friends | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [rowError, setRowError] = useState<{ username: string; text: string } | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  /** Where a row is about to vanish from. */
  const leaving = useRef<{ group: FriendGroup; index: number } | null>(null);
  const latest = useRef(0);

  /** Swaps the lists in place once they arrive; what's on screen stays until then. */
  const load = useCallback(() => {
    const mine = ++latest.current;
    return fetchFriends().then(
      (next) => {
        if (mine !== latest.current) return;
        setLists(next);
        setFailed(false);
      },
      () => {
        if (mine === latest.current) setFailed(true);
      },
    );
  }, []);

  useEffect(() => {
    void load();
    return () => {
      // Whatever is still on its way belongs to a screen that has gone.
      latest.current += 1;
    };
  }, [load]);

  // A vanished row takes the focus with it. Hand it to the row that moved up
  // into its place, or to the heading, unless the person has already moved on.
  useEffect(() => {
    const from = leaving.current;
    leaving.current = null;
    if (!from || document.activeElement !== document.body) return;
    const rows = body.current?.querySelectorAll<HTMLElement>(`[data-group="${from.group}"] li`);
    const next = rows?.[Math.min(from.index, rows.length - 1)];
    (next ?? heading.current)?.focus();
  }, [lists]);

  const act = async (action: FriendAction, username: string, group: FriendGroup, index: number) => {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setRowError(null);
    try {
      const done = await perform(action, username);
      leaving.current = { group, index };
      // Still busy while reloading, or the row could be pressed again.
      await load();
      setNotice(done);
    } catch {
      setRowError({ username, text: 'That didn’t work. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  const retry = async () => {
    setBusy(true);
    await load();
    setBusy(false);
  };

  const rows = (group: FriendGroup) => (
    <ul data-group={group} className="divide-border divide-y">
      {(lists?.[group] ?? []).map((username, index) => (
        <FriendRow
          key={username}
          username={username}
          group={group}
          busy={busy}
          error={rowError?.username === username ? rowError.text : null}
          onAction={(action) => void act(action, username, group, index)}
          onChange={() => {
            leaving.current = { group, index };
            void load();
          }}
        />
      ))}
    </ul>
  );

  const nobody =
    lists !== null && lists.friends.length + lists.incoming.length + lists.outgoing.length === 0;

  return (
    <section id="friends" aria-labelledby="friends-heading" className="scroll-mt-4">
      <h2
        id="friends-heading"
        ref={heading}
        tabIndex={-1}
        className="mb-2.5 text-base font-semibold"
      >
        Friends
      </h2>
      <Card>
        <FriendAddForm onSent={() => void load()} />

        <p role="status" className={notice ? 'mt-3 text-sm wrap-anywhere' : undefined}>
          {notice}
        </p>

        {failed ? (
          <div className="mt-4">
            <p role="alert" className="text-danger text-sm">
              {lists ? 'Your friends list couldn’t refresh.' : 'Your friends list didn’t load.'}{' '}
              Check your connection.
            </p>
            <FriendButton
              variant="outline"
              className="mt-2"
              busy={busy}
              onClick={() => void retry()}
            >
              Try again
            </FriendButton>
          </div>
        ) : null}

        {lists === null && !failed ? (
          <div className="mt-4 flex flex-col gap-2" data-testid="friends-loading">
            <span className="sr-only">Loading your friends</span>
            {[0, 1].map((row) => (
              <div
                key={row}
                aria-hidden="true"
                className="bg-track rounded-control h-11 animate-pulse motion-reduce:animate-none"
              />
            ))}
          </div>
        ) : null}

        {nobody ? (
          <p className="mt-4 text-sm">
            No friends yet. Add someone by their exact username, or give them yours:{' '}
            <span className="font-mono font-medium wrap-anywhere">@{profile?.username}</span>
          </p>
        ) : null}

        <div ref={body}>
          {(['incoming', 'friends', 'outgoing'] as const).map((group) =>
            lists && lists[group].length > 0 ? (
              <div key={group} className="mt-5">
                <h3 className="text-muted mb-1 text-sm font-medium">
                  {HEADINGS[group]} ({lists[group].length})
                </h3>
                {rows(group)}
              </div>
            ) : null,
          )}
          {lists && lists.blocked.length > 0 ? (
            <details className="mt-3">
              <summary className="text-muted min-h-11 cursor-pointer content-center text-sm font-medium">
                {HEADINGS.blocked} ({lists.blocked.length})
              </summary>
              {rows('blocked')}
            </details>
          ) : null}
        </div>
      </Card>
    </section>
  );
}
