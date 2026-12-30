-- Reporting a username, and refusing the worst ones up front.

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  -- Kept without a name if the reporter deletes their account.
  reporter_id uuid references auth.users (id) on delete set null,
  reported_id uuid not null references auth.users (id) on delete cascade,
  -- As it read at the time.
  username text not null,
  reason text not null check (reason in ('username', 'cheating', 'harassment', 'other')),
  created_at timestamptz not null default now(),
  unique (reporter_id, reported_id, reason)
);

create index reports_reported_idx on public.reports (reported_id);

comment on table public.reports is
  'Written by report_user(), read in the dashboard. No API role can see it.';

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;

-- Returns: reported, not-found, limit. Reporting the same person for the same
-- thing twice is quietly the same report.
create or replace function public.report_user(target text, reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := private.player();
  them uuid := private.user_by_name(target);
begin
  if them is null or them = me then return 'not-found'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(me::text, 2));
  if (
    select count(*) from public.reports r
    where r.reporter_id = me and r.created_at > now() - interval '1 day'
  ) >= 20 then
    return 'limit';
  end if;
  insert into public.reports (reporter_id, reported_id, username, reason)
  values (me, them, lower(trim(target)), reason)
  on conflict do nothing;
  return 'reported';
end;
$$;

-- ---------------------------------------------------------------------------
-- Usernames
-- ---------------------------------------------------------------------------

-- A short list, not a complete one; the Report button covers the rest. The two
-- halves exist because of real names (Dickson, Akshita, Fukuda, Siriporn) and
-- because musicians will want "sextet" and "bassist":
--
--   anywhere   words that don't turn up inside innocent ones
--   alone      words that do, refused only as a whole part of the name
create or replace function private.username_allowed(candidate text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  anywhere constant text[] := array[
    'fuck', 'bullshit', 'shithead', 'shitty', 'cunt', 'bitch', 'nigger', 'nigga', 'faggot', 'whore', 'slut',
    'rapist', 'pussy', 'penis', 'vagina', 'dildo', 'pornhub', 'hitler', 'asshole', 'arsehole',
    'dickhead', 'cocksuck', 'blowjob', 'jizz', 'tranny', 'retard', 'wanker', 'bastard'
  ];
  alone constant text[] := array[
    'fuk', 'shit', 'porn', 'ass', 'arse', 'cock', 'dick', 'cum', 'tits', 'anus', 'sex', 'rape', 'nazi', 'kike',
    'spic', 'chink', 'gook', 'coon', 'fag', 'dyke', 'twat', 'wank', 'kkk', 'paki'
  ];
  -- Names that would look like they speak for the app.
  reserved constant text[] := array[
    'admin', 'administrator', 'moderator', 'mod', 'overtone', 'overtone_app', 'official',
    'support', 'help', 'staff', 'team', 'system', 'security', 'root'
  ];
  -- 1 stands in for both i and l.
  spelled text;
  squashed text;
begin
  if replace(candidate, '_', '') = any (reserved) or candidate = any (reserved) then
    return false;
  end if;

  foreach spelled in array array[
    translate(candidate, '013457', 'oieast'),
    translate(candidate, '013457', 'oleast')
  ] loop
    squashed := replace(spelled, '_', '');
    if exists (
      select 1 from unnest(anywhere) w
      where strpos(squashed, w) > 0
        -- fuuuck, and words with a double letter stretched the same way. Compared
        -- with the word as it is spelled, or "shenanigans" would be refused.
        or strpos(regexp_replace(squashed, '(.)\1+', '\1', 'g'), w) > 0
        or strpos(regexp_replace(squashed, '(.)\1{2,}', '\1\1', 'g'), w) > 0
    ) then
      return false;
    end if;
    if squashed = any (alone)
      or string_to_array(spelled, '_') && alone then
      return false;
    end if;
  end loop;
  -- dick99: digits that aren't standing in for letters.
  return not (string_to_array(regexp_replace(candidate, '[0-9]', '', 'g'), '_') && alone);
end;
$$;

create or replace function public.username_available(candidate text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select
    candidate ~ '^[a-z0-9_]{3,20}$'
    and private.username_allowed(candidate)
    and not exists (
      select 1 from public.profiles where username = candidate
    );
$$;

comment on function public.username_available(text) is
  'True when `candidate` is well-formed, acceptable and unclaimed. Lowercase only.';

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

  if not private.username_allowed(normalised) then
    raise exception 'That username isn’t allowed. Pick another.' using errcode = '22023';
  end if;

  -- One claim per account: leaderboards and challenges identify people by it.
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

-- `create or replace` keeps the grants the two username functions already had.
revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.report_user(text, text) from public, anon, authenticated;
grant execute on function public.report_user(text, text) to authenticated;
