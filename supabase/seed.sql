-- Seed for the local stack only (`supabase start` / `supabase db reset`).
-- Never run against the hosted project.
--
-- Deliberately thin: every other table is per-user and gets filled by actually
-- using the app. The only thing worth seeding is the shared question set,
-- because without a `daily_challenges` row the Home screen's Daily Challenge
-- card has nothing to read. Phase 6 replaces this with a scheduled Edge
-- Function that writes one row per UTC date and rotates the mode.

insert into public.daily_challenges (date, mode, level, seed, question_count)
values
  (current_date,     'scaleDegrees', 3, 'overtone-' || current_date::text,     10),
  (current_date - 1, 'scaleDegrees', 3, 'overtone-' || (current_date - 1)::text, 10),
  (current_date - 2, 'scaleDegrees', 2, 'overtone-' || (current_date - 2)::text, 10)
on conflict (date) do nothing;
