-- Friend challenges: created and scored by the server, one attempt each.
--
--   1. The app calls create_challenge(), which picks the seed.
--   2. The creator plays. The app grades it and calls record_challenge_result().
--      Until then nobody else can see that the challenge exists.
--   3. Anyone with the link plays the same questions, graded the same way.
--
-- The creator's own attempt is a challenge_results row like everybody else's, so
-- one primary key enforces "one attempt" for all of them. creator_score is a
-- copy, and its being set is what makes the challenge visible.

alter table public.challenge_results
  -- As graded: [{"chosen": ["b3"], "responseMs": 1240}].
  add column answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  add constraint challenge_results_score_max check (score <= 1000);

alter table public.challenges
  alter column question_count set default 10,
  add constraint challenges_creator_score_max check (creator_score <= 1000);

-- A creator may read their opponents' rows, which must not include what each
-- opponent answered. Nobody needs `answers` but the server.
revoke select on public.challenge_results from anon, authenticated;
grant select (challenge_id, user_id, score, accuracy, median_ms, created_at)
  on public.challenge_results to authenticated;

-- Who a challenge is waiting on: friends it was sent to, a rematch's opponent,
-- and anyone who opened the link while signed in.
create table public.challenge_invites (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

create index challenge_invites_user_idx on public.challenge_invites (user_id, created_at desc);

alter table public.challenge_invites enable row level security;
revoke all on public.challenge_invites from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Writing: the server only
-- ---------------------------------------------------------------------------

-- status: created, no-username, limit, not-found, unavailable, not-friends.
-- An opponent has to be a friend or someone the creator has already played, so
-- this can't be used to put challenges in front of strangers.
create or replace function public.create_challenge(
  p_creator uuid,
  p_mode public.mode_id,
  p_level int,
  p_opponent text default null
)
returns table (status text, id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  them uuid;
  made uuid;
begin
  if not exists (
    select 1 from public.profiles p where p.id = p_creator and p.username is not null
  ) then
    return query select 'no-username', null::uuid;
    return;
  end if;

  if p_opponent is not null then
    them := private.user_by_name(p_opponent);
    if them is null or them = p_creator then
      return query select 'not-found', null::uuid;
      return;
    end if;
    if private.is_blocked(p_creator, them) then
      return query select 'unavailable', null::uuid;
      return;
    end if;
    if not private.are_friends(p_creator, them) and not exists (
      select 1
      from public.challenges c
      join public.challenge_results a on a.challenge_id = c.id and a.user_id = p_creator
      join public.challenge_results b on b.challenge_id = c.id and b.user_id = them
      where c.creator_id in (p_creator, them)
    ) then
      return query select 'not-friends', null::uuid;
      return;
    end if;
  end if;

  -- Far more than anyone plays. Stops one account filling the table.
  if (
    select count(*) from public.challenges c
    where c.creator_id = p_creator and c.created_at > now() - interval '1 day'
  ) >= 50 then
    return query select 'limit', null::uuid;
    return;
  end if;

  insert into public.challenges (creator_id, mode, level, seed, question_count)
  values (
    p_creator, p_mode, p_level,
    'challenge-' || replace(gen_random_uuid()::text, '-', ''),
    10
  )
  returning challenges.id into made;

  if them is not null then
    insert into public.challenge_invites (challenge_id, user_id) values (made, them);
  end if;

  return query select 'created', made;
end;
$$;

-- Returns: saved, duplicate, expired, not-found, no-username.
create or replace function public.record_challenge_result(
  p_challenge uuid,
  p_player uuid,
  p_score int,
  p_accuracy numeric,
  p_median_ms int,
  p_answers jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.challenges;
begin
  select * into c from public.challenges x where x.id = p_challenge for update;
  if not found then return 'not-found'; end if;

  if not exists (
    select 1 from public.profiles p where p.id = p_player and p.username is not null
  ) then
    return 'no-username';
  end if;

  if c.creator_id <> p_player
    and (c.creator_score is null or private.is_blocked(c.creator_id, p_player)) then
    return 'not-found';
  end if;

  if exists (
    select 1 from public.challenge_results r
    where r.challenge_id = c.id and r.user_id = p_player
  ) then
    return 'duplicate';
  end if;

  -- An hour's grace for an attempt that was under way, the same as the daily's.
  if c.expires_at + interval '1 hour' <= now() then return 'expired'; end if;

  insert into public.challenge_results
    (challenge_id, user_id, score, accuracy, median_ms, answers)
  values (c.id, p_player, p_score, p_accuracy, p_median_ms, p_answers)
  on conflict do nothing;
  if not found then return 'duplicate'; end if;

  if c.creator_id = p_player then
    -- The seven days start when the link becomes usable.
    update public.challenges x
    set creator_score = p_score, expires_at = now() + interval '7 days'
    where x.id = c.id;
  end if;
  return 'saved';
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading
-- ---------------------------------------------------------------------------

-- What a link shows. Signed-out visitors get everything but the seed, which is
-- as good as the answers and which they can't use until they sign in anyway.
-- Usernames only: the version this replaces also returned a display name, which
-- for a Google sign-in is somebody's real name.
drop function public.challenge_by_id(uuid);

create function public.challenge_by_id(challenge uuid)
returns table (
  id uuid,
  mode public.mode_id,
  level int,
  question_count int,
  seed text,
  creator_username text,
  creator_score int,
  expires_at timestamptz,
  expired boolean,
  is_creator boolean,
  played boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.mode, c.level, c.question_count,
    case
      when c.expires_at + interval '1 hour' > now() and exists (
        select 1 from public.profiles me where me.id = auth.uid() and me.username is not null
      ) then c.seed
    end,
    p.username,
    c.creator_score,
    c.expires_at,
    c.expires_at <= now(),
    coalesce(c.creator_id = auth.uid(), false),
    exists (
      select 1 from public.challenge_results r
      where r.challenge_id = c.id and r.user_id = auth.uid()
    )
  from public.challenges c
  join public.profiles p on p.id = c.creator_id
  where c.id = challenge
    and p.username is not null
    -- Before the creator has played there is no score to beat, so no challenge.
    and (c.creator_score is not null or c.creator_id = auth.uid())
    and not coalesce(private.is_blocked(c.creator_id, auth.uid()), false);
$$;

comment on function public.challenge_by_id(uuid) is
  'What a share link shows. Exact id only; never returns a user id, an email or a real name.';

-- Puts an opened challenge into the caller's "Your turn". Does nothing for one
-- they made, have played, or can no longer play.
create or replace function public.open_challenge(challenge uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
begin
  insert into public.challenge_invites (challenge_id, user_id)
  select c.id, me
  from public.challenges c
  where c.id = challenge
    and c.creator_id <> me
    and c.creator_score is not null
    and c.expires_at > now()
    and not private.is_blocked(c.creator_id, me)
  on conflict do nothing;
end;
$$;

-- Sends a finished challenge to a friend. Returns: sent, already-played,
-- not-friends, not-found.
create or replace function public.invite_to_challenge(challenge uuid, friend text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(friend);
begin
  if them is null or not exists (
    select 1 from public.challenges c
    where c.id = challenge and c.creator_id = me
      and c.creator_score is not null and c.expires_at > now()
  ) then
    return 'not-found';
  end if;
  if not private.are_friends(me, them) or private.is_blocked(me, them) then
    return 'not-friends';
  end if;
  if exists (
    select 1 from public.challenge_results r where r.challenge_id = challenge and r.user_id = them
  ) then
    return 'already-played';
  end if;
  insert into public.challenge_invites (challenge_id, user_id) values (challenge, them)
  on conflict do nothing;
  return 'sent';
end;
$$;

-- The results screen. The creator sees everyone who has played; anyone else sees
-- themselves and the creator. Nothing until the caller has played.
create or replace function public.challenge_scores(challenge uuid)
returns table (
  username text,
  score int,
  accuracy numeric,
  median_ms int,
  is_me boolean,
  is_creator boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.username, r.score, r.accuracy, r.median_ms,
    r.user_id = auth.uid(),
    r.user_id = c.creator_id
  from public.challenges c
  join public.challenge_results r on r.challenge_id = c.id
  join public.profiles p on p.id = r.user_id
  where c.id = challenge
    and exists (
      select 1 from public.challenge_results mine
      where mine.challenge_id = c.id and mine.user_id = auth.uid()
    )
    and (r.user_id in (auth.uid(), c.creator_id) or c.creator_id = auth.uid())
    and (r.user_id = auth.uid() or not private.is_blocked(r.user_id, auth.uid()))
  order by r.created_at desc;
$$;

-- The Play tab's list. `state` is one of:
--   your-turn   waiting on the caller, including their own unfinished first go
--   waiting     the caller has played and nobody else has
--   finished    somebody has played the caller, or time ran out on a played one
-- For a creator with several opponents, `opponent_*` is the latest of them and
-- `opponents` how many there are.
create or replace function public.my_challenges()
returns table (
  id uuid,
  mode public.mode_id,
  level int,
  state text,
  is_creator boolean,
  expires_at timestamptz,
  my_score int,
  opponent_username text,
  opponent_score int,
  opponents int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
begin
  return query
    with mine as (
      select c.*, r.score as own_score, greatest(c.created_at, r.created_at) as touched
      from public.challenges c
      left join public.challenge_results r on r.challenge_id = c.id and r.user_id = me
      where (
          c.creator_id = me
          or r.user_id is not null
          or (
            c.creator_score is not null
            and exists (
              select 1 from public.challenge_invites i
              where i.challenge_id = c.id and i.user_id = me
            )
          )
        )
        and not private.is_blocked(c.creator_id, me)
        -- One nobody can play any more and the caller never did is just noise.
        and (r.user_id is not null or c.expires_at > now())
    ),
    versus as (
      select m.*,
        case when m.creator_id = me then latest.name else cp.username end as their_name,
        case when m.creator_id = me then latest.score else m.creator_score end as their_score,
        case when m.creator_id = me then coalesce(latest.n, 0) else 1 end as n
      from mine m
      join public.profiles cp on cp.id = m.creator_id
      left join lateral (
        select p.username as name, o.score, (count(*) over ())::int as n
        from public.challenge_results o
        join public.profiles p on p.id = o.user_id
        where o.challenge_id = m.id and o.user_id <> m.creator_id
          and not private.is_blocked(o.user_id, me)
        order by o.created_at desc
        limit 1
      ) latest on true
    )
    select v.id, v.mode, v.level,
      case
        when v.own_score is null then 'your-turn'
        when v.n = 0 and v.expires_at > now() then 'waiting'
        else 'finished'
      end,
      v.creator_id = me,
      v.expires_at,
      v.own_score,
      v.their_name,
      v.their_score,
      v.n
    from versus v
    order by v.touched desc
    limit 100;
end;
$$;

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.create_challenge(uuid, public.mode_id, int, text),
  public.record_challenge_result(uuid, uuid, int, numeric, int, jsonb),
  public.challenge_by_id(uuid),
  public.open_challenge(uuid),
  public.invite_to_challenge(uuid, text),
  public.challenge_scores(uuid),
  public.my_challenges()
from public, anon, authenticated;

-- These two take a user id and a score as arguments, so only the app's server
-- may call them.
grant execute on function
  public.create_challenge(uuid, public.mode_id, int, text),
  public.record_challenge_result(uuid, uuid, int, numeric, int, jsonb)
to service_role;

-- A signed-out visitor opening a link is the whole point of the link.
grant execute on function public.challenge_by_id(uuid) to anon, authenticated;
grant execute on function
  public.open_challenge(uuid),
  public.invite_to_challenge(uuid, text),
  public.challenge_scores(uuid),
  public.my_challenges()
to authenticated;
