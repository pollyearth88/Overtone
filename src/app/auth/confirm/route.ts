/**
 * The magic-link landing point.
 *
 * Handles email links carrying `?token_hash=…&type=magiclink`, which is what
 * `supabase/templates/magic_link.html` sends. See `/auth/callback` for the
 * `?code=` variant and why both exist.
 *
 * Why the custom template at all: the stock `{{ .ConfirmationURL }}` sends the
 * user to Supabase's own `/auth/v1/verify` endpoint, which verifies the token
 * and then redirects on — but it cannot set cookies on *our* domain, so the
 * server-side half of the app would still see a signed-out visitor.
 * `verifyOtp()` called from here does the same verification and writes the
 * cookies through `@supabase/ssr`, which is what makes the session visible to
 * Server Components, Route Handlers and the middleware.
 */

import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import type { EmailOtpType } from '@supabase/supabase-js';

import { NEXT_COOKIE, originFrom, safeNextPath, signInWithError } from '@/lib/auth/redirects';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * The OTP types this route will verify.
 *
 * An allowlist, not a cast. `type` arrives from a URL, and passing it
 * unchecked into `verifyOtp` would let a crafted link drive a flow this app
 * does not use — `email_change`, for instance, which would confirm an address
 * change nobody asked for.
 */
const ALLOWED_TYPES: readonly EmailOtpType[] = ['magiclink', 'email', 'signup', 'recovery'];

function parseType(value: string | null): EmailOtpType | null {
  return value !== null && (ALLOWED_TYPES as readonly string[]).includes(value)
    ? (value as EmailOtpType)
    : null;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = originFrom(request);
  // See `NEXT_COOKIE`: the link has no room for a destination of its own.
  const next = safeNextPath(
    url.searchParams.get('next') ?? (await cookies()).get(NEXT_COOKIE)?.value,
  );

  const tokenHash = url.searchParams.get('token_hash');
  const type = parseType(url.searchParams.get('type'));

  if (!tokenHash || !type) {
    return NextResponse.redirect(
      signInWithError(origin, 'That sign-in link was incomplete. Try again.', next),
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(signInWithError(origin, 'Accounts are not configured.', next));
  }

  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) {
    return NextResponse.redirect(
      signInWithError(
        origin,
        'That link has expired or was already used. Ask for a new one.',
        next,
      ),
    );
  }

  const response = NextResponse.redirect(new URL(next, origin));
  response.cookies.set(NEXT_COOKIE, '', { path: '/auth', maxAge: 0 });
  return response;
}
