/**
 * The service-role client. It bypasses row-level security completely, so it is
 * only for the two things a user must not be able to do themselves: write a
 * daily result, and read everybody's reminder subscriptions.
 *
 * `server-only` makes the build fail if this is ever imported from a client
 * component. The key has no NEXT_PUBLIC_ prefix, so Next would not inline it
 * in any case.
 */

import 'server-only';

import { createClient } from '@supabase/supabase-js';

import type { Database } from '../supabase/database.types';
import { supabaseConfig } from '../supabase/env';

export type AdminClient = ReturnType<typeof createClient<Database>>;

/** `null` when the key is not set, so a deploy without it degrades instead of crashing. */
export function createAdminClient(): AdminClient | null {
  const config = supabaseConfig();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!config || !key) return null;
  return createClient<Database>(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
