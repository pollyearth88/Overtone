import { NextResponse, type NextRequest } from 'next/server';

import { toDailyChallenge } from '@/lib/daily/rows';
import { createAdminClient } from '@/lib/server/admin';
import { submitDaily } from '@/lib/server/dailySubmit';
import { getServerUser } from '@/lib/supabase/server';

const UNIQUE_VIOLATION = '23505';

/** Scores a daily attempt. The body is answers and times; the score is worked out here. */
export async function POST(request: NextRequest) {
  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { code: 'unavailable', error: 'Scores can’t be posted right now.' },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: 'invalid', error: 'Not JSON.' }, { status: 400 });
  }

  try {
    const result = await submitDaily(body, {
      now: () => new Date(),
      userId: async () => (await getServerUser())?.id ?? null,
      challenge: async (date) => {
        const { data, error } = await admin
          .from('daily_challenges')
          .select('*')
          .eq('date', date)
          .maybeSingle();
        if (error) throw error;
        return data ? toDailyChallenge(data) : null;
      },
      insert: async (row) => {
        const { error } = await admin.from('daily_results').insert({
          date: row.date,
          user_id: row.userId,
          score: row.score,
          accuracy: row.accuracy,
          median_ms: row.medianMs,
          answers: row.answers.map(({ chosen, responseMs }) => ({
            chosen: [...chosen],
            responseMs,
          })),
        });
        if (error?.code === UNIQUE_VIOLATION) return 'duplicate';
        if (error) throw error;
        return 'inserted';
      },
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch (cause) {
    console.error('[daily] submit failed', cause);
    return NextResponse.json(
      { code: 'unavailable', error: 'Scores can’t be posted right now.' },
      { status: 500 },
    );
  }
}
