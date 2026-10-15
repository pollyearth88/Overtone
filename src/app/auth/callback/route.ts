/**
 * The OAuth / PKCE landing point.
 *
 * Google sign-in comes back here with `?code=…`, and so does an email link if
 * the Supabase project is still using the default `{{ .ConfirmationURL }}`
 * template. Exchanging that code for a session has to happen on the server,
 * because the session is stored in cookies and only a Route Handler can set
 * them in a way `@supabase/ssr` will read back.
 *
 * `/auth/confirm` is the other half of this: it handles email links that carry
 * a `token_hash` instead, which is what supabase/templates/magic_link.html
 * sends. Both routes exist so sign-in works whether or not the project's email
 * template has been updated.
 */

import { NextResponse } from 'next/server';

import { originFrom, safeNextPath, signInWithError } from '@/lib/auth/redirects';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = originFrom(request);
  const next = safeNextPath(url.searchParams.get('next'));

  // Supabase reports a refused or expired flow in the query string rather than
  // by omitting the code, so these are checked first — otherwise the user gets
  // the generic "link didn't work" instead of the real reason.
  const providerError = url.searchParams.get('error_description') ?? url.searchParams.get('error');
  if (providerError) {
    return NextResponse.redirect(signInWithError(origin, providerError, next));
  }

  const code = url.searchParams.get('code');
  if (!code) {
    return NextResponse.redirect(
      signInWithError(origin, 'That sign-in link was incomplete. Try again.', next),
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(signInWithError(origin, 'Accounts are not configured.', next));
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(
      signInWithError(
        origin,
        // Almost always a link that has been used once already or has aged
        // out, so the message names both rather than echoing the raw error.
        'That link has expired or was already used. Ask for a new one.',
        next,
      ),
    );
  }

  // Straight to `next`, not to the username picker: the picker is a route
  // guard, so it catches a profile with no username wherever the user lands.
  return NextResponse.redirect(new URL(next, origin));
}
