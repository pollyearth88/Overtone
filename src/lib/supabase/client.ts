/**
 * The browser Supabase client.
 *
 * One instance per page load, cached in a module-level variable. Creating a
 * second one would mean two `onAuthStateChange` emitters, two token-refresh
 * timers racing each other against the same refresh token, and — because
 * refresh-token rotation is on — one of them losing that race and signing the
 * user out.
 *
 * `createBrowserClient` from `@supabase/ssr` rather than `createClient` from
 * `supabase-js`: it stores the session in cookies instead of localStorage,
 * which is what makes the same session visible to server components, route
 * handlers and middleware.
 */

'use client';

import { createBrowserClient } from '@supabase/ssr';

import type { Database } from './database.types';
import { supabaseConfig } from './env';

export type SupabaseBrowserClient = ReturnType<typeof createBrowserClient<Database>>;

let cached: SupabaseBrowserClient | null = null;

/**
 * The shared client, or `null` when no project is configured — which is a
 * normal state, not an error: the app runs signed-out on `LocalStore`.
 */
export function getSupabaseBrowserClient(): SupabaseBrowserClient | null {
  const config = supabaseConfig();
  if (!config) return null;

  cached ??= createBrowserClient<Database>(config.url, config.anonKey);
  return cached;
}

/** Test seam, and the hook the sign-out path uses to drop cached state. */
export function resetSupabaseBrowserClient(): void {
  cached = null;
}
