/** The social rules, against the real migrations. See `lib/testing/postgres.ts`. */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

import { asUser, createTestDatabase, createTestUser } from '../testing/postgres';

const ids: Record<string, string> = {
  alice: '11111111-1111-1111-1111-111111111111',
  bob: '22222222-2222-2222-2222-222222222222',
  carol: '33333333-3333-3333-3333-333333333333',
  dave: '44444444-4444-4444-4444-444444444444',
};
const NOBODY = '99999999-9999-9999-9999-999999999999';

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [name, id] of Object.entries(ids)) await addUser(name, id);
}, 60_000);

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.exec(`
    truncate public.friendships, public.friend_request_counts, public.blocks, public.challenges,
      public.challenge_results, public.challenge_invites, public.daily_results, public.reports
      cascade;
    update public.profiles set hide_from_leaderboards = false;
  `);
});

async function addUser(name: string | null, id: string) {
  await createTestUser(db, id);
  if (name) await db.query('update public.profiles set username = $2 where id = $1', [id, name]);
}

/** Runs SQL as a signed-in user, the way PostgREST would. */
async function as<T = Record<string, unknown>>(name: string, sql: string, params: unknown[] = []) {
  const { rows, affectedRows } = await asUser(db, { role: 'authenticated', id: ids[name] }, () =>
    db.query<T>(sql, params),
  );
  return { rows, affectedRows };
}

/** One function call's single value. */
async function call<T = string>(name: string, fn: string, ...params: unknown[]): Promise<T> {
  const holes = params.map((_, index) => `$${index + 1}`).join(', ');
  const { rows } = await as<{ value: T }>(name, `select public.${fn}(${holes}) as value`, params);
  return rows[0]!.value;
}

const friendsOf = async (name: string) =>
  (await as<{ username: string; status: string }>(name, 'select * from public.list_friends()'))
    .rows;

async function befriend(a: string, b: string) {
  expect(await call(a, 'send_friend_request', b)).toBe('sent');
  expect(await call<boolean>(b, 'respond_to_friend_request', a, true)).toBe(true);
}

const server = <T>(sql: string, params: unknown[] = []) =>
  asUser(db, { role: 'service_role' }, () => db.query<T>(sql, params)).then((r) => r.rows);

async function createChallenge(creator: string, opponent: string | null = null) {
  const [row] = await server<{ status: string; id: string }>(
    `select * from public.create_challenge($1, 'intervals', 2, $2)`,
    [ids[creator], opponent],
  );
  return row!;
}

async function record(challenge: string, player: string, score: number) {
  const [row] = await server<{ outcome: string }>(
    `select public.record_challenge_result($1, $2, $3, 0.9, 1200, '[{"chosen":["P5"],"responseMs":1200}]') as outcome`,
    [challenge, ids[player], score],
  );
  return row!.outcome;
}

/** A challenge its creator has already played. */
async function openChallenge(creator: string, score = 700, opponent: string | null = null) {
  const { id } = await createChallenge(creator, opponent);
  expect(await record(id, creator, score)).toBe('saved');
  return id;
}

const mine = async (name: string) =>
  (await as<Record<string, unknown>>(name, 'select * from public.my_challenges()')).rows;

const denied = { code: '42501' };

describe('direct writes', () => {
  it('to challenges and results are refused, creator_score included', async () => {
    const id = await openChallenge('alice', 500);
    await expect(
      as(
        'alice',
        `insert into public.challenges (creator_id, mode, level, seed, creator_score)
         values ($1, 'chords', 1, 'mine', 1000)`,
        [ids.alice],
      ),
    ).rejects.toMatchObject(denied);
    await expect(
      as('alice', 'update public.challenges set creator_score = 1000 where id = $1', [id]),
    ).rejects.toMatchObject(denied);
    await expect(
      as('alice', 'delete from public.challenges where id = $1', [id]),
    ).rejects.toMatchObject(denied);
    await expect(
      as(
        'bob',
        `insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
         values ($1, $2, 1000, 1, 1)`,
        [id, ids.bob],
      ),
    ).rejects.toMatchObject(denied);
  });

  it('to friendships are refused, so a requester can’t accept for the other person', async () => {
    await call('alice', 'send_friend_request', 'bob');
    await expect(
      as('alice', `update public.friendships set status = 'accepted'`),
    ).rejects.toMatchObject(denied);
    await expect(
      as(
        'alice',
        `insert into public.friendships (user_id, friend_id, status) values ($1, $2, 'accepted')`,
        [ids.alice, ids.carol],
      ),
    ).rejects.toMatchObject(denied);
    await expect(as('alice', 'delete from public.friendships')).rejects.toMatchObject(denied);
  });

  it('to a plan or username are refused, while settings and privacy still save', async () => {
    const id = ids.alice;
    await expect(
      as('alice', `update public.profiles set plan = 'pro' where id = $1`, [id]),
    ).rejects.toMatchObject(denied);
    await expect(
      as('alice', `update public.profiles set username = 'renamed' where id = $1`, [id]),
    ).rejects.toMatchObject(denied);
    const { affectedRows } = await as(
      'alice',
      `update public.profiles set settings = '{"theme":"dark"}', hide_from_leaderboards = true
       where id = $1`,
      [id],
    );
    expect(affectedRows).toBe(1);
    // And only on their own row.
    const other = await as(
      'alice',
      'update public.profiles set hide_from_leaderboards = true where id = $1',
      [ids.bob],
    );
    expect(other.affectedRows).toBe(0);
  });

  it('of oversized settings are refused', async () => {
    await expect(
      as(
        'alice',
        `update public.profiles set settings = jsonb_build_object('x', repeat('y', 20000)) where id = $1`,
        [ids.alice],
      ),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('and reads are refused on the tables only functions may touch', async () => {
    for (const table of [
      ...['blocks', 'friend_request_counts', 'challenge_invites', 'reports'],
      // These would show other people's user ids, and ignore blocks.
      ...['friendships', 'challenges', 'challenge_results'],
    ]) {
      await expect(as('alice', `select * from public.${table}`)).rejects.toMatchObject(denied);
      await expect(
        asUser(db, { role: 'anon' }, () => db.query(`select * from public.${table}`)),
      ).rejects.toMatchObject(denied);
    }
  });
});

describe('every function', () => {
  it('is closed to signed-out callers, except the ones a link or sign-up needs', async () => {
    const { rows } = await db.query<{ name: string }>(`
      select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
        and p.prokind = 'f'
        and not exists (
          select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e'
        )
        and p.proname not in ('no_plan', 'finish', 'is')
      order by 1`);
    expect(rows.map((row) => row.name)).toEqual([
      'challenge_by_id',
      'ensure_daily_challenge',
      'username_available',
    ]);
  });

  it('that writes a score is closed to signed-in users too', async () => {
    const id = await openChallenge('alice');
    await expect(
      as('bob', `select public.record_challenge_result($1, $2, 1000, 1, 1, '[]')`, [id, ids.bob]),
    ).rejects.toMatchObject(denied);
    await expect(
      as('bob', `select public.create_challenge($1, 'chords', 1, null)`, [ids.bob]),
    ).rejects.toMatchObject(denied);
  });

  it('needs a username', async () => {
    await addUser(null, NOBODY);
    for (const sql of [
      `select public.send_friend_request('bob')`,
      'select * from public.my_challenges()',
      `select * from public.leaderboard('today')`,
    ]) {
      await expect(
        asUser(db, { role: 'authenticated', id: NOBODY }, () => db.query(sql)),
      ).rejects.toMatchObject(denied);
    }
  });
});

describe('friends', () => {
  it('go from pending to accepted when the recipient says yes', async () => {
    expect(await call('alice', 'send_friend_request', ' BOB ')).toBe('sent');
    expect(await friendsOf('alice')).toEqual([{ username: 'bob', status: 'outgoing' }]);
    expect(await friendsOf('bob')).toEqual([{ username: 'alice', status: 'incoming' }]);
    expect(await call<boolean>('bob', 'respond_to_friend_request', 'alice', true)).toBe(true);
    expect(await friendsOf('alice')).toEqual([{ username: 'bob', status: 'friends' }]);
    expect(await friendsOf('bob')).toEqual([{ username: 'alice', status: 'friends' }]);
  });

  it('can’t be accepted by whoever sent the request', async () => {
    await call('alice', 'send_friend_request', 'bob');
    expect(await call<boolean>('alice', 'respond_to_friend_request', 'bob', true)).toBe(false);
    expect(await call('alice', 'send_friend_request', 'bob')).toBe('already-sent');
    expect(await friendsOf('alice')).toEqual([{ username: 'bob', status: 'outgoing' }]);
  });

  it('are made at once when both have asked', async () => {
    await call('alice', 'send_friend_request', 'bob');
    expect(await call('bob', 'send_friend_request', 'alice')).toBe('accepted');
    const { rows } = await db.query('select * from public.friendships');
    expect(rows).toHaveLength(1);
  });

  it('can be declined, taken back and removed', async () => {
    await call('alice', 'send_friend_request', 'bob');
    expect(await call<boolean>('bob', 'respond_to_friend_request', 'alice', false)).toBe(true);
    expect(await friendsOf('alice')).toEqual([]);

    await call('alice', 'send_friend_request', 'bob');
    expect(await call<boolean>('alice', 'remove_friend', 'bob')).toBe(true);
    expect(await friendsOf('bob')).toEqual([]);

    await befriend('alice', 'bob');
    expect(await call<boolean>('bob', 'remove_friend', 'alice')).toBe(true);
    expect(await friendsOf('alice')).toEqual([]);
  });

  it('says plainly when a name is wrong', async () => {
    expect(await call('alice', 'send_friend_request', 'nobody_here')).toBe('not-found');
    expect(await call('alice', 'send_friend_request', 'alice')).toBe('self');
  });

  it('stops at 20 requests a day, and cancelling one doesn’t give it back', async () => {
    for (let i = 0; i < 20; i += 1) {
      expect(await call('alice', 'send_friend_request', 'bob')).toBe('sent');
      await call('alice', 'remove_friend', 'bob');
    }
    expect(await call('alice', 'send_friend_request', 'bob')).toBe('limit');
    // Somebody else's allowance is their own.
    expect(await call('carol', 'send_friend_request', 'bob')).toBe('sent');
  });
});

describe('blocking', () => {
  it('ends the friendship and stops requests both ways', async () => {
    await befriend('alice', 'bob');
    await call('alice', 'block_user', 'bob');
    expect(await friendsOf('bob')).toEqual([]);
    expect(await friendsOf('alice')).toEqual([{ username: 'bob', status: 'blocked' }]);
    expect(await call('bob', 'send_friend_request', 'alice')).toBe('unavailable');
    expect(await call('alice', 'send_friend_request', 'bob')).toBe('unavailable');

    expect(await call<boolean>('bob', 'unblock_user', 'alice')).toBe(false);
    expect(await call<boolean>('alice', 'unblock_user', 'bob')).toBe(true);
    expect(await call('bob', 'send_friend_request', 'alice')).toBe('sent');
  });

  it('stops challenges both ways, including a link that was already out', async () => {
    await befriend('alice', 'bob');
    const id = await openChallenge('alice', 600, 'bob');
    expect(await mine('bob')).toHaveLength(1);

    await call('bob', 'block_user', 'alice');
    expect(await mine('bob')).toEqual([]);
    expect((await as('bob', 'select * from public.challenge_by_id($1)', [id])).rows).toEqual([]);
    expect(await record(id, 'bob', 900)).toBe('not-found');
    expect((await createChallenge('alice', 'bob')).status).toBe('unavailable');
    expect((await createChallenge('bob', 'alice')).status).toBe('unavailable');
  });
});

describe('challenges', () => {
  it('can’t be seen or played by anyone until the creator has played', async () => {
    const { id } = await createChallenge('alice');
    const seenBy = async (name: string) =>
      (await as('' + name, 'select * from public.challenge_by_id($1)', [id])).rows.length;
    expect(await seenBy('bob')).toBe(0);
    expect(await seenBy('alice')).toBe(1);
    expect(await record(id, 'bob', 900)).toBe('not-found');
    expect(await record(id, 'alice', 640)).toBe('saved');
    expect(await seenBy('bob')).toBe(1);
  });

  it('have a seed the server chose, which a signed-out visitor isn’t given', async () => {
    const id = await openChallenge('alice', 640);
    const { rows } = await asUser(db, { role: 'anon' }, () =>
      db.query<Record<string, unknown>>('select * from public.challenge_by_id($1)', [id]),
    );
    expect(rows[0]).toMatchObject({
      creator_username: 'alice',
      creator_score: 640,
      mode: 'intervals',
      level: 2,
      question_count: 10,
      seed: null,
      is_creator: false,
      played: false,
    });
    expect(JSON.stringify(rows[0])).not.toContain(ids.alice);

    const signedIn = await as<{ seed: string }>('bob', 'select * from public.challenge_by_id($1)', [
      id,
    ]);
    expect(signedIn.rows[0]?.seed).toMatch(/^challenge-[0-9a-f]{32}$/);
  });

  it('allow one attempt each, the creator included, and keep the first', async () => {
    const id = await openChallenge('alice', 640);
    expect(await record(id, 'alice', 1000)).toBe('duplicate');
    expect(await record(id, 'bob', 500)).toBe('saved');
    expect(await record(id, 'bob', 1000)).toBe('duplicate');
    // Under the function, the primary key says the same.
    await expect(
      server(
        `insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
         values ($1, $2, 1000, 1, 1)`,
        [id, ids.bob],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    const { rows } = await db.query<{ score: number }>(
      'select score from public.challenge_results where user_id = $1',
      [ids.bob],
    );
    expect(rows).toEqual([{ score: 500 }]);
    // Several people can play one link.
    expect(await record(id, 'carol', 800)).toBe('saved');
  });

  it('close after seven days, with an hour’s grace for an attempt under way', async () => {
    const id = await openChallenge('alice', 640);
    const { rows } = await db.query<{ days: number }>(
      `select extract(epoch from expires_at - now())::float / 86400 as days from public.challenges`,
    );
    expect(rows[0]?.days).toBeCloseTo(7, 2);

    const expire = (ago: string) =>
      db.query(`update public.challenges set expires_at = now() - $1::interval`, [ago]);
    await expire('30 minutes');
    const seen = await as<{ expired: boolean; seed: string | null }>(
      'bob',
      'select * from public.challenge_by_id($1)',
      [id],
    );
    expect(seen.rows[0]).toMatchObject({ expired: true });
    expect(seen.rows[0]?.seed).not.toBeNull();
    expect(await record(id, 'bob', 500)).toBe('saved');

    await expire('61 minutes');
    expect(await record(id, 'carol', 500)).toBe('expired');
    const later = await as<{ seed: string | null }>(
      'carol',
      'select * from public.challenge_by_id($1)',
      [id],
    );
    expect(later.rows[0]?.seed).toBeNull();
  });

  it('go to friends and past opponents only', async () => {
    expect((await createChallenge('alice', 'bob')).status).toBe('not-friends');
    expect((await createChallenge('alice', 'ghost')).status).toBe('not-found');
    const id = await openChallenge('alice');
    await record(id, 'bob', 500);
    // A rematch, from either side, with no friendship needed.
    expect((await createChallenge('bob', 'alice')).status).toBe('created');
    expect((await createChallenge('alice', 'bob')).status).toBe('created');
    // Two people who played the same link haven't played each other.
    await record(id, 'carol', 500);
    expect((await createChallenge('bob', 'carol')).status).toBe('not-friends');
  });

  it('can be sent on to a friend once played', async () => {
    await befriend('alice', 'bob');
    const { id } = await createChallenge('alice');
    expect(await call('alice', 'invite_to_challenge', id, 'bob')).toBe('not-found');
    await record(id, 'alice', 640);
    expect(await call('alice', 'invite_to_challenge', id, 'bob')).toBe('sent');
    expect(await call('alice', 'invite_to_challenge', id, 'carol')).toBe('not-friends');
    expect(await call('bob', 'invite_to_challenge', id, 'alice')).toBe('not-found');
    expect(await mine('bob')).toMatchObject([
      { id, state: 'your-turn', opponent_username: 'alice', opponent_score: 640, my_score: null },
    ]);
  });

  it('move from your turn to waiting to finished', async () => {
    const { id } = await createChallenge('alice');
    expect(await mine('alice')).toMatchObject([{ state: 'your-turn', is_creator: true }]);
    await record(id, 'alice', 640);
    expect(await mine('alice')).toMatchObject([{ state: 'waiting', my_score: 640, opponents: 0 }]);

    await as('bob', 'select public.open_challenge($1)', [id]);
    expect(await mine('bob')).toMatchObject([{ state: 'your-turn', is_creator: false }]);
    await record(id, 'bob', 700);
    expect(await mine('bob')).toMatchObject([
      { state: 'finished', my_score: 700, opponent_username: 'alice', opponent_score: 640 },
    ]);
    await record(id, 'carol', 100);
    expect(await mine('alice')).toMatchObject([
      { state: 'finished', opponent_username: 'carol', opponent_score: 100, opponents: 2 },
    ]);
  });

  it('that nobody can play any more leave the list, unless they were played', async () => {
    const id = await openChallenge('alice');
    await as('bob', 'select public.open_challenge($1)', [id]);
    await db.exec(`update public.challenges set expires_at = now() - interval '1 day'`);
    expect(await mine('bob')).toEqual([]);
    expect(await mine('alice')).toMatchObject([{ state: 'finished', opponents: 0 }]);
  });

  it('stop at 50 a day', async () => {
    await db.query(
      `insert into public.challenges (creator_id, mode, level, seed)
       select $1, 'chords', 1, 's' || n from generate_series(1, 50) n`,
      [ids.alice],
    );
    expect((await createChallenge('alice')).status).toBe('limit');
    expect((await createChallenge('bob')).status).toBe('created');
  });
});

describe('challenge scores', () => {
  const scores = async (name: string, id: string) =>
    (
      await as<Record<string, unknown>>(name, 'select * from public.challenge_scores($1)', [id])
    ).rows.map((row) => row.username);

  it('show each player themselves and the creator, and the creator everyone', async () => {
    const id = await openChallenge('alice');
    await record(id, 'bob', 500);
    await record(id, 'carol', 600);
    expect((await scores('bob', id)).sort()).toEqual(['alice', 'bob']);
    expect((await scores('alice', id)).sort()).toEqual(['alice', 'bob', 'carol']);
  });

  it('stay hidden from someone who hasn’t played', async () => {
    const id = await openChallenge('alice');
    expect(await scores('dave', id)).toEqual([]);
  });

  it('never include what anyone answered, or who they are', async () => {
    const id = await openChallenge('alice');
    await record(id, 'bob', 500);
    const { rows } = await as<Record<string, unknown>>(
      'alice',
      'select * from public.challenge_scores($1)',
      [id],
    );
    expect(Object.keys(rows[0]!).sort()).toEqual(
      ['accuracy', 'is_creator', 'is_me', 'median_ms', 'score', 'username'].sort(),
    );
    await expect(as('alice', 'select answers from public.challenge_results')).rejects.toMatchObject(
      denied,
    );
    await expect(as('alice', 'select * from public.challenge_results')).rejects.toMatchObject(
      denied,
    );
  });
});

describe('leaderboards', () => {
  /** Posts a daily score `daysAgo` UTC days back. */
  async function post(id: string, score: number, daysAgo = 0) {
    await db.query(
      `insert into public.daily_challenges (date, mode, level, seed)
       values ((now() at time zone 'utc')::date - $1::int, 'chords', 1, 'x') on conflict do nothing`,
      [daysAgo],
    );
    await db.query(
      `insert into public.daily_results (date, user_id, score, accuracy, median_ms)
       values ((now() at time zone 'utc')::date - $1::int, $2, $3, 1, 900)`,
      [daysAgo, id, score],
    );
  }
  type Row = { username: string; score: number; rank: number; is_me: boolean };
  const board = async (name: string, which: string, friends = false, page = 0) =>
    (
      await as<Row>(name, 'select * from public.leaderboard($1, $2, $3)', [which, friends, page])
    ).rows.map((row) => ({ ...row, score: Number(row.score), rank: Number(row.rank) }));
  const me = async (name: string, which: string, friends = false) => {
    const { rows } = await as<Record<string, unknown>>(
      name,
      'select * from public.leaderboard_me($1, $2)',
      [which, friends],
    );
    const { score, rank, players } = rows[0]!;
    const number = (value: unknown) => (value === null ? null : Number(value));
    return { score: number(score), rank: number(rank), players: number(players) };
  };

  it('give ties the same rank and skip the next', async () => {
    await post(ids.alice!, 900);
    await post(ids.bob!, 900);
    await post(ids.carol!, 800);
    expect(await board('carol', 'today')).toEqual([
      { username: 'alice', score: 900, rank: 1, is_me: false },
      { username: 'bob', score: 900, rank: 1, is_me: false },
      { username: 'carol', score: 800, rank: 3, is_me: true },
    ]);
    expect(await me('carol', 'today')).toEqual({ score: 800, rank: 3, players: 3 });
    expect(await me('dave', 'today')).toEqual({ score: null, rank: null, players: 3 });
  });

  it('add up daily scores over the week and over all time', async () => {
    const { rows } = await db.query<{ n: number }>(
      `select extract(isodow from now() at time zone 'utc')::int - 1 as n`,
    );
    const sinceMonday = rows[0]!.n;
    await post(ids.alice!, 500, 0);
    if (sinceMonday > 0) await post(ids.alice!, 300, sinceMonday);
    // The Sunday before.
    await post(ids.alice!, 700, sinceMonday + 1);
    expect((await board('alice', 'today'))[0]?.score).toBe(500);
    expect((await board('alice', 'week'))[0]?.score).toBe(sinceMonday > 0 ? 800 : 500);
    expect((await board('alice', 'all'))[0]?.score).toBe(sinceMonday > 0 ? 1500 : 1200);
  });

  it('leave hidden people off the Everyone board without a gap, but not off Friends', async () => {
    await befriend('alice', 'bob');
    await post(ids.alice!, 900);
    await post(ids.bob!, 800);
    await post(ids.carol!, 700);
    await as('alice', 'update public.profiles set hide_from_leaderboards = true where id = $1', [
      ids.alice,
    ]);
    expect((await board('carol', 'today')).map((r) => [r.username, r.rank])).toEqual([
      ['bob', 1],
      ['carol', 2],
    ]);
    // Their own rank is still theirs to see.
    expect((await board('alice', 'today')).map((r) => r.username)).toEqual(['bob', 'carol']);
    expect(await me('alice', 'today')).toEqual({ score: 900, rank: 1, players: 2 });
    expect((await board('bob', 'today', true)).map((r) => r.username)).toEqual(['alice', 'bob']);
    // The daily's own result screen agrees with the board.
    const { rows } = await as<{ rank: number; players: number }>(
      'carol',
      `select * from public.daily_standing((now() at time zone 'utc')::date)`,
    );
    expect(rows[0]).toMatchObject({ rank: 2, players: 2 });
  });

  it('limit Friends to accepted friends and me', async () => {
    await befriend('alice', 'bob');
    await call('alice', 'send_friend_request', 'carol');
    for (const name of ['alice', 'bob', 'carol', 'dave']) await post(ids[name]!, 500);
    expect((await board('alice', 'today', true)).map((r) => r.username)).toEqual(['alice', 'bob']);
  });

  it('return 50 a page and nothing that identifies anyone', async () => {
    for (let i = 0; i < 60; i += 1) {
      const id = `50000000-0000-0000-0000-0000000000${String(i).padStart(2, '0')}`;
      await addUser(`player_${String(i).padStart(2, '0')}`, id);
      await post(id, 1000 - i);
    }
    await post(ids.dave!, 5);
    const first = await board('dave', 'today');
    const second = await board('dave', 'today', false, 1);
    expect(first).toHaveLength(50);
    expect(second).toHaveLength(11);
    expect(second[0]).toMatchObject({ username: 'player_50', rank: 51 });
    expect(new Set([...first, ...second].map((r) => r.username)).size).toBe(61);
    expect(await board('dave', 'today', false, 2)).toEqual([]);
    // Off the first page, but still told where they are.
    expect(first.some((r) => r.is_me)).toBe(false);
    expect(await me('dave', 'today')).toEqual({ score: 5, rank: 61, players: 61 });
    expect(Object.keys(first[0]!).sort()).toEqual(['is_me', 'rank', 'score', 'username']);
  });

  it('refuse a board that doesn’t exist', async () => {
    await expect(board('alice', 'yesterday')).rejects.toMatchObject({ code: '22023' });
  });
});

describe('reports', () => {
  it('are kept where only the server can read them', async () => {
    expect(await call('alice', 'report_user', 'bob', 'username')).toBe('reported');
    expect(await call('alice', 'report_user', 'bob', 'username')).toBe('reported');
    expect(await call('alice', 'report_user', 'ghost', 'username')).toBe('not-found');
    await expect(call('alice', 'report_user', 'bob', 'because')).rejects.toMatchObject({
      code: '23514',
    });
    const rows = await server<{ username: string; reason: string }>(
      'select username, reason from public.reports',
    );
    expect(rows).toEqual([{ username: 'bob', reason: 'username' }]);
  });
});

describe('usernames', () => {
  const available = async (name: string) => {
    const { rows } = await db.query<{ ok: boolean }>('select public.username_available($1) as ok', [
      name,
    ]);
    return rows[0]!.ok;
  };

  it.each([
    'fuck_this',
    'fuuuck',
    'f_u_c_k',
    'sh1t',
    'b1tch',
    'n1gg3r',
    'big_dick',
    'admin',
    'over_tone',
    'support',
    'dick99',
    '4ss',
  ])('refuses %s', async (name) => {
    expect(await available(name)).toBe(false);
  });

  it.each([
    ...['dickson', 'cassidy', 'bassist', 'sextet', 'peacock', 'grapes', 'akshita', 'fukuda'],
    ...[
      'siriporn',
      'shenanigans',
      'ritardando',
      'cockatoo',
      'essex_jazz',
      'admiral',
      'helper_bee',
      'bach_1685',
    ],
  ])('allows %s', async (name) => {
    expect(await available(name)).toBe(true);
  });

  it('are checked when claimed, not only when typed', async () => {
    const id = '60000000-0000-0000-0000-000000000000';
    await addUser(null, id);
    const claim = (name: string) =>
      asUser(db, { role: 'authenticated', id }, () =>
        db.query('select public.claim_username($1)', [name]),
      );
    await expect(claim('Sh1t')).rejects.toMatchObject({ code: '22023' });
    await expect(claim('nice_name')).resolves.toBeTruthy();
  });
});

it('nobody can read anybody else’s practice answers', async () => {
  await befriend('alice', 'bob');
  const session = '70000000-0000-0000-0000-000000000000';
  await db.query(
    `insert into public.sessions (id, user_id, mode, level, kind, seed, question_count)
     values ($1, $2, 'chords', 1, 'practice', 's', 1)`,
    [session, ids.bob],
  );
  await db.query(
    `insert into public.answers (session_id, user_id, mode, level, item_key, chosen_id, correct_id,
       correct, response_ms, instrument, octave, key_id)
     values ($1, $2, 'chords', 1, 'chords:maj', 'maj', 'maj', true, 900, 'piano', 4, 'C-major')`,
    [session, ids.bob],
  );
  expect((await as('alice', 'select * from public.answers')).rows).toEqual([]);
  expect((await as('bob', 'select * from public.answers')).rows).toHaveLength(1);
});
