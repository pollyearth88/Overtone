/**
 * The server-side Supabase client, for Server Components, Route Handlers and
 * Server Actions.
 *
 * A fresh client per request, never cached in a module variable: a module
 * variable on the server is shared across every concurrent request, so caching
 * one here would hand one user's session to another. The browser client caches
 * precisely because the opposite is true there — one page load, one user.
 *
 * `cookies()` is async in Next 15+, so this function is too.
 */

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

import type { Database } from './database.types';
import { supabaseConfig } from './env';

export type SupabaseServerClient = ReturnType<typeof createServerClient<Database>>;

/**
 * A request-scoped client, or `null` when no project is configured.
 *
 * The `setAll` catch is not laziness. Server Components are rendered after the
 * response headers are settled, so writing a cookie from one throws — but the
 * client still needs to be able to *try*, because the same factory is used by
 * Route Handlers where writing is both possible and necessary. Swallowing the
 * error in the read-only case is safe specifically because `middleware.ts`
 * refreshes the session on every request, so a token that could not be written
 * here has already been written there.
 */
export async function createSupabaseServerClient(): Promise<SupabaseServerClient | null> {
  const config = supabaseConfig();
  if (!config) return null;

  const cookieStore = await cookies();

  return createServerClient<Database>(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Rendering a Server Component — see the note above.
        }
      },
    },
  });
}

/**
 * The signed-in user, or `null`.
 *
 * Always `getUser()`, never `getSession()`. `getSession()` returns whatever is
 * in the cookie without checking it, which on the server means trusting a
 * value the client could have written. `getUser()` verifies the JWT with the
 * auth server, so it is the only one of the two that answers "who is this,
 * really".
 */
export async function getServerUser() {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}
