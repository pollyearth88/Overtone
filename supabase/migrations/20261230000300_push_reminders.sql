-- Opt-in daily reminders over web push.
--
-- One row per browser that turned reminders on. The endpoint and keys are what
-- the browser hands out for this purpose; whoever holds them can send that
-- browser a notification, so they are readable only by their owner and the
-- server.

create table public.push_subscriptions (
  endpoint text primary key
    check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),

  time_zone text not null check (char_length(time_zone) between 1 and 64),
  -- The user's local hour, 0-23.
  remind_hour smallint not null check (remind_hour between 0 and 23),
  -- The user's local date, so "once a day" means their day.
  last_sent_on date,

  created_at timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "Push subscriptions are readable by their owner"
  on public.push_subscriptions for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "Push subscriptions are deletable by their owner"
  on public.push_subscriptions for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- No INSERT or UPDATE policy: writes go through save_push_subscription().
revoke all on public.push_subscriptions from anon;
revoke insert, update, truncate on public.push_subscriptions from authenticated;

-- Definer because a browser keeps the same endpoint when a different person
-- signs in on it. The row has to move to them, or the first person's reminders
-- keep arriving on a device they no longer use. RLS alone can't express that:
-- the new user can't see the old row.
create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_time_zone text,
  p_remind_hour int
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  -- A zone Postgres doesn't know would make claim_due_reminders() fail for
  -- everybody, not only for this row.
  if not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone) then
    raise exception 'Unknown time zone' using errcode = '22023';
  end if;

  insert into public.push_subscriptions as s
    (endpoint, user_id, p256dh, auth, time_zone, remind_hour)
  values
    (p_endpoint, auth.uid(), p_p256dh, p_auth, p_time_zone, p_remind_hour)
  on conflict (endpoint) do update set
    user_id = excluded.user_id,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    time_zone = excluded.time_zone,
    remind_hour = excluded.remind_hour,
    last_sent_on = case when s.user_id = excluded.user_id then s.last_sent_on end;

  -- Nobody has more than ten browsers. Keeps one account from filling the table.
  delete from public.push_subscriptions d
  where d.user_id = auth.uid()
    and d.endpoint not in (
      select k.endpoint from public.push_subscriptions k
      where k.user_id = auth.uid()
      order by (k.endpoint = p_endpoint) desc, k.created_at desc
      limit 10
    );
end;
$$;

-- Marks and returns in one statement, so two overlapping runs can't both send.
-- The two-hour window lets a late or skipped run catch up without a reminder
-- turning up at midnight.
create or replace function public.claim_due_reminders()
returns table (endpoint text, p256dh text, auth text)
language sql
security definer
set search_path = ''
as $$
  with due as (
    select s.endpoint, (now() at time zone s.time_zone)::date as today
    from public.push_subscriptions s
    where extract(hour from now() at time zone s.time_zone)
            between s.remind_hour and s.remind_hour + 2
      and s.last_sent_on is distinct from (now() at time zone s.time_zone)::date
      -- Someone who has already practised today doesn't need telling.
      and not exists (
        select 1 from public.active_days a
        where a.user_id = s.user_id
          and a.day = (now() at time zone s.time_zone)::date
      )
    for update of s skip locked
  )
  update public.push_subscriptions s
  set last_sent_on = due.today
  from due
  where s.endpoint = due.endpoint
  returning s.endpoint, s.p256dh, s.auth;
$$;

revoke execute on function
  public.save_push_subscription(text, text, text, text, int) from public, anon, authenticated;
revoke execute on function public.claim_due_reminders() from public, anon, authenticated;

grant execute on function
  public.save_push_subscription(text, text, text, text, int) to authenticated;
-- Everyone's push keys: the server only.
grant execute on function public.claim_due_reminders() to service_role;
