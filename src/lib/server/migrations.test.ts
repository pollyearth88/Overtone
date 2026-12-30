/** Upgrading the live database, rather than building one from nothing. */

import { expect, it } from 'vitest';

import { applyMigrations, asUser, createEmptyDatabase, createTestUser } from '../testing/postgres';

/** The last one the hosted project had before v1. */
const LIVE = '20261230210608_schedules.sql';
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';
const C = '33333333-3333-3333-3333-333333333333';

it('the v1 migrations apply on top of the live twelve, with data already there', async () => {
  const db = await createEmptyDatabase();
  try {
    expect(await applyMigrations(db, (file) => file <= LIVE)).toHaveLength(12);

    for (const id of [A, B, C]) await createTestUser(db, id);
    await db.query(`update public.profiles set username = 'alice' where id = $1`, [A]);
    // Everything the old rules let a client write, including both of the shapes
    // the new ones rule out.
    await db.exec(`
      insert into public.friendships (user_id, friend_id, status) values
        ('${A}', '${B}', 'pending'), ('${B}', '${A}', 'accepted'),
        ('${B}', '${C}', 'pending'), ('${C}', '${B}', 'pending');
      insert into public.challenges (creator_id, mode, level, seed, creator_score)
        values ('${A}', 'chords', 1, 'old', 900);
      insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
        select id, '${B}', 700, 0.7, 1500 from public.challenges;
      select public.ensure_daily_challenge();
      insert into public.daily_results (date, user_id, score, accuracy, median_ms)
        select date, '${A}', 800, 0.8, 1200 from public.daily_challenges;
    `);

    const added = await applyMigrations(db, (file) => file > LIVE);
    expect(added.length).toBeGreaterThan(0);

    // One row a pair is left, and an accepted one wins over a request.
    const friendships = await db.query<{ status: string }>(
      'select status::text from public.friendships order by 1',
    );
    expect(friendships.rows.map((row) => row.status)).toEqual(['accepted', 'pending']);
    // Nothing else went anywhere, and it reads through the new functions.
    const { rows } = await asUser(db, { role: 'authenticated', id: A }, () =>
      db.query('select username, score::int, rank::int from public.leaderboard($1)', ['all']),
    );
    expect(rows).toEqual([{ username: 'alice', score: 800, rank: 1 }]);
    const results = await db.query('select score from public.challenge_results');
    expect(results.rows).toEqual([{ score: 700 }]);
  } finally {
    await db.close();
  }
}, 60_000);
