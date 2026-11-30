-- Corrective migration: close the function grants the previous one missed, and
-- index the two foreign keys the performance advisor found.
--
-- Why this is a separate migration rather than an edit to
-- …_profiles_trigger_and_rpcs.sql: that migration has already run, and applied
-- history is append-only. The mistake is worth recording anyway, because it is
-- not obvious and it will bite again the next time a function is added.
--
-- THE MISTAKE: `revoke execute ... from public` is not sufficient on Supabase.
-- A stock Supabase database ships with
--
--   alter default privileges in schema public
--     grant execute on functions to anon, authenticated, service_role;
--
-- so every new function arrives with THREE separate grants on top of the
-- PUBLIC one Postgres adds itself. Revoking PUBLIC removed one of four and
-- left `anon=X` sitting there — which `supabase db lint` duly reported as
-- "Public Can Execute SECURITY DEFINER Function". Revoking from a role has to
-- name that role.
--
-- The rule for this project: a new function in `public` is closed by default.
-- Revoke from public, anon and authenticated, then grant back only to the
-- roles that genuinely need it.

-- ---------------------------------------------------------------------------
-- Trigger functions are not API endpoints
-- ---------------------------------------------------------------------------

-- Neither of these is callable in any useful way over REST — Postgres refuses
-- to run a function returning `trigger` outside a trigger context — but
-- `handle_new_user` is SECURITY DEFINER, and a definer function reachable by
-- `anon` is exactly the shape of thing that becomes a problem after someone
-- later changes its body. Close both.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- These two act on auth.uid(), so a signed-out caller has no business calling
-- them. Both already raised 42501 for `anon` on their own; this makes the
-- grant say so too, rather than relying on the function body to be the only
-- line of defence.
-- ---------------------------------------------------------------------------

revoke execute on function public.claim_username(text) from anon;
revoke execute on function public.delete_account() from anon;

-- ---------------------------------------------------------------------------
-- Deliberately still open to `anon`
-- ---------------------------------------------------------------------------

-- `username_available(text)` and `challenge_by_id(uuid)` remain callable by
-- `anon`, and the linter will keep reporting them under lint 0028. That is
-- accepted, not overlooked:
--
--   * username_available is called from the username picker, which runs on a
--     session that has only just been created, and from Phase 7's friend
--     lookup. It returns one boolean about a string the caller already typed.
--   * challenge_by_id is the share-link read. A signed-out visitor opening a
--     challenge URL is the whole point of the feature, and the uuid is the
--     capability.
--
-- Both are SECURITY DEFINER precisely so they can answer without the caller
-- being able to read the underlying tables, and both are exact-match lookups,
-- so neither can be used to enumerate anything.

-- ---------------------------------------------------------------------------
-- Covering indexes for the two session foreign keys
-- ---------------------------------------------------------------------------

-- Without these, deleting a session has to sequentially scan both result
-- tables to enforce ON DELETE SET NULL. Nothing deletes sessions yet, but
-- `delete_account()` cascades through them, so it would be the slowest thing
-- in the app the first time anyone used it.
create index daily_results_session_idx
  on public.daily_results (session_id);
create index challenge_results_session_idx
  on public.challenge_results (session_id);
