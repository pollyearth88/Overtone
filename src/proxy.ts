/**
 * Refreshes the Supabase session on every request.
 *
 * Access tokens last an hour. Without this, a user who left a tab open
 * overnight would have a browser client that silently refreshes itself while
 * every *server* render still sees the expired cookie — so Server Components
 * would think they were signed out while the UI thought otherwise.
 *
 * ## Why `proxy.ts` and not `middleware.ts`
 *
 * Next 16 renamed the convention: the file is `proxy.ts` and the export is
 * `proxy`. `middleware.ts` still works but warns on every build, and most
 * Supabase documentation still says "middleware" — so the mapping is worth
 * knowing when following a guide. The functionality is unchanged, with one
 * caveat: `proxy` always runs on the Node runtime and that is not
 * configurable, where `middleware` could opt into `edge`. Node is what we want
 * anyway; `@supabase/ssr` works on either.
 *
 * ## The shape
 *
 * Prescribed by `@supabase/ssr` and fussier than it looks. Two rules:
 *
 *   1. The response must be rebuilt with `NextResponse.next({ request })`
 *      after cookies are set, so refreshed tokens reach both the browser
 *      (via the response) and any downstream server render (via the request).
 *   2. Nothing may run between creating the client and calling `getUser()`.
 *      `getUser()` is what actually triggers the refresh; code in between can
 *      read a session that is about to be replaced.
 *
 * This deliberately does no redirecting. Route protection lives in the pages,
 * because the only genuinely gated route is /auth/username and everything else
 * is designed to work signed-out.
 */

import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // No project configured: the app runs signed-out on LocalStore, and there is
  // no session to refresh.
  if (!url || !anonKey) return NextResponse.next({ request });

  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Must be the next thing that happens. See rule 2 above.
  await supabase.auth.getUser();

  return response;
}

export const config = {
  /**
   * Everything except static assets. The samples exclusion matters: they are
   * several megabytes of audio, and running auth middleware on each one would
   * add a round trip per sample for no reason.
   */
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|samples/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp3|ogg|wav|woff2?)$).*)',
  ],
};
