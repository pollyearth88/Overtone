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

describe('reminders', () => {
  const CAROL = '33333333-3333-3333-3333-333333333333';
  const DAVE = '44444444-4444-4444-4444-444444444444';
  const save = (id: string, endpoint: string, zone: string, hour: number) =>
    asUser(db, { role: 'authenticated', id }, () =>
      db.query('select public.save_push_subscription($1, $2, $3, $4, $5)', [
        endpoint,
        'key',
        'auth',
        zone,
        hour,
      ]),
    );
  const claim = async () => {
    const { rows } = await asUser(db, { role: 'service_role' }, () =>
      db.query<{ endpoint: string }>('select endpoint from public.claim_due_reminders()'),
    );
    return rows.map((row) => row.endpoint).sort();
  };
  /** A zone where it is now `hour`, so the test doesn't depend on when it runs. */
  const zoneWhere = (hour: number) => {
    const offset = ((hour - new Date().getUTCHours() + 36) % 24) - 12;
    // Etc/GMT names are backwards: GMT-3 is three hours ahead of UTC.
    return offset === 0 ? 'Etc/GMT' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
  };

  beforeAll(async () => {
    await createTestUser(db, CAROL);
    await createTestUser(db, DAVE);
  });

  it('go out once, at the local hour, to people who have not practised', async () => {
    await save(CAROL, 'https://push.test/due', zoneWhere(18), 18);
    await save(CAROL, 'https://push.test/later', zoneWhere(12), 18);
    await save(CAROL, 'https://push.test/missed', zoneWhere(22), 18);
    await save(DAVE, 'https://push.test/practised', zoneWhere(18), 18);
    await db.query(
      `insert into public.active_days (user_id, day) values ($1, (now() at time zone $2)::date)`,
      [DAVE, zoneWhere(18)],
    );

    expect(await claim()).toEqual(['https://push.test/due']);
    // The next run, or an overlapping one, finds nothing left.
    expect(await claim()).toEqual([]);
  });

  it('refuse a time zone that would break the run for everyone', async () => {
    await expect(save(CAROL, 'https://push.test/bad', 'Mars/Olympus', 9)).rejects.toMatchObject({
      code: '22023',
    });
  });

  it('follow the browser when someone else signs in on it', async () => {
    await save(CAROL, 'https://push.test/shared', 'UTC', 9);
    await save(DAVE, 'https://push.test/shared', 'UTC', 10);
    const { rows } = await db.query<{ user_id: string }>(
      `select user_id from public.push_subscriptions where endpoint = 'https://push.test/shared'`,
    );
    expect(rows).toEqual([{ user_id: DAVE }]);
  });

  it('keep at most ten browsers a person', async () => {
    for (let i = 0; i < 12; i += 1) await save(DAVE, `https://push.test/many-${i}`, 'UTC', 9);
    const { rows } = await db.query<{ n: number; newest: boolean }>(
      `select count(*)::int as n, bool_or(endpoint = 'https://push.test/many-11') as newest
       from public.push_subscriptions where user_id = $1`,
      [DAVE],
    );
    expect(rows[0]).toEqual({ n: 10, newest: true });
  });
});
