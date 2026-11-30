-- Profile creation, username claiming, account deletion, challenge-by-id.
--
-- Every function here is SECURITY DEFINER with `set search_path = ''`. That
-- combination is deliberate: SECURITY DEFINER because each one has to do
-- something the caller's own grants do not allow (write auth.users, read
-- another user's row, check a username without exposing the profiles table);
-- the empty search_path because a definer function that resolves unqualified
-- names through the *caller's* search_path is the standard way to turn one of
-- these into a privilege-escalation bug.
--
-- Each one is also narrow by construction: it either acts on auth.uid()'s own
-- row, or it returns a fixed set of non-sensitive columns for a row the caller
-- already proved they know the id of.

-- ---------------------------------------------------------------------------
-- A profile row per auth user, created by the database
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- `username` is left null: the user picks it at /auth/username. Deriving one
  -- from the email would publish the local part of their address.
  --
  -- display_name comes from the OAuth provider when there is one (Google sends
  -- `full_name`), and is simply absent for magic-link sign-ups.
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(
      left(
        coalesce(
          new.raw_user_meta_data ->> 'full_name',
          new.raw_user_meta_data ->> 'name',
          ''
        ),
        40
      ),
      ''
    )
  )
  -- Idempotent: Supabase can retry a signup, and a failed trigger would
  -- otherwise abort the user's creation entirely.
  on conflict (id) do nothing;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Username availability and claiming
-- ---------------------------------------------------------------------------

-- Deliberately SECURITY DEFINER: the profiles table is readable only by its
-- owner, so a plain SELECT could never answer "is this name taken". Returning
-- a bare boolean for a name the caller already typed is the same disclosure
-- every signup form in existence makes, and it is strictly less than letting
-- the client read profiles.
create or replace function public.username_available(candidate text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select
    candidate ~ '^[a-z0-9_]{3,20}$'
    and not exists (
      select 1 from public.profiles where username = candidate
    );
$$;

comment on function public.username_available(text) is
  'True when `candidate` is well-formed and unclaimed. Lowercase only.';

-- Claims a username for the calling user. Definer because it must survive the
-- UNIQUE violation and turn it into a message the UI can show, which means
-- catching it inside the function rather than letting it abort the request.
create or replace function public.claim_username(candidate text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalised text := lower(trim(candidate));
  result public.profiles;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if normalised !~ '^[a-z0-9_]{3,20}$' then
    raise exception
      'A username is 3-20 characters, using letters, numbers and underscores only'
      using errcode = '22023';
  end if;

  -- One claim per account. Changing it later is a Phase 7 concern and would
  -- need to deal with leaderboard history, so it is refused rather than
  -- silently allowed.
  if exists (
    select 1 from public.profiles
    where id = auth.uid() and username is not null
  ) then
    raise exception 'This account already has a username'
      using errcode = '22023';
  end if;

  begin
    update public.profiles
      set username = normalised
      where id = auth.uid()
      returning * into result;
  exception when unique_violation then
    raise exception 'That username is taken' using errcode = '23505';
  end;

  if result.id is null then
    raise exception 'No profile for the signed-in user' using errcode = 'P0002';
  end if;

  return result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Delete account
-- ---------------------------------------------------------------------------

-- Settings → "Delete account". Every table referencing auth.users does so with
-- ON DELETE CASCADE, so this single DELETE removes the profile, all progress,
-- every session and answer, the streak, the daily and challenge results and
-- both directions of every friendship.
--
-- Definer because deleting from auth.users is not something an `authenticated`
-- client may do; the function is safe because the WHERE clause is auth.uid()
-- and takes no argument, so there is nothing for a caller to redirect.
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  delete from auth.users where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- A challenge, readable by anyone holding its id
-- ---------------------------------------------------------------------------

-- "Challenges are readable by anyone with the id" cannot be expressed as an
-- RLS policy: a policy sees the row, not how the caller came by its id, so the
-- nearest policy — USING (true) — would also let any signed-in user SELECT the
-- whole table and learn who challenged whom.
--
-- So the table itself stays private to its participants (see the RLS
-- migration) and link visitors come through here instead: an exact-id lookup
-- returning a fixed, non-sensitive set of columns. The uuid is the capability,
-- and it cannot be enumerated.
create or replace function public.challenge_by_id(challenge uuid)
returns table (
  id uuid,
  mode public.mode_id,
  level int,
  seed text,
  question_count int,
  creator_score int,
  creator_username text,
  creator_display_name text,
  created_at timestamptz,
  expires_at timestamptz
)
language sql
security definer
set search_path = ''
stable
as $$
  select
    c.id,
    c.mode,
    c.level,
    c.seed,
    c.question_count,
    c.creator_score,
    p.username,
    p.display_name,
    c.created_at,
    c.expires_at
  from public.challenges c
  join public.profiles p on p.id = c.creator_id
  where c.id = challenge
    and c.expires_at > now();
$$;

comment on function public.challenge_by_id(uuid) is
  'Public read of one challenge by exact id. Never exposes creator_id or email.';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

-- Postgres grants EXECUTE on new functions to PUBLIC by default. Revoke that
-- and hand it back deliberately, so adding a function cannot accidentally
-- expose it to anonymous callers.
revoke execute on function public.username_available(text) from public;
revoke execute on function public.claim_username(text) from public;
revoke execute on function public.delete_account() from public;
revoke execute on function public.challenge_by_id(uuid) from public;

-- Signed-out visitors need the username check (the picker runs right after a
-- first sign-in, but also powers Phase 7's friend lookup) and the challenge
-- read (that is the whole point of a share link).
grant execute on function public.username_available(text) to anon, authenticated;
grant execute on function public.challenge_by_id(uuid) to anon, authenticated;

-- These two act on auth.uid(), so they are meaningless without a session.
grant execute on function public.claim_username(text) to authenticated;
grant execute on function public.delete_account() to authenticated;
