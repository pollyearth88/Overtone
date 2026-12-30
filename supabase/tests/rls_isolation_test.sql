-- Does row-level security actually hold? Run with `pnpm db:test`
-- (`supabase test db`), which needs the local stack up.
--
-- The headline assertion is the one the spec asks for: Alice issues
-- `select * from answers` with Bob's rows sitting in the table, and gets back
-- only her own. Everything else here exists because that one assertion can
-- pass for the wrong reason — a missing GRANT, an empty table, a typo in the
-- fixture — so the file also proves Bob's rows are really there, that RLS is
-- enabled on all eleven tables, and that the write side is closed too.
--
-- Two things this file had to be corrected on, both worth knowing:
--
--  1. A read or an UPDATE with no applicable policy does NOT raise. RLS
--     filters the rows away, so the statement succeeds and touches nothing.
--     Only INSERT (and UPDATE's WITH CHECK) raise 42501. So "cannot read" is
--     asserted as a row count of zero, and only the insert probes assert an
--     SQLSTATE.
--  2. `anon` holds table-level SELECT on everything in `public`, because
--     Supabase's default privileges grant it. What stops a signed-out visitor
--     reading `answers` is therefore the absence of an anon policy, not the
--     absence of a grant — which is exactly the same protection, but it shows
--     up as 0 rows rather than permission denied.
--
-- Why the `_probe` table instead of calling ok() while impersonating:
-- pgTAP keeps its plan and results in temp tables owned by whoever called
-- plan(). Asserting from inside `set role authenticated` would mean the
-- `authenticated` role writing to postgres-owned temp tables, which is denied
-- for reasons that have nothing to do with what is being tested. So each
-- impersonated statement records its outcome in a plainly-granted table, and
-- every assertion runs back as postgres.
--
-- The whole file is one transaction and ends in ROLLBACK, so it leaves no
-- users, no rows and no schema behind. Verified: after a run, auth.users is
-- back to zero.

begin;

create extension if not exists pgtap with schema extensions;

select no_plan();

-- ---------------------------------------------------------------------------
-- Fixture: two users, each with a full set of rows
-- ---------------------------------------------------------------------------

\set alice '11111111-1111-1111-1111-111111111111'
\set bob   '22222222-2222-2222-2222-222222222222'
\set alice_session 'aaaaaaaa-0000-0000-0000-000000000001'
\set bob_session   'bbbbbbbb-0000-0000-0000-000000000001'
\set alice_answer  'aaaaaaaa-0000-0000-0000-000000000002'
\set bob_answer    'bbbbbbbb-0000-0000-0000-000000000002'
\set bob_challenge 'bbbbbbbb-0000-0000-0000-000000000003'

-- Inserting into auth.users is what the Auth service does on sign-up, and it
-- is what fires handle_new_user(). `instance_id` and `aud` are the values
-- GoTrue itself writes.
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, raw_user_meta_data
) values
  (:'alice', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'alice@overtone.test', 'x', now(), now(), now(),
   '{"full_name":"Alice Example"}'::jsonb),
  (:'bob', '00000000-0000-0000-0000-000000000000', 'authenticated',
   'authenticated', 'bob@overtone.test', 'x', now(), now(), now(),
   '{}'::jsonb);

insert into public.sessions (id, user_id, mode, level, kind, seed, question_count)
values
  (:'alice_session', :'alice', 'scaleDegrees', 1, 'practice', 'seed-alice', 20),
  (:'bob_session', :'bob', 'scaleDegrees', 4, 'practice', 'seed-bob', 20);

insert into public.answers (
  id, session_id, user_id, mode, level, item_key,
  chosen_id, correct_id, correct, response_ms, instrument, octave, key_id
) values
  (:'alice_answer', :'alice_session', :'alice', 'scaleDegrees', 1, 'degree:5',
   '5', '5', true, 1200, 'piano', 4, 'C-major'),
  (:'bob_answer', :'bob_session', :'bob', 'scaleDegrees', 4, 'degree:b7',
   '6', 'b7', false, 2400, 'cello', 3, 'Eb-major');

insert into public.skill_progress (user_id, mode, level, unlocked_choices, highest_unlocked_level)
values
  (:'alice', 'scaleDegrees', 1, '2'::jsonb, 1),
  (:'bob', 'scaleDegrees', 4, '7'::jsonb, 4);

insert into public.item_stats (user_id, mode, item_key, box, seen, correct)
values
  (:'alice', 'scaleDegrees', 'degree:5', 3, 10, 9),
  (:'bob', 'scaleDegrees', 'degree:b7', 1, 4, 1);

insert into public.streaks (user_id, current, best, last_active_date)
values
  (:'alice', 3, 7, (now() at time zone 'utc')::date),
  (:'bob', 11, 11, (now() at time zone 'utc')::date);

insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, time_zone, remind_hour)
values
  ('https://push.test/alice', :'alice', 'k', 'a', 'UTC', 9),
  ('https://push.test/bob', :'bob', 'k', 'a', 'UTC', 9);

insert into public.active_days (user_id, day)
values
  (:'alice', (now() at time zone 'utc')::date),
  (:'bob', (now() at time zone 'utc')::date - 1);

insert into public.daily_challenges (date, mode, level, seed)
values ((now() at time zone 'utc')::date, 'scaleDegrees', 3, 'daily-seed');

insert into public.daily_results (date, user_id, score, accuracy, median_ms)
values
  ((now() at time zone 'utc')::date, :'alice', 820, 0.9000, 1500),
  ((now() at time zone 'utc')::date, :'bob', 910, 1.0000, 1100);

-- Bob challenged Alice and she has played it. That pairing is what exercises
-- the two policies that used to recurse into each other: Alice must be able to
-- see a challenge she did not create, and Bob must be able to see her score.
insert into public.challenges (id, creator_id, mode, level, seed, creator_score)
values (:'bob_challenge', :'bob', 'scaleDegrees', 4, 'challenge-seed', 880);

insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
values (:'bob_challenge', :'alice', 790, 0.8500, 1700);

insert into public.friendships (user_id, friend_id, status)
values (:'bob', :'alice', 'pending');

-- Bob needs a username for challenge_by_id()'s join to return a row.
update public.profiles set username = 'bob' where id = :'bob';

-- Somewhere for impersonated statements to record what happened. Granted
-- explicitly because a table created in `public` by a migration is not
-- writable by `authenticated` without one.
create table _probe (
  label text primary key,
  n bigint,
  err text
);
grant select, insert on _probe to authenticated, anon;

-- ---------------------------------------------------------------------------
-- The schema is actually locked down
-- ---------------------------------------------------------------------------

select is(
  (
    select count(*)::int
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relname in (
        'profiles', 'skill_progress', 'sessions', 'answers', 'item_stats',
        'streaks', 'daily_challenges', 'daily_results', 'challenges',
        'challenge_results', 'friendships', 'active_days',
        'push_subscriptions'
      )
      and c.relrowsecurity
  ),
  13,
  'row-level security is enabled on every table'
);

select is(
  (select count(*)::int from public.profiles),
  2,
  'the trigger created a profile for each new auth user'
);

select is(
  (select display_name from public.profiles where id = :'alice'),
  'Alice Example',
  'the trigger carries display_name over from the provider metadata'
);

select is(
  (select username from public.profiles where id = :'alice'),
  null,
  'the trigger leaves username unset — it is not derived from the email'
);

-- The fixture really does contain two users' worth of data, so the isolation
-- assertions below cannot pass by virtue of an empty table.
select is((select count(*)::int from public.answers), 2,
  'both answers exist when read as postgres');

-- ---------------------------------------------------------------------------
-- Alice's reads
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

insert into _probe (label, n) values
  ('answers_total',       (select count(*) from public.answers)),
  ('answers_of_bob',      (select count(*) from public.answers where user_id = '22222222-2222-2222-2222-222222222222')),
  ('own_answers',         (select count(*) from public.answers where user_id = '11111111-1111-1111-1111-111111111111')),
  ('sessions_of_bob',     (select count(*) from public.sessions where user_id = '22222222-2222-2222-2222-222222222222')),
  ('profiles_of_bob',     (select count(*) from public.profiles where id = '22222222-2222-2222-2222-222222222222')),
  ('progress_of_bob',     (select count(*) from public.skill_progress where user_id = '22222222-2222-2222-2222-222222222222')),
  ('item_stats_of_bob',   (select count(*) from public.item_stats where user_id = '22222222-2222-2222-2222-222222222222')),
  ('streaks_of_bob',      (select count(*) from public.streaks where user_id = '22222222-2222-2222-2222-222222222222')),
  ('push_visible',        (select count(*) from public.push_subscriptions)),
  ('active_days_visible', (select count(*) from public.active_days)),
  ('active_days_of_bob',  (select count(*) from public.active_days where user_id = '22222222-2222-2222-2222-222222222222')),
  ('daily_res_of_bob',    (select count(*) from public.daily_results where user_id = '22222222-2222-2222-2222-222222222222')),
  ('own_profile',         (select count(*) from public.profiles)),
  ('daily_challenges',    (select count(*) from public.daily_challenges)),
  ('challenge_by_id',     (select count(*) from public.challenge_by_id('bbbbbbbb-0000-0000-0000-000000000003')));

-- Until v1 these could be read directly, rows and user ids together. Now only the
-- functions read them, which is checked further down once Alice has a username.
do $$
declare
  target text;
begin
  foreach target in array array['friendships', 'challenges', 'challenge_results'] loop
    begin
      execute format('select 1 from public.%I limit 1', target);
      insert into _probe (label, err) values ('read_' || target, 'ALLOWED');
    exception when others then
      insert into _probe (label, err) values ('read_' || target, sqlstate);
    end;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Alice's writes
-- ---------------------------------------------------------------------------

-- INSERT is the command that raises when a policy refuses, so these four
-- record the SQLSTATE — or 'ALLOWED' if the statement went through, which
-- would be the bug.
do $$
begin
  insert into public.answers (
    session_id, user_id, mode, level, item_key,
    chosen_id, correct_id, correct, response_ms, instrument, octave, key_id
  ) values (
    'bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222',
    'scaleDegrees', 4, 'degree:3', '3', '3', true, 900, 'piano', 4, 'C-major'
  );
  insert into _probe (label, err) values ('write_answer_as_bob', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('write_answer_as_bob', sqlstate);
end $$;

-- The subtle one: the user_id is honestly Alice's, but the session belongs to
-- Bob. Only the EXISTS in the insert policy catches this; the foreign key
-- would happily accept it, because FK checks run with RLS bypassed.
do $$
begin
  insert into public.answers (
    session_id, user_id, mode, level, item_key,
    chosen_id, correct_id, correct, response_ms, instrument, octave, key_id
  ) values (
    'bbbbbbbb-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
    'scaleDegrees', 4, 'degree:3', '3', '3', true, 900, 'piano', 4, 'C-major'
  );
  insert into _probe (label, err) values ('own_answer_into_bobs_session', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('own_answer_into_bobs_session', sqlstate);
end $$;

do $$
begin
  insert into public.daily_challenges (date, mode, level, seed)
  values ((now() at time zone 'utc')::date + 1, 'chords', 1, 'forged');
  insert into _probe (label, err) values ('write_daily_challenge', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('write_daily_challenge', sqlstate);
end $$;

do $$
begin
  insert into public.friendships (user_id, friend_id, status)
  values ('22222222-2222-2222-2222-222222222222',
          '11111111-1111-1111-1111-111111111111', 'accepted');
  insert into _probe (label, err) values ('forge_friendship_as_bob', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('forge_friendship_as_bob', sqlstate);
end $$;

do $$
begin
  insert into public.daily_results (date, user_id, score, accuracy, median_ms)
  values ((now() at time zone 'utc')::date, '22222222-2222-2222-2222-222222222222', 9999, 1.0, 1);
  insert into _probe (label, err) values ('forge_daily_result_as_bob', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('forge_daily_result_as_bob', sqlstate);
end $$;

-- UPDATE and DELETE against rows a policy hides do not raise — they match
-- nothing — so these assert a row count. A data-modifying statement cannot sit
-- in a subquery, hence the CTEs.
do $$
begin
  insert into public.daily_challenges (date, mode, level, seed)
  values ((now() at time zone 'utc')::date, 'chords', 1, 'forged')
  on conflict (date) do update set seed = 'forged';
  insert into _probe (label, err) values ('overwrite_daily_challenge', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('overwrite_daily_challenge', sqlstate);
end $$;

-- Her own id, today's date, a perfect score. Phase 4 allowed this insert;
-- since Phase 6 only the server can write a daily result.
do $$
begin
  insert into public.daily_results (date, user_id, score, accuracy, median_ms)
  values ((now() at time zone 'utc')::date, '11111111-1111-1111-1111-111111111111', 1000, 1.0, 500);
  insert into _probe (label, err) values ('post_own_daily_score', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('post_own_daily_score', sqlstate);
end $$;

do $$
begin
  update public.daily_results set score = 1000
  where user_id = '11111111-1111-1111-1111-111111111111';
  insert into _probe (label, err) values ('raise_own_daily_score', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('raise_own_daily_score', sqlstate);
end $$;

do $$
begin
  delete from public.daily_results
  where user_id = '11111111-1111-1111-1111-111111111111';
  insert into _probe (label, err) values ('delete_own_daily_result', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('delete_own_daily_result', sqlstate);
end $$;

do $$
begin
  update public.sessions set score = 1000
  where user_id = '11111111-1111-1111-1111-111111111111';
  insert into _probe (label, err) values ('set_own_session_score', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('set_own_session_score', sqlstate);
end $$;

-- Finishing a session normally must still work under the restrictive policy.
with touched as (
  update public.sessions set accuracy = 0.9, ended_at = now()
  where user_id = '11111111-1111-1111-1111-111111111111'
  returning 1
)
insert into _probe (label, n) select 'finish_own_session', count(*) from touched;

do $$
begin
  insert into public.active_days (user_id, day)
  values ('22222222-2222-2222-2222-222222222222', (now() at time zone 'utc')::date);
  insert into _probe (label, err) values ('active_day_as_bob', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('active_day_as_bob', sqlstate);
end $$;

do $$
begin
  insert into public.active_days (user_id, day)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date + 3);
  insert into _probe (label, err) values ('active_day_in_advance', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('active_day_in_advance', sqlstate);
end $$;

do $$
begin
  insert into public.active_days (user_id, day)
  values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date - 2);
  insert into _probe (label, err) values ('active_day_own', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('active_day_own', sqlstate);
end $$;

with removed as (
  delete from public.active_days
  where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
insert into _probe (label, n) select 'delete_bobs_active_days', count(*) from removed;

do $$
begin
  insert into public.push_subscriptions
    (endpoint, user_id, p256dh, auth, time_zone, remind_hour)
  values ('https://push.test/x', '11111111-1111-1111-1111-111111111111', 'k', 'a', 'UTC', 9);
  insert into _probe (label, err) values ('push_direct_insert', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('push_direct_insert', sqlstate);
end $$;

do $$
begin
  perform public.claim_due_reminders();
  insert into _probe (label, err) values ('push_claim', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('push_claim', sqlstate);
end $$;

with removed as (
  delete from public.push_subscriptions where endpoint = 'https://push.test/bob' returning 1
)
insert into _probe (label, n) select 'push_delete_bobs', count(*) from removed;

-- Alice scored 820 to Bob's 910, so she is second of two, and learns nothing else.
insert into _probe (label, n)
  select 'standing_rank', rank from public.daily_standing((now() at time zone 'utc')::date)
  union all
  select 'standing_players', players from public.daily_standing((now() at time zone 'utc')::date)
  union all
  select 'standing_rows', count(*) from public.daily_standing((now() at time zone 'utc')::date);

with touched as (
  update public.answers set correct = true
  where id = 'aaaaaaaa-0000-0000-0000-000000000002'
  returning 1
)
insert into _probe (label, n) select 'update_own_answer_rows', count(*) from touched;

with touched as (
  update public.skill_progress set level = 1
  where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
insert into _probe (label, n) select 'update_bobs_progress', count(*) from touched;

with removed as (
  delete from public.answers
  where user_id = '22222222-2222-2222-2222-222222222222'
  returning 1
)
insert into _probe (label, n) select 'delete_bobs_answers', count(*) from removed;

-- ---------------------------------------------------------------------------
-- Usernames
-- ---------------------------------------------------------------------------

insert into _probe (label, n) values
  ('available_free',   (select public.username_available('alice')::int)),
  ('available_taken',  (select public.username_available('bob')::int)),
  ('available_short',  (select public.username_available('al')::int)),
  ('available_shouty', (select public.username_available('Alice')::int));

do $$
begin
  perform public.claim_username('Alice');  -- normalised to 'alice'
  insert into _probe (label, err) values ('claim_ok', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('claim_ok', sqlstate);
end $$;

do $$
begin
  perform public.claim_username('alice2');
  insert into _probe (label, err) values ('claim_twice', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('claim_twice', sqlstate);
end $$;

insert into _probe (label, err) values
  ('username_stored',
   (select username from public.profiles where id = '11111111-1111-1111-1111-111111111111'));

-- Bob sent Alice a friend request and she has played his challenge. She sees both.
insert into _probe (label, n) values
  ('friendships_visible', (select count(*) from public.list_friends() where username = 'bob' and status = 'incoming')),
  ('played_challenge',    (select count(*) from public.my_challenges() where opponent_username = 'bob')),
  ('own_challenge_result',(select count(*) from public.challenge_scores('bbbbbbbb-0000-0000-0000-000000000003') where is_me));

-- ---------------------------------------------------------------------------
-- A signed-out visitor
-- ---------------------------------------------------------------------------

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

insert into _probe (label, n) values
  ('anon_daily_challenges',  (select count(*) from public.daily_challenges)),
  ('anon_challenge_by_id',   (select count(*) from public.challenge_by_id('bbbbbbbb-0000-0000-0000-000000000003'))),
  -- Zero rows, not permission denied — see note 2 in the header.
  ('anon_answers_visible',   (select count(*) from public.answers)),
  ('anon_profiles_visible',  (select count(*) from public.profiles));

do $$
begin
  perform 1 from public.challenges;
  insert into _probe (label, err) values ('anon_challenges_visible', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('anon_challenges_visible', sqlstate);
end $$;

-- These two, by contrast, really are denied: the harden_function_grants
-- migration revoked EXECUTE from anon.
do $$
begin
  perform public.claim_username('sneaky');
  insert into _probe (label, err) values ('anon_claim_username', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('anon_claim_username', sqlstate);
end $$;

-- Signed-out visitors can start the day's challenge, which returns the row that
-- already exists rather than making another. They have no standing to read.
insert into _probe (label, err)
  select 'anon_ensure_daily', seed from public.ensure_daily_challenge();

do $$
begin
  perform public.daily_standing((now() at time zone 'utc')::date);
  insert into _probe (label, err) values ('anon_daily_standing', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('anon_daily_standing', sqlstate);
end $$;

do $$
begin
  perform public.delete_account();
  insert into _probe (label, err) values ('anon_delete_account', 'ALLOWED');
exception when others then
  insert into _probe (label, err) values ('anon_delete_account', sqlstate);
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- Assertions
-- ---------------------------------------------------------------------------

create function _n(_label text) returns bigint language sql stable as
  $$ select n from _probe where label = _label $$;
create function _e(_label text) returns text language sql stable as
  $$ select err from _probe where label = _label $$;

-- The assertion the spec asks for, stated twice: by total and by target.
select is(_n('answers_total'), 1::bigint,
  'Alice reading the answers table sees one row, not two');
select is(_n('answers_of_bob'), 0::bigint,
  'Alice cannot read any of Bob''s answers');
select is(_n('own_answers'), 1::bigint,
  'Alice can still read her own answer — the policy is not simply denying everything');

select is(_n('sessions_of_bob'), 0::bigint, 'Alice cannot read Bob''s sessions');
select is(_n('profiles_of_bob'), 0::bigint, 'Alice cannot read Bob''s profile');
select is(_n('progress_of_bob'), 0::bigint, 'Alice cannot read Bob''s skill progress');
select is(_n('item_stats_of_bob'), 0::bigint, 'Alice cannot read Bob''s review state');
select is(_n('streaks_of_bob'), 0::bigint, 'Alice cannot read Bob''s streak');
select is(_n('daily_res_of_bob'), 0::bigint, 'Alice cannot read Bob''s daily result');
select is(_n('push_visible'), 1::bigint, 'Alice sees only her own push subscription');
select is(_e('push_direct_insert'), '42501',
  'push subscriptions are written only through save_push_subscription');
select is(_e('push_claim'), '42501', 'a user cannot collect everyone''s push keys');
select is(_n('push_delete_bobs'), 0::bigint, 'Alice cannot turn off Bob''s reminders');
select is(_n('active_days_visible'), 1::bigint, 'Alice sees only her own active day');
select is(_n('active_days_of_bob'), 0::bigint, 'Alice cannot read Bob''s active days');
select is(_e('active_day_as_bob'), '42501', 'Alice cannot add a day to Bob''s streak');
select is(_e('active_day_in_advance'), '42501', 'Alice cannot bank days in advance');
select is(_e('active_day_own'), 'ALLOWED', 'Alice can sync a day from earlier this week');
select is(_n('delete_bobs_active_days'), 0::bigint, 'Alice cannot delete Bob''s active days');
select is(_n('own_profile'), 1::bigint, 'Alice sees exactly one profile: her own');

select is(_n('daily_challenges'), 1::bigint,
  'daily_challenges is readable by a signed-in user');
select is(_n('friendships_visible'), 1::bigint,
  'Alice sees the friend request Bob sent her, from the recipient side');
select is(_n('challenge_by_id'), 1::bigint,
  'challenge_by_id() returns Bob''s challenge to anyone holding the id');
select is(_n('played_challenge'), 1::bigint,
  'Alice can read the challenge she played, though she did not create it');
select is(_n('own_challenge_result'), 1::bigint,
  'Alice can read her own challenge result');

select is(_e('read_friendships'), '42501', 'friendships can only be read through list_friends');
select is(_e('read_challenges'), '42501', 'challenges can only be read through functions');
select is(_e('read_challenge_results'), '42501', 'results can only be read through functions');

select is(_e('write_answer_as_bob'), '42501',
  'Alice cannot write an answer under Bob''s user id');
select is(_e('own_answer_into_bobs_session'), '42501',
  'Alice cannot attach her own answer to Bob''s session');
select is(_e('write_daily_challenge'), '42501',
  'a client cannot write the daily challenge everyone else will play');
select is(_e('forge_friendship_as_bob'), '42501',
  'Alice cannot accept a friendship on Bob''s behalf by inserting his row');
select is(_e('forge_daily_result_as_bob'), '42501',
  'Alice cannot post a daily score under Bob''s user id');

select is(_e('overwrite_daily_challenge'), '42501',
  'a client cannot replace today''s challenge');
select is(_e('post_own_daily_score'), '42501',
  'Alice cannot post her own daily score directly: only the server can');
select is(_e('raise_own_daily_score'), '42501',
  'Alice cannot change a posted score');
select is(_e('delete_own_daily_result'), '42501',
  'Alice cannot delete her result to play again');
select is(_e('set_own_session_score'), '42501',
  'Alice cannot give a session a score');
select is(_n('finish_own_session'), 1::bigint,
  'Alice can still finish her own session');
select is(_n('standing_rank'), 2::bigint, 'daily_standing ranks Alice second');
select is(_n('standing_players'), 2::bigint, 'daily_standing counts both players');
select is(_n('standing_rows'), 1::bigint, 'daily_standing returns only the caller''s row');
select is(_e('anon_ensure_daily'), 'daily-seed',
  'ensure_daily_challenge returns the existing row, to signed-out visitors too');
select is(_e('anon_daily_standing'), '42501',
  'daily_standing is not executable without a session');

select is(_n('update_own_answer_rows'), 0::bigint,
  'answers are append-only: an UPDATE matches nothing, even for their owner');
select is(_n('update_bobs_progress'), 0::bigint,
  'an UPDATE aimed at Bob''s progress touches nothing');
select is(_n('delete_bobs_answers'), 0::bigint,
  'a DELETE aimed at Bob''s answers removes nothing');

select is(_n('anon_daily_challenges'), 1::bigint,
  'a signed-out visitor can read the daily challenge');
select is(_n('anon_challenge_by_id'), 1::bigint,
  'a signed-out visitor can open a challenge link');
select is(_n('anon_answers_visible'), 0::bigint,
  'a signed-out visitor sees no answers at all');
select is(_n('anon_profiles_visible'), 0::bigint,
  'a signed-out visitor sees no profiles at all');
select is(_e('anon_challenges_visible'), '42501',
  'a signed-out visitor cannot enumerate the challenges table');
select is(_e('anon_claim_username'), '42501',
  'claim_username is not executable without a session');
select is(_e('anon_delete_account'), '42501',
  'delete_account is not executable without a session');

select is(_n('available_free'), 1::bigint, 'username_available: an unclaimed name is free');
select is(_n('available_taken'), 0::bigint, 'username_available: a claimed name is not');
select is(_n('available_short'), 0::bigint, 'username_available: two characters is too short');
select is(_n('available_shouty'), 0::bigint,
  'username_available: uppercase is rejected, since stored names are lowercase');

select is(_e('claim_ok'), 'ALLOWED', 'claim_username succeeds for a free name');
select is(_e('username_stored'), 'alice', 'claim_username lowercases what it stores');
select is(_e('claim_twice'), '22023',
  'claim_username refuses to rename an account that already has a username');

-- ---------------------------------------------------------------------------
-- Deleting the account takes the data with it
-- ---------------------------------------------------------------------------

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);
select public.delete_account();
reset role;

select is((select count(*)::int from auth.users where id = :'alice'), 0,
  'delete_account() removes the auth user');
select is((select count(*)::int from public.profiles where id = :'alice'), 0,
  'and the profile cascades');
select is((select count(*)::int from public.answers where user_id = :'alice'), 0,
  'and the answers cascade');
select is((select count(*)::int from public.sessions where user_id = :'alice'), 0,
  'and the sessions cascade');
select is((select count(*)::int from public.item_stats where user_id = :'alice'), 0,
  'and the review state cascades');
select is((select count(*)::int from public.push_subscriptions where user_id = :'alice'), 0,
  'and the push subscriptions cascade');
select is((select count(*)::int from public.active_days where user_id = :'alice'), 0,
  'and the active days cascade');
select is((select count(*)::int from public.daily_results where user_id = :'alice'), 0,
  'and the daily results cascade');
select is((select count(*)::int from public.challenge_results where user_id = :'alice'), 0,
  'and the challenge results cascade');
select is((select count(*)::int from public.friendships where friend_id = :'alice'), 0,
  'and friendships pointing at the deleted user cascade too');

select is((select count(*)::int from public.answers where user_id = :'bob'), 1,
  'Bob is untouched by Alice deleting her account');

select * from finish();

rollback;
