/**
 * Where the Supabase credentials come from, and what happens when they are
 * absent.
 *
 * Overtone has to work with no Supabase project at all. Phase 3 shipped a
 * fully usable app on `LocalStore` alone, CI builds without secrets, and a
 * contributor cloning the repo should get a running app before they get an
 * account. So every entry point asks `isSupabaseConfigured()` first and falls
 * back to signed-out local mode rather than throwing.
 *
 * Both values are public: they are compiled into the client bundle, and what
 * protects the data is row-level security, not the secrecy of the anon key.
 * The service-role key is a different thing entirely and appears nowhere under
 * `src/` — only `scripts/check-rls.mjs` reads it, from a separate file.
 */

/**
 * Read at module scope deliberately. `process.env.NEXT_PUBLIC_*` is replaced
 * with a literal at build time, so it has to be referenced statically — a
 * dynamic `process.env[name]` lookup would compile to `undefined` in the
 * browser.
 */
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/** True when both variables are present and non-empty. */
export function isSupabaseConfigured(): boolean {
  return Boolean(URL && ANON_KEY);
}

/**
 * The config, or `null` when unconfigured. Returning null rather than throwing
 * is what lets a caller choose the local-only path; `requireSupabaseConfig()`
 * is for the places that genuinely cannot continue.
 */
export function supabaseConfig(): SupabaseConfig | null {
  return URL && ANON_KEY ? { url: URL, anonKey: ANON_KEY } : null;
}

/** For code that is only reached once sign-in is possible. */
export function requireSupabaseConfig(): SupabaseConfig {
  const config = supabaseConfig();
  if (!config) {
    throw new Error(
      'Supabase is not configured. Copy .env.example to .env.local and set ' +
        'NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.',
    );
  }
  return config;
}
