-- The days a user practised. Streaks are worked out from this.
--
-- Phase 4's `streaks` table stores the totals: current, best, freezes left.
-- Totals can't be combined. A phone that practised offline on Tuesday and a
-- laptop that practised on Wednesday would each save a different "current", and
-- whichever synced last would win, losing a day. A set of dates merges by
-- union, so the order things arrive in stops mattering.
--
-- The rules (freezes, weeks) live in src/lib/streaks/streak.ts. `streaks` is
-- left in place, empty and unused.

create table public.active_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The user's local calendar day, worked out by their device. Not UTC.
  day date not null check (day >= date '2026-01-01'),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

comment on table public.active_days is
  'One row per local calendar day with a finished practice session or daily challenge.';

alter table public.active_days enable row level security;

create policy "Active days are readable by their owner"
  on public.active_days for select
  to authenticated
  using (user_id = (select auth.uid()));

-- UTC+14 is the furthest ahead any local date can be, so nobody can bank days
-- in advance. Past days are allowed: an offline device may sync days later.
create policy "Active days are insertable by their owner"
  on public.active_days for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and day <= ((now() at time zone 'utc') + interval '14 hours')::date
  );

-- For "Reset my progress". No UPDATE: a day either happened or it didn't.
create policy "Active days are deletable by their owner"
  on public.active_days for delete
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.active_days from anon;
revoke update, truncate on public.active_days from authenticated;
