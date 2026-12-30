-- The daily challenge, created and scored on the server.
--
--   * ensure_daily_challenge() creates today's row. The scheduled job calls it
--     at 00:00 UTC, and so does the app whenever it opens the challenge, so a
--     day the job misses fixes itself on the first request.
--   * daily_results becomes write-only-by-the-server. /api/daily/submit
--     regenerates the questions from the seed, grades them, and inserts with
--     the service-role key.
--   * daily_standing() returns the caller's own score and rank.

-- ---------------------------------------------------------------------------
-- Only the server writes results
-- ---------------------------------------------------------------------------

-- Phase 4 let a client insert its own row, with a note that this phase would
-- move it. With the policy gone, no client role can write here at all. The
-- revokes say the same thing in grants, so a policy added by mistake later is
-- not enough on its own to reopen it.
drop policy "Daily results are insertable by their owner" on public.daily_results;

revoke insert, update, delete, truncate on public.daily_results from anon, authenticated;
revoke insert, update, delete, truncate on public.daily_challenges from anon, authenticated;

-- What was submitted, exactly as graded: [{"chosen": ["b3"], "responseMs": 1240}].
-- With the seed, enough to re-score any disputed result.
alter table public.daily_results
  add column answers jsonb not null default '[]'::jsonb
    check (jsonb_typeof(answers) = 'array'),
  add constraint daily_results_score_max check (score <= 1000);

-- sessions.score is also the server's to write. Restrictive, so it applies on
-- top of the owner policies rather than widening them.
create policy "Clients cannot insert a session score"
  on public.sessions as restrictive for insert
  to authenticated
  with check (score is null);

create policy "Clients cannot set a session score"
  on public.sessions as restrictive for update
  to authenticated
  using (true)
  with check (score is null);

-- ---------------------------------------------------------------------------
-- What each day asks
-- ---------------------------------------------------------------------------

-- The mode changes daily through the five ranked modes, and the level steps on
-- each time a mode comes back round. Levels are the lower-middle of each
-- ladder: everybody plays this, including someone on their second day.
--
-- Mirrored by dailySpec() in src/lib/daily/challenge.ts, which the app uses
-- when it has no Supabase project. src/lib/server/database.test.ts checks that
-- the two agree.
create or replace function public.daily_challenge_spec(
  day date,
  out mode public.mode_id,
  out level int
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  n int := day - date '1970-01-01';
  cycle int := n / 5;
begin
  case n % 5
    when 0 then mode := 'scaleDegrees'; level := (array[3, 4, 2])[cycle % 3 + 1];
    when 1 then mode := 'intervals';    level := (array[2, 3])[cycle % 2 + 1];
    when 2 then mode := 'chords';       level := (array[2, 3])[cycle % 2 + 1];
    when 3 then mode := 'progressions'; level := (array[1, 2, 3])[cycle % 3 + 1];
    else        mode := 'dictation';    level := (array[1, 2])[cycle % 2 + 1];
  end case;
end;
$$;

-- Definer because clients may not write daily_challenges. Safe to expose
-- because it takes no arguments: a caller can't choose the date, mode, level or
-- seed, and calling it again changes nothing.
--
-- The seed ends in a random part so that tomorrow's questions can't be worked
-- out from this file and the date.
create or replace function public.ensure_daily_challenge()
returns public.daily_challenges
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  spec record;
  result public.daily_challenges;
begin
  select * into result from public.daily_challenges d where d.date = today;
  if found then
    return result;
  end if;

  select * into spec from public.daily_challenge_spec(today);

  -- Two first requests can race. The loser's insert does nothing, and the
  -- select below then reads the winner's row.
  insert into public.daily_challenges (date, mode, level, seed, question_count)
  values (
    today, spec.mode, spec.level,
    'daily-' || today::text || '-' || left(replace(gen_random_uuid()::text, '-', ''), 16),
    10
  )
  on conflict (date) do nothing;

  select * into strict result from public.daily_challenges d where d.date = today;
  return result;
end;
$$;

comment on function public.ensure_daily_challenge() is
  'Returns today''s (UTC) challenge, creating it if needed. Idempotent.';

-- ---------------------------------------------------------------------------
-- The caller's own standing
-- ---------------------------------------------------------------------------

-- Definer because a rank needs everybody's scores and RLS shows a user only
-- their own. It returns only the caller's result and two counts. Ties share a
-- rank. No row when the caller has not played that day.
create or replace function public.daily_standing(day date)
returns table (
  score int,
  accuracy numeric,
  median_ms int,
  rank int,
  players int
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    mine.score,
    mine.accuracy,
    mine.median_ms,
    (select count(*)::int + 1 from public.daily_results o
      where o.date = mine.date and o.score > mine.score),
    (select count(*)::int from public.daily_results o where o.date = mine.date)
  from public.daily_results mine
  where mine.date = day
    and mine.user_id = auth.uid();
$$;

-- Closed first, then opened deliberately: Supabase's default privileges grant
-- EXECUTE on every new function to all three API roles.
revoke execute on function public.daily_challenge_spec(date) from public, anon, authenticated;
revoke execute on function public.ensure_daily_challenge() from public, anon, authenticated;
revoke execute on function public.daily_standing(date) from public, anon, authenticated;

-- anon too: signed-out users play the same challenge.
grant execute on function public.ensure_daily_challenge() to anon, authenticated, service_role;
grant execute on function public.daily_standing(date) to authenticated;
