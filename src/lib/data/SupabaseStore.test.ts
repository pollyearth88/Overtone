import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';

import type { Database } from '../supabase/database.types';
import type { SupabaseBrowserClient } from '../supabase/client';
import { SupabaseStore, SupabaseStoreError } from './SupabaseStore';

/** The real client library over a network that behaves as told. */
function storeOver(fetch: typeof globalThis.fetch): SupabaseStore {
  const client = createClient<Database>('http://db.test', 'key', {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return new SupabaseStore({ client: client as unknown as SupabaseBrowserClient, userId: 'me' });
}

const write = (store: SupabaseStore) => store.recordActiveDay('2026-12-30');

describe('telling a dead network from a refusal', () => {
  it('a request that never arrives is a TypeError, so SyncedStore queues it', async () => {
    const store = storeOver(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(write(store)).rejects.toBeInstanceOf(TypeError);
  });

  it('so is a gateway’s error page', async () => {
    const store = storeOver(async () => new Response('<h1>Bad gateway</h1>', { status: 502 }));
    await expect(write(store)).rejects.toBeInstanceOf(TypeError);
  });

  it.each([
    ['a policy', '42501', 403],
    ['a constraint', '23514', 400],
    ['PostgREST', 'PGRST204', 400],
  ])('a refusal from %s is a SupabaseStoreError', async (_, code, status) => {
    const store = storeOver(async () =>
      Response.json({ code, message: 'no', details: null, hint: null }, { status }),
    );
    await expect(write(store)).rejects.toBeInstanceOf(SupabaseStoreError);
  });
});

describe('listAnswers', () => {
  const row = (n: number) => ({
    item_key: 'chords:maj',
    chosen_id: 'min',
    correct_id: 'maj',
    correct: false,
    response_ms: n,
    answered_at: '2026-12-30T10:00:00+00:00',
  });
  /** A table of `total` rows behind a server that never returns more than 1000. */
  function tableOf(total: number) {
    const asked: URLSearchParams[] = [];
    const store = storeOver(async (input) => {
      const query = new URL(input instanceof Request ? input.url : input).searchParams;
      asked.push(query);
      const offset = Number(query.get('offset') ?? 0);
      const limit = Math.min(Number(query.get('limit') ?? 1000), 1000);
      const count = Math.max(0, Math.min(limit, total - offset));
      return Response.json(Array.from({ length: count }, (_, i) => row(offset + i)));
    });
    return { store, asked };
  }

  it.each([
    [0, 1],
    [999, 1],
    [1000, 2],
    [2345, 3],
  ])('reads all %i rows in %i requests', async (total, requests) => {
    const { store, asked } = tableOf(total);
    const answers = await store.listAnswers({ mode: 'chords' });
    expect(answers.map((answer) => answer.responseMs)).toEqual(
      Array.from({ length: total }, (_, i) => i),
    );
    expect(asked).toHaveLength(requests);
  });

  it('asks for one person’s answers in one mode, in an order that can’t shift', async () => {
    const { store, asked } = tableOf(1);
    const since = '2026-12-01T00:00:00.000Z';
    expect(await store.listAnswers({ mode: 'chords', since })).toEqual([
      {
        itemKey: 'chords:maj',
        chosenId: 'min',
        correctId: 'maj',
        correct: false,
        responseMs: 0,
        answeredAt: '2026-12-30T10:00:00+00:00',
      },
    ]);
    expect(Object.fromEntries(asked[0]!)).toMatchObject({
      user_id: 'eq.me',
      mode: 'eq.chords',
      answered_at: `gte.${since}`,
      order: 'answered_at.asc,id.asc',
    });
  });

  it('fails as a whole if a later page does', async () => {
    let calls = 0;
    const store = storeOver(async () => {
      calls += 1;
      if (calls > 1) {
        const refusal = { code: '42501', message: 'no', details: null, hint: null };
        return Response.json(refusal, { status: 403 });
      }
      return Response.json(Array.from({ length: 1000 }, (_, i) => row(i)));
    });
    await expect(store.listAnswers({ mode: 'chords' })).rejects.toBeInstanceOf(SupabaseStoreError);
  });
});
