'use client';

import { useState, type FormEvent } from 'react';

import { FriendButton } from './FriendButton';
import { CheckIcon, XIcon } from '@/components/ui/icons';
import { normaliseUsername, usernameProblem } from '@/lib/auth/types';
import {
  friendRequestMessage,
  sendFriendRequest,
  type FriendRequestOutcome,
} from '@/lib/social/client';

type Tone = 'good' | 'plain' | 'problem';

const TONES: Record<FriendRequestOutcome, Tone> = {
  sent: 'good',
  accepted: 'good',
  'already-sent': 'plain',
  'already-friends': 'plain',
  'not-found': 'problem',
  self: 'problem',
  unavailable: 'problem',
  limit: 'problem',
};

/** Adds a friend by exact username. `onSent` runs when the lists may have changed. */
export function FriendAddForm({ onSent }: { onSent: () => void }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: Tone; text: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;

    // People paste names the way the app shows them: @name.
    const username = normaliseUsername(value).replace(/^@/, '');
    const problem = username === '' ? 'Type a username first.' : usernameProblem(username);
    if (problem) {
      setMessage({ tone: 'problem', text: problem });
      return;
    }

    setBusy(true);
    // Emptied first, so the same answer twice in a row is announced twice.
    setMessage(null);
    try {
      const outcome = await sendFriendRequest(username);
      const tone = TONES[outcome];
      setMessage({ tone, text: friendRequestMessage(outcome, username) });
      if (tone === 'good') setValue('');
      if (tone !== 'problem') onSent();
    } catch {
      setMessage({
        tone: 'problem',
        text: 'That didn’t send. Check your connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor="friend-username" className="text-sm font-medium">
        Add a friend by username
      </label>
      <div className="mt-1.5 flex gap-2">
        <div className="flex min-w-0 flex-1">
          <span
            className="border-border bg-track text-text rounded-l-control flex min-h-11 items-center border border-r-0 px-3 font-mono text-sm"
            aria-hidden="true"
          >
            @
          </span>
          <input
            id="friend-username"
            type="text"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            readOnly={busy}
            onChange={(event) => {
              setValue(event.target.value);
              setMessage(null);
            }}
            aria-describedby="friend-username-message"
            aria-invalid={message?.tone === 'problem'}
            className="rounded-r-control border-border bg-bg text-text focus:border-primary focus:ring-primary/30 min-h-11 w-full min-w-0 border px-3 py-2.5 font-mono text-[15px] focus:ring-2 focus:outline-none"
          />
        </div>
        <FriendButton type="submit" busy={busy}>
          {busy ? 'Sending…' : 'Send'}
        </FriendButton>
      </div>
      <p
        id="friend-username-message"
        role="status"
        className={
          message
            ? `mt-2 flex items-start gap-1.5 text-sm ${
                { good: 'text-success', plain: 'text-text', problem: 'text-danger' }[message.tone]
              }`
            : undefined
        }
      >
        {message?.tone === 'good' ? (
          <CheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        ) : null}
        {message?.tone === 'problem' ? (
          <XIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        ) : null}
        {message ? <span className="min-w-0 wrap-anywhere">{message.text}</span> : null}
      </p>
    </form>
  );
}
