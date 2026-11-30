-- Fix: "infinite recursion detected in policy for relation challenges".
--
-- The two policies written in …_rls_policies.sql pointed at each other:
--
--   challenges.SELECT        → EXISTS (… from challenge_results …)
--   challenge_results.SELECT → EXISTS (… from challenges …)
--
-- Each subquery is itself subject to the other table's RLS, so evaluating
-- either one required evaluating the other first. Postgres catches the cycle
-- and raises 42P17 on any SELECT against `challenges` — which means the bug
-- was not subtle, it simply needed a second user's rows in the table before
-- anything touched that code path.
--
-- Both policies are needed, and both genuinely are cross-table questions:
--
--   * the opponent must be able to read a challenge they have played,
--   * the creator must be able to read the opponent's score.
--
-- So the cross-table half of each check moves into a SECURITY DEFINER
-- function. A definer function runs as its owner and therefore does not
-- re-enter RLS, which breaks the cycle at exactly one point in each direction.
--
-- Neither function discloses anything. Each takes a challenge id and answers a
-- yes/no question about auth.uid()'s own relationship to it — "am I the
-- creator of this", "have I played this" — which is information the caller
-- already has. Neither returns a row, a user id or a score, and neither can be
-- used to enumerate: both are exact-id lookups.

-- ---------------------------------------------------------------------------
-- The two cycle-breaking predicates
-- ---------------------------------------------------------------------------

create or replace function public.is_challenge_creator(challenge uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.challenges c
    where c.id = challenge
      and c.creator_id = auth.uid()
  );
$$;

comment on function public.is_challenge_creator(uuid) is
  'RLS predicate. SECURITY DEFINER to break the challenges/challenge_results '
  'policy cycle; answers only about auth.uid().';

create or replace function public.has_challenge_result(challenge uuid)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select exists (
    select 1
    from public.challenge_results r
    where r.challenge_id = challenge
      and r.user_id = auth.uid()
  );
$$;

comment on function public.has_challenge_result(uuid) is
  'RLS predicate. SECURITY DEFINER to break the challenges/challenge_results '
  'policy cycle; answers only about auth.uid().';

-- Closed by default, then handed to `authenticated` only — a policy is
-- evaluated as the querying role, so `authenticated` does need EXECUTE. `anon`
-- does not: both functions are about auth.uid(), which is null for anon, and
-- neither table has an anon policy at all.
revoke execute on function public.is_challenge_creator(uuid) from public, anon;
revoke execute on function public.has_challenge_result(uuid) from public, anon;
grant execute on function public.is_challenge_creator(uuid) to authenticated;
grant execute on function public.has_challenge_result(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Re-state the two policies in terms of them
-- ---------------------------------------------------------------------------

drop policy "Challenges are readable by their participants" on public.challenges;

create policy "Challenges are readable by their participants"
  on public.challenges for select
  to authenticated
  using (
    creator_id = (select auth.uid())
    or public.has_challenge_result(id)
  );

drop policy "Challenge results are readable by both players" on public.challenge_results;

create policy "Challenge results are readable by both players"
  on public.challenge_results for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or public.is_challenge_creator(challenge_id)
  );
