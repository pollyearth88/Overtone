'use client';

/**
 * Sign in with a magic link or with Google.
 *
 * No passwords, by design — the spec asks for "email magic link + Google", and
 * every password in a database is a liability that buys nothing here. Nobody
 * needs to log in to Overtone from a shared terminal in a hurry.
 *
 * Both buttons hand `redirectTo` an absolute URL built from
 * `window.location.origin`. It cannot be hard-coded: the same build runs on
 * localhost, on Vercel preview deployments and on production, and Supabase
 * matches it against the project's allow-list.
 */

import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { CheckIcon } from '@/components/ui/icons';
import { DEFAULT_SIGNED_IN_PATH, nextCookie, safeNextPath } from '@/lib/auth/redirects';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/env';

export interface SignInFormProps {
  /** Where to land afterwards. Already sanitised by the page. */
  next?: string;
  /** A message from a failed callback, shown above the form. */
  error?: string;
}

type State =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'sent'; email: string }
  | { kind: 'error'; message: string };

/** Google's mark, inline so the page has no external requests. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.71A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.17.29-1.71V4.96H.96A8.99 8.99 0 0 0 0 9c0 1.45.35 2.82.96 4.04l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export function SignInForm({ next: requestedNext, error: initialError }: SignInFormProps) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<State>(
    initialError ? { kind: 'error', message: initialError } : { kind: 'idle' },
  );

  const next = safeNextPath(requestedNext ?? DEFAULT_SIGNED_IN_PATH);

  if (!isSupabaseConfigured()) {
    return (
      <Card>
        <h2 className="font-medium">Accounts are not set up</h2>
        <p className="text-muted mt-1.5 text-sm">
          This build has no Supabase project configured, so there is nothing to sign in to.
          Everything else works — your progress is saved on this device.
        </p>
        <p className="text-muted mt-3 font-mono text-xs">
          Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local.
        </p>
        <ButtonLink href="/" variant="outline" className="inline- mt-4">
          Keep practising
        </ButtonLink>
      </Card>
    );
  }

  /** Absolute, and built at click time — see the header note. */
  const callbackUrl = (path: string) => {
    const url = new URL(path, window.location.origin);
    if (next !== DEFAULT_SIGNED_IN_PATH) url.searchParams.set('next', next);
    return url.toString();
  };

  /**
   * The magic link's destination. **Must carry no query string**: the email
   * template appends `?token_hash=…`, and a `next` here would make that a
   * second `?`.
   *
   * The destination goes in a cookie instead, which `/auth/confirm` reads. A
   * link opened in a different browser has no cookie and lands on Home.
   */
  const magicLinkUrl = () => new URL('/auth/confirm', window.location.origin).toString();

  const sendMagicLink = async (event: React.FormEvent) => {
    event.preventDefault();

    const address = email.trim();
    if (address.length === 0) {
      setState({ kind: 'error', message: 'Enter your email address.' });
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setState({ kind: 'sending' });
    document.cookie = nextCookie(next, window.location.protocol === 'https:');

    const { error } = await supabase.auth.signInWithOtp({
      email: address,
      // Becomes `{{ .RedirectTo }}` in the email template, which is what sends
      // the link back to the origin it was requested from rather than to the
      // project's single Site URL.
      options: { emailRedirectTo: magicLinkUrl() },
    });

    setState(
      error
        ? { kind: 'error', message: error.message }
        : // Deliberately not "we found your account" or "we created one" —
          // either phrasing turns this form into a way to test whether an
          // address is registered.
          { kind: 'sent', email: address },
    );
  };

  const signInWithGoogle = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setState({ kind: 'sending' });

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: callbackUrl('/auth/callback') },
    });

    // On success the browser has already navigated away, so only the failure
    // path has anywhere to report to.
    if (error) setState({ kind: 'error', message: error.message });
  };

  if (state.kind === 'sent') {
    return (
      <Card>
        <div className="flex items-start gap-3">
          <span
            className="bg-success-tint text-success flex size-9 shrink-0 items-center justify-center rounded-full"
            aria-hidden="true"
          >
            <CheckIcon className="size-5" />
          </span>
          <div className="min-w-0">
            {/* The form went, and focus with it. This says what happened. */}
            <h2 ref={(node) => node?.focus()} tabIndex={-1} className="font-medium outline-none">
              Check your email
            </h2>
            <p className="text-muted mt-1 text-sm">
              We sent a sign-in link to <span className="text-text font-mono">{state.email}</span>.
              It works once and expires in an hour.
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          className="mt-4"
          onClick={() => setState({ kind: 'idle' })}
          fullWidth
        >
          Use a different address
        </Button>
      </Card>
    );
  }

  const sending = state.kind === 'sending';

  return (
    <div className="flex flex-col gap-4">
      {state.kind === 'error' ? (
        <div
          role="alert"
          className="bg-danger-tint text-danger rounded-control border-danger/30 border px-3.5 py-3 text-sm"
        >
          {state.message}
        </div>
      ) : null}

      <Card>
        <form onSubmit={sendMagicLink} className="flex flex-col gap-3">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={sending}
            className="rounded-control border-border bg-bg text-text placeholder:text-muted focus:border-primary focus:ring-primary/30 min-h-11 border px-3.5 py-2.5 text-[15px] focus:ring-2 focus:outline-none disabled:opacity-60"
          />
          <Button type="submit" size="lg" fullWidth disabled={sending}>
            {sending ? 'Sending…' : 'Email me a sign-in link'}
          </Button>
          <p className="text-muted text-xs">
            No password. We send a link that signs you in on this device.
          </p>
        </form>
      </Card>

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="bg-border h-px flex-1" />
        <span className="text-muted font-mono text-xs">or</span>
        <span className="bg-border h-px flex-1" />
      </div>

      <Button variant="outline" size="lg" fullWidth onClick={signInWithGoogle} disabled={sending}>
        <GoogleMark />
        Continue with Google
      </Button>

      <p className="text-muted text-xs">
        Signing in syncs your progress across devices. Everything you have practised on this device
        is kept — you will be asked whether to add it to your account.
      </p>
    </div>
  );
}
