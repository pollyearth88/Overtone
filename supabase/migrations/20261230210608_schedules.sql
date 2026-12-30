-- The two scheduled jobs.
--
--   overtone-daily-challenge   00:00 UTC    creates the day's row, in SQL
--   overtone-reminders         every hour   asks the app to send what is due
--
-- The first needs nothing set up. The second has to reach the app, because
-- signing a push message is not something Postgres can do, so it needs two Vault
-- secrets (supabase/README.md → "Scheduled jobs"). Until they exist it does
-- nothing.
--
-- Skipped where pg_cron isn't available, such as the in-process test database.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.request_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  cron_secret text;
begin
  select decrypted_secret into app_url
    from vault.decrypted_secrets where name = 'overtone_app_url';
  select decrypted_secret into cron_secret
    from vault.decrypted_secrets where name = 'overtone_cron_secret';

  if app_url is null or cron_secret is null then
    return;
  end if;

  perform net.http_post(
    url := rtrim(app_url, '/') || '/api/cron/reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || cron_secret
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;

revoke execute on function private.request_reminders() from public, anon, authenticated;

do $do$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron is not available, so nothing was scheduled';
    return;
  end if;

  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions;

  -- Scheduling under an existing name replaces that job.
  perform cron.schedule(
    'overtone-daily-challenge', '0 0 * * *',
    'select public.ensure_daily_challenge()'
  );
  perform cron.schedule(
    'overtone-reminders', '0 * * * *',
    'select private.request_reminders()'
  );
end;
$do$;
