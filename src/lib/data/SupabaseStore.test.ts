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
