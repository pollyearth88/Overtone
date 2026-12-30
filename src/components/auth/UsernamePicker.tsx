'use client';

/**
 * Pick a username on first sign-in.
 *
 * Three rules, and all three are enforced by the database rather than here:
 * 3–20 characters, lowercase letters/numbers/underscores, unique. The
 * `claim_username()` RPC is the authority — the checks in this component exist
 * so the user is told before a round trip, not instead of one.
 *
 * Why an RPC rather than an UPDATE on `profiles`: a UNIQUE violation coming
 * back through PostgREST is a raw constraint error, and the only way to turn it
 * into "that username is taken" would be to pattern-match the message.
 * `claim_username` catches it server-side and raises something the UI can show
 * as-is. It also refuses to rename an account that already has a username,
 * which a plain UPDATE policy could not express.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CheckIcon, XIcon } from '@/components/ui/icons';
import { USERNAME_MAX, normaliseUsername, usernameProblem } from '@/lib/auth/types';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

/** Long enough that typing a 12-character name is not 12 requests. */
const CHECK_DEBOUNCE_MS = 400;

type Availability = { kind: 'idle' } | { kind: 'checking' } | { kind: 'free' } | { kind: 'taken' };

/** The server's verdict on one specific name. */
interface Verdict {
  name: string;
  free: boolean;
}

export function UsernamePicker({ next = '/' }: { next?: string }) {
  const router = useRouter();
  const { profile, refreshProfile, email } = useAuth();

  const [value, setValue] = useState('');
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const normalised = normaliseUsername(value);
  const problem = value.length === 0 ? null : usernameProblem(value);

  /**
   * Availability is **derived**, not stored.
   *
   * Only the server's answer is state, and it is tagged with the name it is
   * about. Everything else — empty, malformed, waiting — follows from what is
   * in the box, so it is computed here. That keeps the effect below to the one
   * thing it is for (the fetch), which is what the React Compiler lint rule on
   * setState-in-effects is pushing towards, and it removes the class of bug
   * where a stale verdict is shown against a newly-typed name.
   */
  const availability: Availability =
    normalised.length === 0 || problem !== null
      ? { kind: 'idle' }
      : verdict?.name === normalised
        ? verdict.free
          ? { kind: 'free' }
          : { kind: 'taken' }
        : { kind: 'checking' };

  /**
   * The debounced check. Cleaned up on every change, so an in-flight request
   * for an earlier string cannot land after a later one.
   */
  useEffect(() => {
    if (normalised.length === 0 || usernameProblem(normalised) !== null) return;

    let cancelled = false;

    timer.current = setTimeout(async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;

      const { data, error: rpcError } = await supabase.rpc('username_available', {
        candidate: normalised,
      });

      if (cancelled) return;
      // A failed check leaves the UI on "checking" rather than guessing either
      // way, and claiming stays enabled: the RPC is the real gate, and
      // blocking the button on a flaky network would be worse than letting the
      // claim fail with a clear message.
      if (rpcError) return;
      setVerdict({ name: normalised, free: data === true });
    }, CHECK_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [normalised]);

  const claim = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();

      const localProblem = usernameProblem(value);
      if (localProblem) {
        setError(localProblem);
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) return;

      setClaiming(true);
      setError(null);

      const { error: rpcError } = await supabase.rpc('claim_username', {
        candidate: normalised,
      });

      if (rpcError) {
        // claim_username raises messages written for a person to read, so this
        // shows them rather than translating.
        setError(rpcError.message);
        setClaiming(false);
        // Record the refusal against this exact name, so the field shows
        // as unavailable until it is edited.
        setVerdict({ name: normalised, free: false });
        return;
      }

      await refreshProfile();
      router.replace(next);
    },
    [value, normalised, refreshProfile, router, next],
  );

  // Already claimed — reached by a back button, or a second tab that got here
  // first. Nothing to do but move on.
  if (profile?.username) {
    return (
      <Card>
        <p className="font-medium">You are @{profile.username}</p>
        <Button className="mt-3" fullWidth onClick={() => router.replace(next)}>
          Continue
        </Button>
      </Card>
    );
  }

  const canClaim =
    !claiming && problem === null && value.length > 0 && availability.kind !== 'taken';

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <form onSubmit={claim} className="flex flex-col gap-2.5">
          <label htmlFor="username" className="text-sm font-medium">
            Choose a username
          </label>

          <div className="flex items-stretch gap-0">
            <span
              className="border-border bg-track text-muted rounded-l-control flex min-h-11 items-center border border-r-0 px-3 font-mono text-sm"
              aria-hidden="true"
            >
              @
            </span>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={USERNAME_MAX}
              required
              value={value}
              onChange={(event) => setValue(event.target.value)}
              disabled={claiming}
              aria-describedby="username-help username-state"
              aria-invalid={problem !== null || availability.kind === 'taken'}
              className="rounded-r-control border-border bg-bg text-text placeholder:text-muted focus:border-primary focus:ring-primary/30 min-h-11 min-w-0 flex-1 border px-3.5 py-2.5 font-mono text-[15px] focus:ring-2 focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* aria-live so the availability result is announced, not just shown */}
          <p id="username-state" aria-live="polite" className="min-h-5 text-xs">
            {problem ? (
              <span className="text-danger inline-flex items-center gap-1.5">
                <XIcon className="size-3.5" aria-hidden="true" />
                {problem}
              </span>
            ) : availability.kind === 'checking' ? (
              <span className="text-muted">Checking…</span>
            ) : availability.kind === 'free' ? (
              <span className="text-success inline-flex items-center gap-1.5">
                <CheckIcon className="size-3.5" aria-hidden="true" />@{normalised} is available
              </span>
            ) : availability.kind === 'taken' ? (
              <span className="text-danger inline-flex items-center gap-1.5">
                <XIcon className="size-3.5" aria-hidden="true" />@{normalised} isn’t available
              </span>
            ) : null}
          </p>

          <Button type="submit" size="lg" fullWidth disabled={!canClaim}>
            {claiming ? 'Saving…' : 'Continue'}
          </Button>
        </form>

        {error ? (
          <p role="alert" className="text-danger mt-3 text-sm">
            {error}
          </p>
        ) : null}
      </Card>

      <p id="username-help" className="text-muted text-xs">
        3 to 20 characters: lowercase letters, numbers and underscores. This is the only name other
        players ever see — leaderboards and challenges never show your email
        {email ? ` (${email})` : ''}. It cannot be changed later.
      </p>
    </div>
  );
}
