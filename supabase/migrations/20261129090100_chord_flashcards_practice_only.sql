-- Keep chord flashcards out of everything competitive.
--
-- The user grades their own answer ("Got it" / "Missed it") and nothing checks
-- it, so a flashcard score is the user's word. That is fine for their own
-- progress and wrong anywhere it is compared with someone else's:
--
--   * sessions        — practice runs only. No 'test', 'daily', 'challenge',
--                       'placement' or 'listen' session can carry this mode.
--   * daily_challenges — never today's challenge.
--   * challenges      — never a friend challenge. challenge_results and
--                       daily_results hang off these two tables, so they are
--                       covered by the same rule.
--
-- Leaderboards do not exist yet. The spec builds them in Phase 7 as views over
-- daily_results (covered above) and sessions (not covered by any constraint),
-- so those views must filter `mode <> 'chord-flashcards'` themselves —
-- isRankedMode() in src/lib/modes/types.ts is the TypeScript side of that rule.

alter table public.sessions
  add constraint sessions_chord_flashcards_practice_only
  check (mode <> 'chord-flashcards' or kind = 'practice');

alter table public.daily_challenges
  add constraint daily_challenges_not_self_graded
  check (mode <> 'chord-flashcards');

alter table public.challenges
  add constraint challenges_not_self_graded
  check (mode <> 'chord-flashcards');
