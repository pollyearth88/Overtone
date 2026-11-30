-- Chord Flashcards: a self-graded drill for playing triads on your own
-- instrument. Its sessions and answers go in the same tables as every other
-- mode, so it needs a mode_id.
--
-- On its own in this file because a value added with ALTER TYPE … ADD VALUE
-- cannot be used until the transaction that added it commits, and the CLI runs
-- each migration file in one transaction. The constraints that refer to it are
-- in the next migration.
--
-- Mirrors SELF_GRADED_MODE_IDS in src/lib/modes/types.ts.

alter type public.mode_id add value if not exists 'chord-flashcards';
