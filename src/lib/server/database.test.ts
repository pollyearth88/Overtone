/** The migrations, run for real. See `lib/testing/postgres.ts` for how. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

import { dailySpec, utcDate } from '../daily/challenge';
import { asUser, createTestDatabase, createTestUser, runPgTap } from '../testing/postgres';

const ALICE = '11111111-1111-1111-1111-111111111111';
const BOB = '22222222-2222-2222-2222-222222222222';

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

afterAll(async () => {
  await db.close();
});

it('passes the row-level security test file', async () => {
  expect(await runPgTap(db, 'rls_isolation_test.sql')).toBeGreaterThan(50);
  // It rolls back, so nothing leaks into the tests below.
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from auth.users');
  expect(rows[0]?.n).toBe(0);
});

describe('the daily challenge', () => {
  it('rotates exactly as the app does, for a whole year', async () => {
    const { rows } = await db.query<{ day: string; mode: string; level: number }>(`
      select d::date::text as day, s.mode::text, s.level
      from generate_series('2026-12-29'::date, '2027-12-31'::date, '1 day') d,
      lateral public.daily_challenge_spec(d::date) s
    `);
    expect(rows.length).toBeGreaterThan(365);
    for (const row of rows) {
      expect({ mode: row.mode, level: row.level }).toEqual(dailySpec(row.day));
    }
    expect(new Set(rows.map((row) => row.mode)).size).toBe(5);
    expect(rows.some((row) => row.mode === 'chord-flashcards')).toBe(false);
  });

  it('is created by the first request of the day, and only once', async () => {
    const seeds = [];
    for (const role of ['anon', 'anon', 'authenticated'] as const) {
      const { rows } = await asUser(db, { role, id: role === 'anon' ? undefined : ALICE }, () =>
        db.query<{ seed: string; date: Date }>('select * from public.ensure_daily_challenge()'),
      );
      seeds.push(rows[0]?.seed);
    }
    expect(new Set(seeds).size).toBe(1);

    const { rows } = await db.query<{ day: string; seed: string; question_count: number }>(
      'select date::text as day, seed, question_count from public.daily_challenges',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.day).toBe(utcDate(new Date()));
    expect(rows[0]?.question_count).toBe(10);
    // Date plus something nobody could have worked out beforehand.
    expect(rows[0]?.seed).toMatch(/^daily-\d{4}-\d{2}-\d{2}-[0-9a-f]{16}$/);
  });

  it('refuses a second attempt, even from the server', async () => {
    await createTestUser(db, ALICE);
    await createTestUser(db, BOB);
    const insert = (user: string, score: number) =>
      asUser(db, { role: 'service_role' }, () =>
        db.query(
          `insert into public.daily_results (date, user_id, score, accuracy, median_ms)
           values ($1, $2, $3, 1, 900)`,
          [utcDate(new Date()), user, score],
        ),
      );
    await insert(ALICE, 700);
    await expect(insert(ALICE, 1000)).rejects.toMatchObject({ code: '23505' });
    await expect(insert(BOB, 1001)).rejects.toMatchObject({ code: '23514' });
    await insert(BOB, 700);

    // A tie shares first place.
    for (const id of [ALICE, BOB]) {
      const { rows } = await asUser(db, { role: 'authenticated', id }, () =>
        db.query<{ rank: number; players: number }>('select * from public.daily_standing($1)', [
          utcDate(new Date()),
        ]),
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ rank: 1, players: 2 });
    }
  });
});
