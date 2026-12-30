-- Leaderboards, from daily_results only.
--
-- Friend challenges are left out: people choose what to challenge each other
-- with, so those scores aren't comparable. Self-graded and practice sessions
-- never get near it.
--
-- `board` is today (the UTC day), week (Monday to Sunday, UTC) or all.

-- Everyone on a board, and nobody who has hidden themselves unless the caller is
-- looking at their friends. The caller is left out too when they are hidden, so
-- they see the same ranks as everyone else.
create or replace function private.board_scores(board text, me uuid, friends_only boolean)
returns table (user_id uuid, username text, score bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'utc')::date;
  first_day date;
begin
  case board
    when 'today' then first_day := today;
    when 'week' then first_day := pg_catalog.date_trunc('week', today::timestamp)::date;
    when 'all' then first_day := date '2000-01-01';
    else raise exception 'Unknown leaderboard' using errcode = '22023';
  end case;

  return query
    select p.id, p.username, sum(r.score)::bigint
    from public.daily_results r
    join public.profiles p on p.id = r.user_id
    where r.date between first_day and today
      and p.username is not null
      and case
        when friends_only then p.id = me or private.are_friends(p.id, me)
        else not p.hide_from_leaderboards
      end
    group by p.id, p.username;
end;
$$;

-- One page of 50, counted from 0. Ties share a rank and the next one skips, so
-- two firsts are followed by a third.
create or replace function public.leaderboard(
  board text,
  friends_only boolean default false,
  page int default 0
)
returns table (username text, score bigint, rank bigint, is_me boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
begin
  return query
    select s.username, s.score, rank() over (order by s.score desc), s.user_id = me
    from private.board_scores(board, me, friends_only) s
    order by s.score desc, s.username
    limit 50 offset 50 * least(greatest(page, 0), 1000000);
end;
$$;

-- The caller's own place, wherever it falls, and how many people are on the
-- board. Always one row; score and rank are null for someone who hasn't played.
-- A hidden caller gets the rank they would have.
create or replace function public.leaderboard_me(board text, friends_only boolean default false)
returns table (score bigint, rank bigint, players bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  mine bigint;
begin
  -- Friends boards always include the caller, so ask that one for their score.
  select s.score into mine from private.board_scores(board, me, true) s where s.user_id = me;
  return query
    select mine,
      case when mine is not null then count(*) filter (where s.score > mine) + 1 end,
      count(*)
    from private.board_scores(board, me, friends_only) s;
end;
$$;

-- The rank on the daily's own result screen has to agree with the Today board,
-- so it stops counting people who are hidden. Otherwise as before.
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
  with field as (
    select r.score, r.user_id
    from public.daily_results r
    join public.profiles p on p.id = r.user_id
    where r.date = day and (not p.hide_from_leaderboards or r.user_id = auth.uid())
  )
  select
    mine.score,
    mine.accuracy,
    mine.median_ms,
    (select count(*)::int + 1 from field f where f.score > mine.score),
    (select count(*)::int from field)
  from public.daily_results mine
  where mine.date = day
    and mine.user_id = auth.uid();
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.leaderboard(text, boolean, int),
  public.leaderboard_me(text, boolean)
from public, anon, authenticated;
grant execute on function
  public.leaderboard(text, boolean, int),
  public.leaderboard_me(text, boolean)
to authenticated;
