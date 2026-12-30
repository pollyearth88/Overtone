import { isModeId } from '../modes/types';
import type { Database } from '../supabase/database.types';
import type { DailyChallenge } from './challenge';

type Row = Database['public']['Tables']['daily_challenges']['Row'];

/** `null` for a mode this build can't play; the database refuses self-graded ones anyway. */
export function toDailyChallenge(row: Row): DailyChallenge | null {
  if (!isModeId(row.mode)) return null;
  return {
    date: row.date,
    mode: row.mode,
    level: row.level,
    seed: row.seed,
    questionCount: row.question_count,
  };
}
