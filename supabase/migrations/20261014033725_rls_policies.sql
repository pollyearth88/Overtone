-- Row-level security on every table.
--
-- The rule, with two deliberate exceptions:
--
--   * Default: a user can read and write only rows where user_id = auth.uid().
--   * `daily_challenges` is world-readable — it is the same shared question set
--     for everybody, and signed-out visitors are allowed to play it.
--   * `challenges` is readable by its participants here, and by anyone holding
--     the link through public.challenge_by_id(). See that function's comment
--     for why a USING (true) policy would have been the wrong answer.
--
-- Two conventions throughout:
--
--   * `(select auth.uid())` rather than a bare `auth.uid()`. Wrapping it makes
--     Postgres hoist it into a one-off InitPlan instead of re-running the
--     function for every candidate row. On `answers`, which is the table that
--     actually grows, that is the difference between an index scan and a
--     per-row function call.
--   * One policy per command rather than FOR ALL, so each grant can be read
--     and revoked on its own. INSERT gets WITH CHECK, SELECT/DELETE get USING,
--     UPDATE gets both — without the WITH CHECK an UPDATE could move a row to
--     another user's id.
--
-- Nothing has an UPDATE policy it does not need. `answers` in particular is
-- append-only: an answer is a record of something that happened, and the
-- weakest-items analysis would be worthless if it could be rewritten.

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;

create policy "Profiles are readable by their owner"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

create policy "Profiles are updatable by their owner"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- No INSERT policy: handle_new_user() creates the row, and it is SECURITY
-- DEFINER so it bypasses RLS. No DELETE policy: deleting a profile without
-- deleting the auth user would leave an account that can sign in and has no
-- profile, so deletion goes through delete_account() instead.
--
-- Note for Phase 7: leaderboards need to show other people's usernames. That
-- must arrive as a view or RPC exposing username + score only — not by
-- loosening this SELECT policy, which would also publish `settings` and `plan`.

-- ---------------------------------------------------------------------------
-- skill_progress
-- ---------------------------------------------------------------------------

alter table public.skill_progress enable row level security;

create policy "Skill progress is readable by its owner"
  on public.skill_progress for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Skill progress is insertable by its owner"
  on public.skill_progress for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Skill progress is updatable by its owner"
  on public.skill_progress for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Skill progress is deletable by its owner"
  on public.skill_progress for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- sessions
-- ---------------------------------------------------------------------------

alter table public.sessions enable row level security;

create policy "Sessions are readable by their owner"
  on public.sessions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Sessions are insertable by their owner"
  on public.sessions for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- A session is opened and then closed, so this one does need UPDATE.
create policy "Sessions are updatable by their owner"
  on public.sessions for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Sessions are deletable by their owner"
  on public.sessions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- answers
-- ---------------------------------------------------------------------------

alter table public.answers enable row level security;

create policy "Answers are readable by their owner"
  on public.answers for select
  to authenticated
  using (user_id = (select auth.uid()));

-- The EXISTS is not redundant with the foreign key. A foreign-key check runs
-- with RLS bypassed, so without it a user could set user_id to themselves and
-- session_id to someone else's session — valid by the FK, and it would corrupt
-- the answer set that Phase 6 scores server-side.
create policy "Answers are insertable by their owner into their own session"
  on public.answers for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.sessions s
      where s.id = session_id
        and s.user_id = (select auth.uid())
    )
  );

create policy "Answers are deletable by their owner"
  on public.answers for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Deliberately no UPDATE policy — see the header note.

-- ---------------------------------------------------------------------------
-- item_stats
-- ---------------------------------------------------------------------------

alter table public.item_stats enable row level security;

create policy "Item stats are readable by their owner"
  on public.item_stats for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Item stats are insertable by their owner"
  on public.item_stats for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Item stats are updatable by their owner"
  on public.item_stats for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Item stats are deletable by their owner"
  on public.item_stats for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- streaks
-- ---------------------------------------------------------------------------

alter table public.streaks enable row level security;

create policy "Streaks are readable by their owner"
  on public.streaks for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Streaks are insertable by their owner"
  on public.streaks for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Streaks are updatable by their owner"
  on public.streaks for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Streaks are deletable by their owner"
  on public.streaks for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- daily_challenges — the one public table
-- ---------------------------------------------------------------------------

alter table public.daily_challenges enable row level security;

-- `anon` as well as `authenticated`: the spec lets signed-out users play the
-- daily challenge, they just cannot post a score.
create policy "Daily challenges are readable by everyone"
  on public.daily_challenges for select
  to anon, authenticated
  using (true);

-- No write policies at all. Rows are created by the Phase 6 scheduled Edge
-- Function using the service-role key, which bypasses RLS. A client that could
-- write here could choose its own questions for the whole world.

-- ---------------------------------------------------------------------------
-- daily_results
-- ---------------------------------------------------------------------------

alter table public.daily_results enable row level security;

create policy "Daily results are readable by their owner"
  on public.daily_results for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Daily results are insertable by their owner"
  on public.daily_results for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- No UPDATE and no DELETE: "one attempt per user per day" is the primary key,
-- and letting a row be deleted would turn that into "unlimited attempts".
-- Phase 6 moves the insert itself server-side so the score is computed from
-- the answers rather than sent by the client; this policy is what keeps a
-- client from writing a different user's result in the meantime.

-- ---------------------------------------------------------------------------
-- challenges
-- ---------------------------------------------------------------------------

alter table public.challenges enable row level security;

-- Participants only. Link visitors use public.challenge_by_id() instead, which
-- is an exact-id lookup and therefore cannot be used to enumerate the table.
create policy "Challenges are readable by their participants"
  on public.challenges for select
  to authenticated
  using (
    creator_id = (select auth.uid())
    or exists (
      select 1
      from public.challenge_results r
      where r.challenge_id = id
        and r.user_id = (select auth.uid())
    )
  );

create policy "Challenges are insertable by their creator"
  on public.challenges for insert
  to authenticated
  with check (creator_id = (select auth.uid()));

create policy "Challenges are updatable by their creator"
  on public.challenges for update
  to authenticated
  using (creator_id = (select auth.uid()))
  with check (creator_id = (select auth.uid()));

create policy "Challenges are deletable by their creator"
  on public.challenges for delete
  to authenticated
  using (creator_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- challenge_results
-- ---------------------------------------------------------------------------

alter table public.challenge_results enable row level security;

-- Both sides of a head-to-head have to see both scores, so the creator of the
-- challenge can read the opponent's row — and only on challenges they created.
create policy "Challenge results are readable by both players"
  on public.challenge_results for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.challenges c
      where c.id = challenge_id
        and c.creator_id = (select auth.uid())
    )
  );

create policy "Challenge results are insertable by their owner"
  on public.challenge_results for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- No UPDATE, no DELETE: one attempt per challenge, same reasoning as
-- daily_results.

-- ---------------------------------------------------------------------------
-- friendships
-- ---------------------------------------------------------------------------

alter table public.friendships enable row level security;

create policy "Friendships are readable by either side"
  on public.friendships for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or friend_id = (select auth.uid())
  );

-- You may only ever send a request as yourself.
create policy "Friendships are insertable by the requester"
  on public.friendships for insert
  to authenticated
  with check (user_id = (select auth.uid()));

-- Either side may update: the recipient to accept (status -> 'accepted'), the
-- requester to re-send. Neither may change who the row is about, which is what
-- the WITH CHECK pins down.
create policy "Friendships are updatable by either side"
  on public.friendships for update
  to authenticated
  using (
    user_id = (select auth.uid())
    or friend_id = (select auth.uid())
  )
  with check (
    user_id = (select auth.uid())
    or friend_id = (select auth.uid())
  );

-- Either side may remove the friendship or decline the request.
create policy "Friendships are deletable by either side"
  on public.friendships for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    or friend_id = (select auth.uid())
  );
