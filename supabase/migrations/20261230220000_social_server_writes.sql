-- Close the social tables to direct writes, and run friendships through functions.
--
-- Three gaps left open since Phase 4, when nothing used these tables:
--
--   * a client could insert and update `challenges`, creator_score included,
--     and insert `challenge_results`. Both become server-write only, the way
--     `daily_results` is.
--   * either side could update a friendship, so whoever sent a request could
--     also accept it. Every change now goes through a function that knows which
--     side is asking.
--   * a user could update any column of their own profile, including `plan` and
--     `username`. The second one also walked around claim_username().

-- ---------------------------------------------------------------------------
-- challenges and challenge_results: the server writes, participants read
-- ---------------------------------------------------------------------------

drop policy "Challenges are insertable by their creator" on public.challenges;
drop policy "Challenges are updatable by their creator" on public.challenges;
drop policy "Challenges are deletable by their creator" on public.challenges;
drop policy "Challenge results are insertable by their owner" on public.challenge_results;

revoke insert, update, delete, truncate on public.challenges from anon, authenticated;
revoke insert, update, delete, truncate on public.challenge_results from anon, authenticated;

-- Nor read directly. RLS lets participants see these rows, with the other person's
-- user id in them, and knows nothing about blocks. The functions in the next
-- migration return usernames and do.
revoke select on public.challenges from anon, authenticated;
revoke select on public.challenge_results from anon, authenticated;

-- ---------------------------------------------------------------------------
-- What the old rules may have let in
-- ---------------------------------------------------------------------------

-- No released screen has ever written these tables, so any row in them was put
-- there by hand, with whatever score its author liked. Nothing is deleted. Each is
-- closed and stops counting: with no creator score, nobody is shown it. The clamp
-- is so that one absurd value can't stop the next migration.
update public.challenges set creator_score = null, expires_at = least(expires_at, now());
update public.challenge_results set score = least(score, 1000);
-- A friendship the other person never agreed to becomes a request they can answer.
update public.friendships set status = 'pending' where status = 'accepted';
-- There is no paid plan yet, so nobody has bought this.
update public.profiles set plan = 'free' where plan <> 'free';

-- ---------------------------------------------------------------------------
-- profiles: only the columns a user may change
-- ---------------------------------------------------------------------------

-- `plan` is what somebody pays for, and `username` has rules that only
-- claim_username() checks.
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
grant update (settings, display_name, hide_from_leaderboards) on public.profiles to authenticated;

-- Settings are a few hundred bytes. `not valid` checks new writes only, so an
-- oversized one already there can't stop this migration.
alter table public.profiles
  add constraint profiles_settings_size check (octet_length(settings::text) <= 16384) not valid;

-- ---------------------------------------------------------------------------
-- Helpers. In `private`, which no API role can reach.
-- ---------------------------------------------------------------------------

-- The caller, who must be signed in and have a username: every social feature
-- identifies people by it.
create or replace function private.player()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = me and p.username is not null) then
    raise exception 'Choose a username first' using errcode = '42501';
  end if;
  return me;
end;
$$;

create or replace function private.user_by_name(name text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.profiles p where p.username = lower(trim(name));
$$;

-- ---------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

comment on table public.blocks is
  'Read and written only by functions. A direct read would tell someone who blocked them.';

alter table public.blocks enable row level security;
revoke all on public.blocks from anon, authenticated;

-- Works both ways: neither person can reach the other.
create or replace function private.is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks x
    where (x.blocker_id = a and x.blocked_id = b)
       or (x.blocker_id = b and x.blocked_id = a)
  );
$$;

-- ---------------------------------------------------------------------------
-- Friendships
-- ---------------------------------------------------------------------------

drop policy "Friendships are insertable by the requester" on public.friendships;
drop policy "Friendships are updatable by either side" on public.friendships;
drop policy "Friendships are deletable by either side" on public.friendships;
-- Reading goes through list_friends(): a direct read shows user ids, and sending
-- somebody a request would be enough to learn theirs.
revoke all on public.friendships from anon, authenticated;

-- One row per pair, whoever asked. Without it, two people asking each other at
-- the same moment would leave two rows.
delete from public.friendships a
using public.friendships b
where a.user_id = b.friend_id
  and a.friend_id = b.user_id
  and (a.status = 'pending' and (b.status = 'accepted' or a.user_id > b.user_id)
       or a.status = 'accepted' and b.status = 'accepted' and a.user_id > b.user_id);

create unique index friendships_pair_idx
  on public.friendships (least(user_id, friend_id), greatest(user_id, friend_id));

create or replace function private.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.user_id = a and f.friend_id = b) or (f.user_id = b and f.friend_id = a))
  );
$$;

-- Requests, accepts, removals and blocks between the same two people take turns,
-- so a request can't slip in behind a block.
create or replace function private.lock_pair(a uuid, b uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(least(a, b)::text || greatest(a, b)::text, 0)
  );
$$;

-- How many requests each person sent on each UTC day. Counted apart from the
-- friendships themselves, or cancelling a request would hand it back.
create table public.friend_request_counts (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  sent int not null default 0 check (sent between 0 and 20),
  primary key (user_id, day)
);

alter table public.friend_request_counts enable row level security;
revoke all on public.friend_request_counts from anon, authenticated;

-- Returns what happened rather than raising, because every outcome is something
-- the screen has words for:
--   sent, accepted (they had already asked you), already-sent, already-friends,
--   not-found, self, unavailable (a block, either way), limit
create or replace function public.send_friend_request(target text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(target);
  existing public.friendships;
begin
  if them is null then return 'not-found'; end if;
  if them = me then return 'self'; end if;

  perform private.lock_pair(me, them);
  if private.is_blocked(me, them) then return 'unavailable'; end if;

  select * into existing from public.friendships f
  where (f.user_id = me and f.friend_id = them) or (f.user_id = them and f.friend_id = me);

  if found then
    if existing.status = 'accepted' then return 'already-friends'; end if;
    if existing.user_id = me then return 'already-sent'; end if;
    -- They asked first, so this is the recipient saying yes.
    update public.friendships f set status = 'accepted'
    where f.user_id = them and f.friend_id = me;
    return 'accepted';
  end if;

  insert into public.friend_request_counts as c (user_id, day, sent)
  values (me, (now() at time zone 'utc')::date, 1)
  on conflict (user_id, day) do update set sent = c.sent + 1 where c.sent < 20;
  if not found then return 'limit'; end if;

  insert into public.friendships (user_id, friend_id, status) values (me, them, 'pending');
  return 'sent';
end;
$$;

-- Only the person who was asked can answer. False when there is no such request,
-- which includes one the caller sent themselves.
create or replace function public.respond_to_friend_request(requester text, accept boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(requester);
begin
  if them is null then return false; end if;
  perform private.lock_pair(me, them);

  if accept then
    update public.friendships f set status = 'accepted'
    where f.user_id = them and f.friend_id = me and f.status = 'pending';
  else
    delete from public.friendships f
    where f.user_id = them and f.friend_id = me and f.status = 'pending';
  end if;
  return found;
end;
$$;

-- Ends a friendship, or takes back a request the caller sent.
create or replace function public.remove_friend(friend text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(friend);
begin
  if them is null then return false; end if;
  perform private.lock_pair(me, them);
  delete from public.friendships f
  where (f.user_id = me and f.friend_id = them)
     or (f.user_id = them and f.friend_id = me and f.status = 'accepted');
  return found;
end;
$$;

create or replace function public.block_user(target text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(target);
begin
  if them is null or them = me then return false; end if;
  perform private.lock_pair(me, them);
  insert into public.blocks (blocker_id, blocked_id) values (me, them) on conflict do nothing;
  delete from public.friendships f
  where (f.user_id = me and f.friend_id = them) or (f.user_id = them and f.friend_id = me);
  return true;
end;
$$;

create or replace function public.unblock_user(target text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(target);
begin
  delete from public.blocks b where b.blocker_id = me and b.blocked_id = them;
  return found;
end;
$$;

-- Everyone the caller has a relationship with, by username. Being blocked by
-- someone is not in here.
create or replace function public.list_friends()
returns table (username text, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
begin
  return query
    select p.username,
      case
        when f.status = 'accepted' then 'friends'
        when f.friend_id = me then 'incoming'
        else 'outgoing'
      end
    from public.friendships f
    join public.profiles p
      on p.id = case when f.user_id = me then f.friend_id else f.user_id end
    where (f.user_id = me or f.friend_id = me) and p.username is not null
    union all
    select p.username, 'blocked'
    from public.blocks b
    join public.profiles p on p.id = b.blocked_id
    where b.blocker_id = me and p.username is not null
    order by 1;
end;
$$;

-- Supabase grants EXECUTE on new functions to all three API roles by default, so
-- close everything and reopen what is meant to be called.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function
  public.send_friend_request(text),
  public.respond_to_friend_request(text, boolean),
  public.remove_friend(text),
  public.block_user(text),
  public.unblock_user(text),
  public.list_friends()
from public, anon, authenticated;
grant execute on function
  public.send_friend_request(text),
  public.respond_to_friend_request(text, boolean),
  public.remove_friend(text),
  public.block_user(text),
  public.unblock_user(text),
  public.list_friends()
to authenticated;
