-- Overtone — initial schema.
--
-- Every table in docs/SPEC.md → "Database tables". Column names are snake_case
-- here and camelCase in TypeScript; src/lib/data/SupabaseStore.ts is the only
-- place that conversion lives.
--
-- Three conventions worth knowing before reading further:
--
--  1. `sessions.id` and `answers.id` are supplied by the client, not defaulted
--     by the database. That is what makes the offline queue safe: replaying a
--     queued insert hits a primary-key conflict instead of creating a duplicate
--     row. The DEFAULTs below are a fallback for hand-written SQL only.
--  2. Everything is keyed by `user_id` referencing `auth.users` with
--     ON DELETE CASCADE, so "delete account" is one DELETE on auth.users.
--  3. Row-level security is enabled in a separate migration
--     (…_rls_policies.sql) so the policies can be read as one piece.

-- gen_random_uuid() lives in pgcrypto, which Supabase pre-installs into the
-- `extensions` schema. Named here so a from-scratch local stack also has it.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

-- The five modes from the spec's level-ladder table. An enum rather than free
-- text because a typo'd mode would silently split a user's progress in two.
create type public.mode_id as enum (
  'scaleDegrees',
  'intervals',
  'chords',
  'progressions',
  'dictation'
);

-- Mirrors SessionKind in src/lib/modes/types.ts.
create type public.session_kind as enum (
  'practice',
  'test',
  'daily',
  'challenge',
  'placement',
  'listen'
);

-- "Free now; likely freemium later" — the column exists so can() has something
-- to read, and v1 never writes anything but 'free'.
create type public.user_plan as enum ('free', 'pro');

create type public.friendship_status as enum ('pending', 'accepted');

-- ---------------------------------------------------------------------------
-- Shared trigger: keep updated_at honest
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
-- Empty search_path and fully-qualified names: a SECURITY DEFINER or trigger
-- function that resolves names through a caller-controlled search_path is the
-- classic Postgres privilege-escalation hole, and Supabase's linter flags it.
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles — one row per user, created by a trigger on auth.users
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,

  -- Nullable on purpose. The trigger cannot know what name the user wants, and
  -- deriving one from their email address would publish the email's local part
  -- as a public username. The app routes to /auth/username until this is set;
  -- claim_username() is the only thing that writes it.
  username text unique
    check (username ~ '^[a-z0-9_]{3,20}$'),

  display_name text check (char_length(display_name) <= 40),
  plan public.user_plan not null default 'free',

  -- Drill preferences: allowed instruments, auto-advance, timings. Shape lives
  -- in src/lib/settings/types.ts; the database only guarantees it is an object.
  settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(settings) = 'object'),

  -- Phase 7 reads this for the global leaderboards.
  hide_from_leaderboards boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is
  'One row per auth user. Created by handle_new_user(); username is claimed separately.';

-- Usernames are stored already-lowercased (the CHECK enforces it), so the
-- plain UNIQUE above is already case-insensitive. This index is what makes the
-- Phase 7 "add a friend by username" lookup cheap.
create index profiles_username_idx on public.profiles (username) where username is not null;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- skill_progress — level and mastery per user per mode
-- ---------------------------------------------------------------------------

create table public.skill_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  mode public.mode_id not null,

  level int not null default 1 check (level >= 1),

  -- jsonb, as the spec specifies, holding a bare number today. TODO.md wants
  -- this to become per-level ({"6": 3}) rather than per-mode; keeping the
  -- spec's json type means that change needs no migration.
  unlocked_choices jsonb not null default '2'::jsonb,

  highest_unlocked_level int not null default 1 check (highest_unlocked_level >= 1),
  mastered_levels int[] not null default '{}',

  -- The adaptive window only counts answers after this, so unlocking a choice
  -- cannot immediately unlock the next one off the back of the same 20 answers.
  choices_unlocked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, mode),
  constraint skill_progress_level_within_unlocked
    check (level <= highest_unlocked_level)
);

create trigger skill_progress_set_updated_at
  before update on public.skill_progress
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- sessions — one practice run, test or game
-- ---------------------------------------------------------------------------

create table public.sessions (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,

  mode public.mode_id not null,
  level int not null check (level >= 1),
  kind public.session_kind not null,

  -- Stored so the exact question set can be regenerated: the daily challenge
  -- and async head-to-head both depend on it.
  seed text not null check (char_length(seed) between 1 and 64),
  question_count int not null check (question_count > 0),

  -- All null while the session is open.
  correct_count int check (correct_count >= 0),
  accuracy numeric(5, 4) check (accuracy between 0 and 1),
  median_ms int check (median_ms >= 0),
  best_combo int check (best_combo >= 0),

  -- Level tests only: whether it cleared the 90% pass mark.
  passed boolean,

  -- The spec's `score` column. Null until Phase 6, which computes it on the
  -- server from the stored answers — a client-sent score is never trusted.
  score int,

  started_at timestamptz not null default now(),
  ended_at timestamptz,

  constraint sessions_ended_after_started
    check (ended_at is null or ended_at >= started_at)
);

-- "My recent sessions", and the same filtered to one mode.
create index sessions_user_started_idx
  on public.sessions (user_id, started_at desc);
create index sessions_user_mode_started_idx
  on public.sessions (user_id, mode, started_at desc);

-- ---------------------------------------------------------------------------
-- answers — every question answered
-- ---------------------------------------------------------------------------

create table public.answers (
  id uuid primary key default extensions.gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,

  -- Denormalised from the session so the adaptive window is a single-table
  -- index scan. It is the hottest read in the app: every answer triggers it.
  mode public.mode_id not null,
  level int not null check (level >= 1),

  -- What was tested, stable across key, octave and instrument.
  item_key text not null check (char_length(item_key) between 1 and 64),

  -- Which choice they made, and which was right. `chosen_id` is what powers
  -- the weakest-items analysis ("b7 heard as 6"), so it is worth its width.
  chosen_id text not null check (char_length(chosen_id) between 1 and 64),
  correct_id text not null check (char_length(correct_id) between 1 and 64),
  correct boolean not null,

  response_ms int not null check (response_ms >= 0),

  -- Text, not an enum: the spec plans more instruments in v2 and an enum would
  -- need a migration for each.
  instrument text not null check (char_length(instrument) between 1 and 32),
  octave int not null check (octave between 0 and 9),
  key_id text not null check (char_length(key_id) between 1 and 32),

  answered_at timestamptz not null default now()
);

-- getRecentAnswers(): the adaptive rule's input, newest-first per mode. The
-- level-filtered variant gets its own index because the drill asks for it on
-- every single answer.
create index answers_user_mode_answered_idx
  on public.answers (user_id, mode, answered_at desc);
create index answers_user_mode_level_answered_idx
  on public.answers (user_id, mode, level, answered_at desc);

-- getSessionAnswers(), and Phase 6's server-side scoring.
create index answers_session_idx on public.answers (session_id);

-- Weakest-items analysis groups by item across a mode.
create index answers_user_mode_item_idx
  on public.answers (user_id, mode, item_key);

-- ---------------------------------------------------------------------------
-- item_stats — Leitner spaced-review state per item
-- ---------------------------------------------------------------------------

create table public.item_stats (
  user_id uuid not null references auth.users (id) on delete cascade,
  mode public.mode_id not null,
  item_key text not null check (char_length(item_key) between 1 and 64),

  box smallint not null default 1 check (box between 1 and 5),
  due_at timestamptz not null default now(),
  seen int not null default 0 check (seen >= 0),
  correct int not null default 0 check (correct >= 0),
  last_seen_at timestamptz not null default now(),

  primary key (user_id, mode, item_key),
  constraint item_stats_correct_within_seen check (correct <= seen)
);

-- getDueItemKeys(): "what is due in this mode, right now".
create index item_stats_user_mode_due_idx
  on public.item_stats (user_id, mode, due_at);

-- ---------------------------------------------------------------------------
-- streaks — daily streak (Phase 6 drives it; the table exists now)
-- ---------------------------------------------------------------------------

create table public.streaks (
  user_id uuid primary key references auth.users (id) on delete cascade,

  current int not null default 0 check (current >= 0),
  best int not null default 0 check (best >= 0),

  -- A date, not a timestamp: "did you practise today" is a question about the
  -- user's local calendar day, and the client resolves which day that is.
  last_active_date date,

  freezes_left int not null default 1 check (freezes_left >= 0),
  -- Monday of the week the allowance was last reset. One freeze per week.
  freezes_reset_week date,

  updated_at timestamptz not null default now(),

  constraint streaks_best_at_least_current check (best >= current)
);

create trigger streaks_set_updated_at
  before update on public.streaks
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- daily_challenges — today's shared set. The one table everybody can read.
-- ---------------------------------------------------------------------------

create table public.daily_challenges (
  date date primary key,
  mode public.mode_id not null,
  level int not null check (level >= 1),
  seed text not null check (char_length(seed) between 1 and 64),
  question_count int not null default 10 check (question_count > 0),
  created_at timestamptz not null default now()
);

comment on table public.daily_challenges is
  'Public read. Everyone gets the same questions from the same seed; a row is '
  'written by the Phase 6 scheduled Edge Function, never by a client.';

-- ---------------------------------------------------------------------------
-- daily_results — one attempt per user per day
-- ---------------------------------------------------------------------------

create table public.daily_results (
  date date not null references public.daily_challenges (date) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,

  score int not null check (score >= 0),
  accuracy numeric(5, 4) not null check (accuracy between 0 and 1),
  median_ms int not null check (median_ms >= 0),

  -- The session the score was computed from, so a disputed score is auditable.
  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now(),

  -- "One attempt per user per day" is this primary key, not a client check.
  primary key (date, user_id)
);

-- Today's leaderboard, and the weekly sum per user.
create index daily_results_date_score_idx
  on public.daily_results (date, score desc);
create index daily_results_user_date_idx
  on public.daily_results (user_id, date desc);

-- ---------------------------------------------------------------------------
-- challenges — async head-to-head
-- ---------------------------------------------------------------------------

create table public.challenges (
  -- The id is the capability: anyone holding it may read the challenge, which
  -- is why it must stay a random uuid and not a short code.
  id uuid primary key default extensions.gen_random_uuid(),
  creator_id uuid not null references auth.users (id) on delete cascade,

  mode public.mode_id not null,
  level int not null check (level >= 1),
  seed text not null check (char_length(seed) between 1 and 64),
  question_count int not null default 20 check (question_count > 0),

  creator_score int check (creator_score >= 0),

  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

create index challenges_creator_idx
  on public.challenges (creator_id, created_at desc);
-- Phase 7's expiry sweep.
create index challenges_expires_idx on public.challenges (expires_at);

-- ---------------------------------------------------------------------------
-- challenge_results — the opponent's attempt
-- ---------------------------------------------------------------------------

create table public.challenge_results (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,

  score int not null check (score >= 0),
  accuracy numeric(5, 4) not null check (accuracy between 0 and 1),
  median_ms int not null check (median_ms >= 0),

  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now(),

  -- "One attempt per challenge" is this primary key.
  primary key (challenge_id, user_id)
);

create index challenge_results_user_idx
  on public.challenge_results (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- friendships — one row per direction, so each side owns its own row
-- ---------------------------------------------------------------------------

create table public.friendships (
  user_id uuid not null references auth.users (id) on delete cascade,
  friend_id uuid not null references auth.users (id) on delete cascade,
  status public.friendship_status not null default 'pending',

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (user_id, friend_id),
  constraint friendships_not_self check (user_id <> friend_id)
);

-- "Who has requested me?" — the inbox side of the relationship.
create index friendships_friend_status_idx
  on public.friendships (friend_id, status);

create trigger friendships_set_updated_at
  before update on public.friendships
  for each row execute function public.set_updated_at();
