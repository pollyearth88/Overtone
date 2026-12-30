/**
 * Creating and scoring a challenge, all the way into the real migrations. Only
 * the HTTP layer and the signed-in user are stood in for.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';

import { isModeId } from '../modes/types';
import { fixedQuestions, type FixedSet } from '../ranked/fixedSet';
import type { AttemptAnswer } from '../ranked/score';
import { minimumResponseMs } from '../ranked/timing';
import { asUser, createTestDatabase, createTestUser } from '../testing/postgres';
import { createChallenge, submitChallenge, type CreateDeps, type SubmitDeps } from './challenges';

const ALICE = '11111111-1111-1111-1111-111111111111';
const BOB = '22222222-2222-2222-2222-222222222222';
const CAROL = '33333333-3333-3333-3333-333333333333';

let db: PGlite;

beforeAll(async () => {
  db = await createTestDatabase();
  for (const [name, id] of [
    ['alice', ALICE],
    ['bob', BOB],
    ['carol', CAROL],
  ] as const) {
    await createTestUser(db, id);
    await db.query('update public.profiles set username = $2 where id = $1', [id, name]);
  }
}, 60_000);

afterAll(async () => {
  await db.close();
});

const server = async <T>(sql: string, params: unknown[]) =>
  (await asUser(db, { role: 'service_role' }, () => db.query<T>(sql, params))).rows;

async function setOf(id: string): Promise<FixedSet | null> {
  const [row] = await server<{ mode: string; level: number; seed: string; question_count: number }>(
    'select mode, level, seed, question_count from public.challenges where id = $1',
    [id],
  );
  return row && isModeId(row.mode)
    ? { mode: row.mode, level: row.level, seed: row.seed, questionCount: row.question_count }
    : null;
}

const creating = (user: string | null): CreateDeps => ({
  userId: async () => user,
  create: async ({ creator, mode, level, opponent }) =>
    (
      await server<{ status: string; id: string | null }>(
        'select * from public.create_challenge($1, $2, $3, $4)',
        [creator, mode, level, opponent],
      )
    )[0]!,
});

const submitting = (user: string | null): SubmitDeps => ({
  userId: async () => user,
  challenge: setOf,
  record: async (r) =>
    (
      await server<{ outcome: string }>(
        'select public.record_challenge_result($1, $2, $3, $4, $5, $6) as outcome',
        [r.challengeId, r.player, r.score, r.accuracy, r.medianMs, JSON.stringify(r.answers)],
      )
    )[0]!.outcome,
});

async function create(user: string, mode = 'intervals', level = 2): Promise<string> {
  const made = await createChallenge({ mode, level }, creating(user));
  if (made.status !== 201) throw new Error(JSON.stringify(made));
  return made.body.id;
}

/** Answers with the first `right` correct, half a second after each becomes answerable. */
async function answers(id: string, right = 10): Promise<AttemptAnswer[]> {
  return fixedQuestions((await setOf(id))!, 'challenge').map((question, index) => ({
    chosen: [
      index < right
        ? question.correctChoiceId
        : question.choices.find((choice) => choice.id !== question.correctChoiceId)!.id,
    ],
    responseMs: minimumResponseMs(question) + 500,
  }));
}

const submit = async (user: string | null, id: string, body: unknown) =>
  submitChallenge(id, body, submitting(user));

const stored = (id: string, user: string) =>
  server<{ score: number; accuracy: string }>(
    'select score, accuracy from public.challenge_results where challenge_id = $1 and user_id = $2',
    [id, user],
  );

describe('creating', () => {
  it('gives each challenge its own seed', async () => {
    const seeds = await Promise.all([create(ALICE), create(ALICE)]).then((ids) =>
      Promise.all(ids.map(setOf)),
    );
    expect(seeds[0]?.seed).not.toBe(seeds[1]?.seed);
    expect(seeds[0]?.questionCount).toBe(10);
  });

  it.each([
    ['a seed of the client’s own', { mode: 'chords', level: 1, seed: 'known' }],
    ['a score', { mode: 'chords', level: 1, creator_score: 1000 }],
    ['a creator', { mode: 'chords', level: 1, creator: BOB }],
    ['a self-graded mode', { mode: 'chord-flashcards', level: 1 }],
    ['a level past the end of the ladder', { mode: 'chords', level: 99 }],
    ['level zero', { mode: 'chords', level: 0 }],
    ['half a level', { mode: 'chords', level: 1.5 }],
    ['nothing', null],
  ])('refuses %s', async (_, body) => {
    expect((await createChallenge(body, creating(ALICE))).status).toBe(400);
  });

  it('needs an account', async () => {
    const result = await createChallenge({ mode: 'chords', level: 1 }, creating(null));
    expect(result.status).toBe(401);
  });

  it('won’t send one to a stranger', async () => {
    const body = { mode: 'chords', level: 1, opponent: 'carol' };
    expect(await createChallenge(body, creating(ALICE))).toEqual({
      status: 403,
      body: { code: 'not-friends' },
    });
  });
});

describe('scoring', () => {
  it('grades both players from their answers', async () => {
    const id = await create(ALICE);
    expect(await submit(ALICE, id, { answers: await answers(id, 6) })).toMatchObject({
      status: 200,
      body: { score: 600, accuracy: 0.6 },
    });
    expect(await submit(BOB, id, { answers: await answers(id, 9) })).toMatchObject({
      status: 200,
      body: { score: 900, accuracy: 0.9 },
    });
    expect((await stored(id, BOB))[0]).toMatchObject({ score: 900 });
    const [row] = await server<{ creator_score: number }>(
      'select creator_score from public.challenges where id = $1',
      [id],
    );
    expect(row?.creator_score).toBe(600);
  });

  it('refuses a tampered submission and leaves the attempt unused', async () => {
    const id = await create(ALICE);
    const honest = await answers(id, 2);
    const tampered: unknown[] = [
      { answers: honest, score: 1000 },
      { answers: honest, userId: BOB },
      { answers: honest.map((answer) => ({ ...answer, correct: true })) },
      { answers: honest.map((answer) => ({ ...answer, responseMs: 1 })) },
      { answers: honest.map((answer) => ({ ...answer, chosen: ['anything'] })) },
      { answers: honest.slice(1) },
      { answers: [...honest, honest[0]] },
      { answers: 'all of them' },
      null,
    ];
    for (const body of tampered) expect((await submit(ALICE, id, body)).status).toBe(400);
    expect(await stored(id, ALICE)).toEqual([]);
    expect((await submit(ALICE, id, { answers: honest })).status).toBe(200);
  });

  it('refuses a second attempt, even two at once', async () => {
    const id = await create(ALICE);
    await submit(ALICE, id, { answers: await answers(id, 5) });
    expect((await submit(ALICE, id, { answers: await answers(id, 10) })).status).toBe(409);
    const [low, high] = [await answers(id, 1), await answers(id, 10)];
    const both = await Promise.all([
      submit(BOB, id, { answers: low }),
      submit(BOB, id, { answers: high }),
    ]);
    expect(both.map((result) => result.status).sort()).toEqual([200, 409]);
    expect(await stored(id, BOB)).toHaveLength(1);
  });

  it('refuses an expired one, a missing one, and someone signed out', async () => {
    const id = await create(ALICE);
    await submit(ALICE, id, { answers: await answers(id) });
    const body = { answers: await answers(id) };
    expect((await submit(null, id, body)).status).toBe(401);
    expect((await submit(BOB, 'not-an-id', body)).status).toBe(404);
    expect((await submit(BOB, CAROL, body)).status).toBe(404);
    await db.query(
      `update public.challenges set expires_at = now() - interval '2 hours' where id = $1`,
      [id],
    );
    expect(await submit(BOB, id, body)).toEqual({ status: 410, body: { code: 'expired' } });
  });

  it('refuses a player before the creator has set a score', async () => {
    const id = await create(ALICE);
    expect((await submit(BOB, id, { answers: await answers(id) })).status).toBe(404);
  });
});
