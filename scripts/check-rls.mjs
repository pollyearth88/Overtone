#!/usr/bin/env node
/**
 * Proves one user cannot read another user's rows — through the real API, with
 * real JWTs, against whichever project .env.local points at.
 *
 *   pnpm rls:check
 *
 * This is the second of two proofs, and it is the one that tests what the app
 * actually does. supabase/tests/rls_isolation_test.sql checks the policies from
 * inside Postgres with `set role`; this one goes over HTTPS through PostgREST
 * with a signed-in user's access token, so it also covers the API layer: the
 * grants, the role claim in the JWT, and the policies as PostgREST applies
 * them. A mistake in any one of those three would let this fail while the SQL
 * test passed.
 *
 * It creates two throwaway users, has each write a session and an answer, then
 * tries every cross-user read and write it can think of, and deletes both users
 * at the end — including on failure.
 *
 * Needs the service-role key, because creating a pre-confirmed user is an admin
 * operation. That key is read from .env.supabase.local and never from
 * .env.local, so that the file the Next.js build loads cannot contain it, and
 * nothing under src/ can reach it even by accident.
 */

import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const PASS = '✓';
const FAIL = '✗';

/**
 * Minimal .env reader. Deliberately not `dotenv`: this script is the only
 * thing in the repo that reads a secret off disk, and a dependency-free parse
 * is easier to be sure about than a transitive one.
 */
function readEnvFile(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return {};
  }

  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const [, key, rawValue] = match;
    out[key] = rawValue.trim().replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const env = { ...readEnvFile('.env.local'), ...readEnvFile('.env.supabase.local'), ...process.env };

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.');
  console.error('Copy .env.example to .env.local and fill it in.');
  process.exit(1);
}

if (!serviceKey) {
  console.error('Missing SUPABASE_SERVICE_ROLE_KEY.');
  console.error('');
  console.error('This script needs it to create two throwaway users. Put it in');
  console.error('.env.supabase.local (gitignored), NOT in .env.local:');
  console.error('');
  console.error('  SUPABASE_SERVICE_ROLE_KEY=eyJ...');
  console.error('');
  console.error('Supabase dashboard → Project Settings → API keys → service_role.');
  console.error('It bypasses row-level security entirely, so it must never reach the browser.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let passed = 0;
let failed = 0;

function check(description, ok, detail) {
  if (ok) {
    passed += 1;
    console.log(`  ${PASS} ${description}`);
  } else {
    failed += 1;
    console.log(`  ${FAIL} ${description}`);
    if (detail !== undefined) console.log(`      got: ${JSON.stringify(detail)}`);
  }
}

function section(title) {
  console.log(`\n${title}`);
}

/** A unique-per-run suffix, so a crashed earlier run cannot collide. */
const run = Date.now().toString(36);

async function createUser(label) {
  const email = `rls-${label}-${run}@overtone.test`;
  const password = `pw-${crypto.randomUUID()}`;

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: `${label} (rls check)` },
  });
  if (error) throw new Error(`creating ${label}: ${error.message}`);

  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(`signing in ${label}: ${signIn.error.message}`);

  return { id: data.user.id, email, client };
}

/** Writes one session and one answer as the given user, via their own client. */
async function seed(user, { level, itemKey, instrument }) {
  const sessionId = crypto.randomUUID();
  const answerId = crypto.randomUUID();

  const session = await user.client.from('sessions').insert({
    id: sessionId,
    user_id: user.id,
    mode: 'scaleDegrees',
    level,
    kind: 'practice',
    seed: `seed-${run}`,
    question_count: 20,
  });
  if (session.error) throw new Error(`seeding session: ${session.error.message}`);

  const answer = await user.client.from('answers').insert({
    id: answerId,
    session_id: sessionId,
    user_id: user.id,
    mode: 'scaleDegrees',
    level,
    item_key: itemKey,
    chosen_id: '5',
    correct_id: '5',
    correct: true,
    response_ms: 1234,
    instrument,
    octave: 4,
    key_id: 'C-major',
  });
  if (answer.error) throw new Error(`seeding answer: ${answer.error.message}`);

  return { sessionId, answerId };
}

let alice;
let bob;

try {
  section('Creating two users');
  alice = await createUser('alice');
  bob = await createUser('bob');
  console.log(`  alice ${alice.id}`);
  console.log(`  bob   ${bob.id}`);

  section('The database created a profile for each (trigger)');
  for (const [label, user] of [
    ['alice', alice],
    ['bob', bob],
  ]) {
    const { data, error } = await user.client.from('profiles').select('id, username, plan');
    check(`${label} has exactly one profile row`, !error && data?.length === 1, error ?? data);
    check(`${label}'s username starts unset`, data?.[0]?.username === null, data?.[0]?.username);
    check(`${label}'s plan defaults to free`, data?.[0]?.plan === 'free', data?.[0]?.plan);
  }

  section('Each user writes their own session and answer');
  const aliceRows = await seed(alice, { level: 1, itemKey: 'degree:5', instrument: 'piano' });
  const bobRows = await seed(bob, { level: 4, itemKey: 'degree:b7', instrument: 'cello' });
  console.log(`  alice answer ${aliceRows.answerId}`);
  console.log(`  bob   answer ${bobRows.answerId}`);

  section('THE ASSERTION: alice reads answers while bob’s row is in the table');
  {
    const { data, error } = await alice.client.from('answers').select('id, user_id, item_key');
    check('the read succeeds', !error, error);
    check('alice sees exactly one answer', data?.length === 1, data);
    check('and it is her own', data?.[0]?.id === aliceRows.answerId, data?.[0]?.id);
    check(
      'none of the rows belong to bob',
      (data ?? []).every((row) => row.user_id === alice.id),
      data,
    );
  }

  section("Alice asks for bob's rows by id, explicitly");
  {
    const byId = await alice.client.from('answers').select('id').eq('id', bobRows.answerId);
    check("bob's answer is invisible even by exact id", byId.data?.length === 0, byId.data);

    const byUser = await alice.client.from('answers').select('id').eq('user_id', bob.id);
    check("filtering on bob's user_id returns nothing", byUser.data?.length === 0, byUser.data);

    const session = await alice.client.from('sessions').select('id').eq('id', bobRows.sessionId);
    check("bob's session is invisible", session.data?.length === 0, session.data);

    const profile = await alice.client.from('profiles').select('id').eq('id', bob.id);
    check("bob's profile is invisible", profile.data?.length === 0, profile.data);

    const progress = await alice.client.from('skill_progress').select('mode').eq('user_id', bob.id);
    check("bob's skill_progress is invisible", progress.data?.length === 0, progress.data);

    const stats = await alice.client.from('item_stats').select('item_key').eq('user_id', bob.id);
    check("bob's item_stats is invisible", stats.data?.length === 0, stats.data);
  }

  section('Alice tries to write as bob');
  {
    const asBob = await alice.client.from('answers').insert({
      id: crypto.randomUUID(),
      session_id: bobRows.sessionId,
      user_id: bob.id,
      mode: 'scaleDegrees',
      level: 4,
      item_key: 'degree:3',
      chosen_id: '3',
      correct_id: '3',
      correct: true,
      response_ms: 900,
      instrument: 'piano',
      octave: 4,
      key_id: 'C-major',
    });
    check('inserting an answer under bob’s user_id is refused', asBob.error !== null, asBob);

    // Honest user_id, someone else's session. Only the EXISTS in the insert
    // policy catches this one — the foreign key would accept it.
    const intoBobsSession = await alice.client.from('answers').insert({
      id: crypto.randomUUID(),
      session_id: bobRows.sessionId,
      user_id: alice.id,
      mode: 'scaleDegrees',
      level: 4,
      item_key: 'degree:3',
      chosen_id: '3',
      correct_id: '3',
      correct: true,
      response_ms: 900,
      instrument: 'piano',
      octave: 4,
      key_id: 'C-major',
    });
    check(
      'attaching her own answer to bob’s session is refused',
      intoBobsSession.error !== null,
      intoBobsSession,
    );

    const update = await alice.client
      .from('skill_progress')
      .update({ level: 1 })
      .eq('user_id', bob.id)
      .select();
    check("updating bob's progress changes nothing", update.data?.length === 0, update);

    const del = await alice.client.from('answers').delete().eq('user_id', bob.id).select();
    check("deleting bob's answers removes nothing", del.data?.length === 0, del);

    const forgeDaily = await alice.client.from('daily_challenges').insert({
      date: '2030-01-01',
      mode: 'chords',
      level: 1,
      seed: 'forged',
    });
    check('writing the shared daily challenge is refused', forgeDaily.error !== null, forgeDaily);
  }

  section('Alice tries to give herself what only the server can');
  {
    const plan = await alice.client.from('profiles').update({ plan: 'pro' }).eq('id', alice.id);
    check('changing her own plan is refused', plan.error !== null, plan);

    const challenge = await alice.client.from('challenges').insert({
      creator_id: alice.id,
      mode: 'chords',
      level: 1,
      seed: 'known',
      creator_score: 1000,
    });
    check('writing a challenge score is refused', challenge.error !== null, challenge);

    const friend = await alice.client
      .from('friendships')
      .insert({ user_id: alice.id, friend_id: bob.id, status: 'accepted' });
    check('making herself Bob’s friend is refused', friend.error !== null, friend);

    const reports = await alice.client.from('reports').select('id');
    check('reading reports is refused', reports.error !== null, reports);

    const board = await alice.client.rpc('leaderboard', { board: 'today' });
    check(
      'leaderboards wait for a username',
      board.error?.message === 'Choose a username first',
      board,
    );
  }

  section('Bob is still intact after all that');
  {
    const { data } = await bob.client.from('answers').select('id');
    check('bob still has his one answer', data?.length === 1, data);
    check('and it is the one he wrote', data?.[0]?.id === bobRows.answerId, data?.[0]?.id);
  }

  section('A signed-out visitor');
  {
    const anon = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Zero rows rather than an error: `anon` holds table-level SELECT via
    // Supabase's default privileges, and it is the absence of an anon policy
    // that empties the result.
    const answers = await anon.from('answers').select('id');
    check('sees no answers', (answers.data ?? []).length === 0, answers);

    const profiles = await anon.from('profiles').select('id');
    check('sees no profiles', (profiles.data ?? []).length === 0, profiles);

    const daily = await anon.from('daily_challenges').select('date');
    check('can read daily_challenges (public by design)', daily.error === null, daily.error);

    const claim = await anon.rpc('claim_username', { candidate: 'sneaky' });
    check('cannot call claim_username', claim.error !== null, claim);

    const nuke = await anon.rpc('delete_account');
    check('cannot call delete_account', nuke.error !== null, nuke);
  }

  section('Usernames');
  {
    const free = await alice.client.rpc('username_available', { candidate: `alice${run}` });
    check('an unclaimed name is available', free.data === true, free);

    const claim = await alice.client.rpc('claim_username', { candidate: `Alice${run}` });
    check('alice can claim it', claim.error === null, claim.error);
    check('it is stored lowercased', claim.data?.username === `alice${run}`, claim.data?.username);

    const taken = await bob.client.rpc('username_available', { candidate: `alice${run}` });
    check('bob now sees it as taken', taken.data === false, taken);

    const steal = await bob.client.rpc('claim_username', { candidate: `alice${run}` });
    check('bob cannot claim the same name', steal.error !== null, steal);

    const tooShort = await bob.client.rpc('claim_username', { candidate: 'ab' });
    check('a 2-character name is refused', tooShort.error !== null, tooShort);

    const tooLong = await bob.client.rpc('claim_username', { candidate: 'a'.repeat(21) });
    check('a 21-character name is refused', tooLong.error !== null, tooLong);

    const punctuation = await bob.client.rpc('claim_username', { candidate: 'bad name!' });
    check('punctuation and spaces are refused', punctuation.error !== null, punctuation);
  }

  section('Deleting an account takes its data with it');
  {
    const { error } = await alice.client.rpc('delete_account');
    check('delete_account succeeds', error === null, error);

    // Checked with the service-role key, which bypasses RLS — otherwise an
    // empty result would prove nothing, since RLS empties it anyway.
    const answers = await admin.from('answers').select('id').eq('user_id', alice.id);
    check('alice’s answers are gone', answers.data?.length === 0, answers.data);

    const sessions = await admin.from('sessions').select('id').eq('user_id', alice.id);
    check('alice’s sessions are gone', sessions.data?.length === 0, sessions.data);

    const profile = await admin.from('profiles').select('id').eq('id', alice.id);
    check('alice’s profile is gone', profile.data?.length === 0, profile.data);

    const { data: userList } = await admin.auth.admin.listUsers();
    check(
      'alice’s auth user is gone',
      !(userList?.users ?? []).some((u) => u.id === alice.id),
      alice.id,
    );

    const bobsAnswers = await admin.from('answers').select('id').eq('user_id', bob.id);
    check('bob’s answer survived', bobsAnswers.data?.length === 1, bobsAnswers.data);
  }

  alice = null; // already deleted via delete_account()
} catch (cause) {
  failed += 1;
  console.error(
    `\n${FAIL} the run itself failed: ${cause instanceof Error ? cause.message : cause}`,
  );
} finally {
  section('Cleaning up');
  for (const user of [alice, bob]) {
    if (!user) continue;
    const { error } = await admin.auth.admin.deleteUser(user.id);
    console.log(
      error
        ? `  ${FAIL} could not delete ${user.email}: ${error.message}`
        : `  removed ${user.email}`,
    );
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
