import type { NextRequest } from 'next/server';

import { createChallenge } from '@/lib/server/challenges';
import { withAdmin } from '@/lib/server/respond';
import { getServerUser } from '@/lib/supabase/server';

/** Creates a challenge. The database picks the seed; the creator then plays it. */
export async function POST(request: NextRequest) {
  return withAdmin(request, 'challenges', (admin, body) =>
    createChallenge(body, {
      userId: async () => (await getServerUser())?.id ?? null,
      create: async ({ creator, mode, level, opponent }) => {
        const { data, error } = await admin.rpc('create_challenge', {
          p_creator: creator,
          p_mode: mode,
          p_level: level,
          ...(opponent === null ? {} : { p_opponent: opponent }),
        });
        if (error) throw error;
        const row = data?.[0];
        if (!row) throw new Error('create_challenge returned nothing');
        return row;
      },
    }),
  );
}
