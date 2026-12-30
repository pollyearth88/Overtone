import type { NextRequest } from 'next/server';

import { isModeId } from '@/lib/modes/types';
import { submitChallenge } from '@/lib/server/challenges';
import { withAdmin } from '@/lib/server/respond';
import { getServerUser } from '@/lib/supabase/server';

/** Scores an attempt. The body is answers and times; the score is worked out here. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAdmin(request, 'challenges/submit', (admin, body) =>
    submitChallenge(id, body, {
      userId: async () => (await getServerUser())?.id ?? null,
      challenge: async (challengeId) => {
        const { data, error } = await admin
          .from('challenges')
          .select('mode, level, seed, question_count')
          .eq('id', challengeId)
          .maybeSingle();
        if (error) throw error;
        if (!data || !isModeId(data.mode)) return null;
        return {
          mode: data.mode,
          level: data.level,
          seed: data.seed,
          questionCount: data.question_count,
        };
      },
      record: async (input) => {
        const { data, error } = await admin.rpc('record_challenge_result', {
          p_challenge: input.challengeId,
          p_player: input.player,
          p_score: input.score,
          p_accuracy: input.accuracy,
          p_median_ms: input.medianMs,
          p_answers: input.answers.map(({ chosen, responseMs }) => ({
            chosen: [...chosen],
            responseMs,
          })),
        });
        if (error) throw error;
        return data;
      },
    }),
  );
}
