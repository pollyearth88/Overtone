# TODO

Phase status lives in `CLAUDE.md`. This is the task-level view.

## Phase 1 — Foundation (done)

- [x] Move the build plan to `docs/SPEC.md` (it was loose at the repo root)
- [x] `CLAUDE.md` — spec summary, stack, layout, tokens, rules, phase checklist
- [x] Scaffold Next.js 16 App Router + TypeScript with pnpm
- [x] Tailwind v4, ESLint (flat config), Prettier, Vitest
- [x] `docs/DESIGN.md` + tokens as CSS variables, mapped into the Tailwind theme
- [x] `next-themes` following the system setting, manual override in Settings
- [x] Space Grotesk + JetBrains Mono via `next/font`
- [x] Base UI: Button, Card, Chip, ProgressBar, StatPill, IconButton, TabBar
- [x] Inline SVG icon set (no emoji)
- [x] App shell — 390px mobile first, centred at 480px on desktop
- [x] Home screen: header + wordmark, streak pill, avatar, greeting, Daily
      Challenge card, Your skills list, friend-challenge row, tab bar
- [x] Single mock data file (`src/lib/mock/home.ts`)
- [x] Placeholder pages: Learn, Practice, Play, Stats, Settings
- [x] GitHub Actions running lint, format, typecheck, test, contrast
- [x] Contrast checker + fix the two failing token pairs
- [x] Spec folder layout stubbed out for later phases
- [x] Verify light and dark both render

## Phase 2 — Sound and music-theory engine (done)

- [x] `AudioEngine` interface in `src/lib/audio`
- [x] `ToneAudioEngine` with Tone.js `Sampler`; piano, acoustic + electric
      guitar, cello, flute; lazy-load per instrument
- [x] Source and licence-check free samples → `public/samples/<instrument>/`,
      record each in `docs/CREDITS.md` (49 files, 6.6 MB, CC BY 3.0)
- [x] Unlock audio on first user tap (iOS)
- [x] `src/lib/theory` on `tonal`: keys, scale degrees (incl. b3/#4/b7),
      intervals, chord qualities + inversions, Roman numerals
- [x] Cadence builder: I–IV–V–I in any key, comfortable voicing
      (i–iv–**V**–i in minor; voice-leading voicer in `voicing.ts`)
- [x] Seeded RNG (mulberry32) — generators never touch `Math.random`
- [x] `src/lib/modes/types.ts` generator contract + the "vary the sound" rule
- [x] Vitest coverage: theory helpers, RNG, same seed = same questions, range
      — 289 tests across 15 files
- [x] Hidden `/dev/sound` page to audition instruments, cadences, degrees, chords
- [x] Manifest-driven `pnpm samples` downloader, so `instruments.ts` and the
      files on disk can't drift; a test fails if a declared sample is missing
- [x] Work around the broken `tonal` 6.5.0 packaging (pins + `pnpm tonal:check`)

### Carried into Phase 3

- [x] `src/lib/modes/reference.ts` replaced by the real `scaleDegrees.ts` and
      deleted; its contract tests moved onto the new generator.
- [ ] Listen for whether the per-instrument `gainDb` trims are actually matched
      once heard on real speakers; they were set by eye, not by ear.
- [ ] Decide whether the flute's 5-semitone E–A sample gap is audible enough to
      matter (it is the thinnest set upstream; nothing better is free).

## Phase 3 — The core scale-degree drill (done)

- [x] `scaleDegrees.ts` with the spec's full 8-rung ladder: 1 vs 5 → +3 →
      1-3-5+6 → all 7 → two octaves → chromatic → minor keys → no cadence replay
- [x] `lib/learning/adaptive.ts` — 2 choices, +1 at ≥85% and median <3 s over 20
- [x] `lib/learning/leitner.ts` — 5 boxes, miss resets to box 1, box 1 returns
      inside the same session
- [x] `lib/learning/mastery.ts` — 15-question tests, pass at 90% (14/15),
      session scoring, weakest-item breakdown with confusions
- [x] `lib/learning/progress.ts` — composes the three rules onto stored progress
- [x] `DataStore` interface + `LocalStore` on IndexedDB (idb-keyval), shaped to
      mirror the spec's Postgres tables so Phase 4 is a transport swap
- [x] `lib/session/drillStore.ts` — the live Zustand session
- [x] Drill screen: close, progress, combo, context chips, round play button,
      Replay cadence, 4-column degree grid with solfège, locked ones dimmed
- [x] Feedback: check/X + icon + text (never colour alone), degree + solfège,
      time taken, the degree's "feel" line, auto-advance on correct (switchable),
      wrong answers play the tonic next to the target
- [x] Keyboard shortcuts: 1–7 answer, space replays note, C replays cadence,
      Enter next
- [x] Session summary: accuracy, median, best combo, weakest degrees with what
      they were confused with, Practice again / Take level test
- [x] Listen mode — hands-free labelled exposure, label shown before the note
- [x] Learn tab with the level ladder (locked/current/mastered, any level openable)
- [x] Practice tab entry point showing what is due for review
- [x] Home "Your skills" reads real saved progress for scale degrees
- [x] Tests: adaptive rules, Leitner scheduling, mastery/scoring, progress
      composition, the generator, `LocalStore`, and the session flow — 489 total

## Phase 3 follow-ups — level starts + timing (done)

- [x] A level now starts with everything the previous level ended with (mastered
      degrees carry forward) plus that level's first new item, instead of
      resetting to two options. Level 6 no longer opens on `1` vs `♭2`.
- [x] Chromatic unlock order, easiest first: `♭7, ♭3, ♭6, #4, ♭2`
- [x] Minor keys carry the natural-minor re-voicings of what was mastered in
      major (`3→♭3`, `6→♭6`, `7→♭7`), then add the raised 7th and raised 6th —
      nine degrees, not twelve
- [x] Opening a level cold gets its starter set: `1`, `5` and the level's first
      new degree. Never two notes a half step apart.
- [x] `SkillProgress.unlockedChoices` stays a count; the _set_ it unlocks is
      derived in one place (`unlockedDegrees`) from level + count + whether the
      user earned their way in. `GeneratorSettings` now takes
      `unlockedChoiceIds` rather than a bare count.
- [x] Learn screen shows "X of Y answers unlocked · N carried forward" and
      explains both entry paths
- [x] Tests: no level opens with only two options a half step apart; every
      opening set spans at least a fifth; carried-forward degrees appear on the
      next level; the chromatic and minor unlock orders; cold-open starter sets
- [x] Timings checked by ear and kept: cadence gap ~0.55 s, auto-advance 1400 ms.
      Both are now `DrillSettings` fields (`cadenceGapMs`, `autoAdvanceMs`), and
      the cadence's own trailing silence was moved out so the gap lives in one
      place and the setting cannot lie about its value.
- [x] Split the Vitest config into `logic` (node) and `components` (jsdom)
      projects. 22 jsdom instances had started exhausting worker memory on
      Windows (`0xC00000FD`), failing a different file each run; the suite now
      runs in ~5 s instead of ~13 s.

## Phase 3 follow-ups — drill keyboard + locked-state polish (done)

- [x] Keyboard mapping rebuilt in `src/lib/modes/degreeShortcuts.ts`. A number
      key is the degree **as the current key writes it** (in minor, `3` is `♭3`),
      and Shift reaches the altered one — lowering in major, raising in minor.
      `⇧2` is always `♭2` and `⇧4` always `♯4`, since those slots only have one
      direction available. Both modes cover all twelve degrees, no collisions.
- [x] Reads `event.code`, not `event.key`: on most layouts Shift+3 arrives as
      `#`, so the digit is only recoverable from the physical key.
- [x] Pressing the key for a locked degree shakes that button instead of doing
      nothing silently (`--animate-shake`; the global reduced-motion block
      already neutralises it)
- [x] Shortcut shown in the corner of each unlocked button (`3`, `⇧3`); hint
      line now reads "Number = degree · Shift = altered · Space replays the
      note · C replays the cadence · Enter for next"
- [x] Locked buttons: no fill, dashed border, muted text, lock icon, genuinely
      `disabled`, `aria-disabled`, out of the tab order, labelled "♭2, Ra, locked"
- [x] Line under the grid: "3 of 12 unlocked — get 85% over 20 answers to
      unlock the next one" (only while something is locked)
- [x] Grid columns by answer count: 2–4 one row, 5–8 two rows of four, 9 as
      3×3, 12 as 4×3
- [x] Minor levels already ordered by pitch (`1 2 ♭3 4 5 ♭6 6 ♭7 7`) — now
      asserted rather than incidental
- [x] Tests: the key mapping in both modes (coverage, no collisions, round-trip,
      `b3`/`3` and `b7`/`7` distinguishable), plus a component test for the
      locked state, shortcut badges, grid columns and button order

### Carried into Phase 4

- [ ] The drill has been verified by test and by route smoke-check; the two
      timings are now confirmed by ear, but a full end-to-end session on the new
      level-start behaviour and keyboard mapping has not been played yet.
- [x] The shortcut badges assume a physical keyboard. On touch they are noise —
      worth hiding below `sm:` alongside the hint line once there is a view on
      how it actually looks on a phone. — done in Phase 5 with a `touch:`
      variant (pointer, not width); badges and hint line both hide.
- [x] `DEFAULT_DRILL_SETTINGS` hard-codes all five instruments, `autoAdvance`,
      `autoAdvanceMs` and `cadenceGapMs`. Phase 4's Settings page should own all
      four. — done: `lib/settings` owns them, `DrillSettings` is now an alias
      for `UserSettings`, and `drillStore.start()` reads the stored values.
- [ ] `unlockedChoices` is stored per _mode_, not per level, so leaving a level
      and returning resets it to that level's starter count. Harmless now that
      the starter carries forward, but per-level storage would be more honest.
      The column is `jsonb` holding a bare number, chosen precisely so that
      change needs no migration.
- [ ] The friend-challenge row on Home is still mock (`src/lib/mock/home.ts`) —
      Phase 7. The streak and daily challenge are real since Phase 6.
- [ ] `levelProgress` caps at 70% until the level test is passed. Worth a look
      once there is real usage: it may read as "stuck" to someone who has
      unlocked every choice.

## Phase 4 — Accounts and synced progress (done)

### Database

- [x] Supabase CLI as a devDependency (`pnpm db:*` scripts), `supabase/` folder
      with `config.toml`, `seed.sql` and a magic-link email template
- [x] Migrations for all eleven spec tables with enums
      (`mode_id`, `session_kind`, `user_plan`, `friendship_status`) and indexes
      matching the real queries — the adaptive window, due items, session
      answers, leaderboard order
- [x] `handle_new_user()` trigger creates the profile row; `username` is left
      null rather than derived from the email
- [x] `claim_username()`, `username_available()`, `delete_account()`,
      `challenge_by_id()` — all `SECURITY DEFINER` with `search_path = ''`
- [x] RLS on every table: own rows only; `daily_challenges` public;
      `challenges` by-id through the RPC. `answers` and `daily_results` have no
      UPDATE policy at all
- [x] `supabase/README.md` — commands, the three corrective migrations and what
      each one got wrong, and the dashboard settings that are not SQL
- [x] Generated `src/lib/supabase/database.types.ts` (`pnpm db:types`)

### Three real bugs found and fixed while verifying

- [x] `revoke execute … from public` left `anon=X` in place, because Supabase's
      default privileges grant EXECUTE to anon/authenticated/service_role on
      every new function. Caught by `get_advisors`; fixed in
      `…_harden_function_grants.sql`
- [x] The `challenges` and `challenge_results` SELECT policies referenced each
      other — infinite recursion (42P17) on any read of `challenges`. Fixed
      with `SECURITY DEFINER` predicates in
      `…_fix_challenge_policy_recursion.sql`
- [x] A `check (level <= highest_unlocked_level)` on `skill_progress` was
      simply wrong: any level can be opened at any time and doing so does not
      earn it, so the first write after exploring ahead would have been
      rejected — mid-session, on a write the drill swallows. Dropped in
      `…_drop_level_within_unlocked_check.sql`

### Proof that one user cannot read another's answers

- [x] `supabase/tests/rls_isolation_test.sql` — pgTAP, 50-odd assertions,
      including the delete-account cascades. Runs on the local stack with no
      credentials
- [x] `scripts/check-rls.mjs` (`pnpm rls:check`) — creates two real users,
      signs each in, and tries every cross-user read and write through
      PostgREST with real JWTs. Deletes both users afterwards, including on
      failure. Needs the service-role key from `.env.supabase.local`
- [x] **Both proofs run and pass against the hosted project.** The pgTAP
      fixture and assertions were run directly as SQL — 37 assertions, all
      passing, inside a transaction that rolled back cleanly. Then
      `pnpm rls:check` with two real users over HTTPS — **42 assertions, all
      passing**, and both users removed afterwards (`auth.users` back to 0).

### Auth

- [x] `@supabase/ssr` browser and server clients; `proxy.ts` refreshes the
      session on every request (Next 16's rename of `middleware.ts`)
- [x] `/auth/sign-in` — magic link and Google, no passwords
- [x] `/auth/callback` (`?code=`, OAuth and PKCE) and `/auth/confirm`
      (`?token_hash=`, our own email template). Both exist so sign-in works
      whether or not the template has been updated
- [x] `/auth/username` + `UsernameGate` — 3–20 characters, unique, debounced
      availability check, claimed through the RPC
- [x] `AuthProvider` — the one place that knows signing in swaps the store,
      wires settings to the profile, and offers the merge
- [x] `safeNextPath()` closes the open redirect in `?next=`

### Data layer

- [x] `SupabaseStore` implements the same `DataStore`; every write has a `put*`
      form taking a complete record
- [x] `SyncedStore` — writes through to a `LocalStore` mirror, queues on
      transport failure, flushes on `online` and `visibilitychange`, rethrows a
      server rejection rather than retrying it forever
- [x] `SyncQueue` on its own IndexedDB database, keyed per user, FIFO, capped
- [x] `merge.ts` — idempotent union merge; counters advance by exactly the
      answers that were actually inserted
- [x] `MergePrompt` offers it once per account per device; declining deletes
      nothing
- [x] `activeStore.ts` — `getDataStore()` moved out of `LocalStore.ts`

### Entitlements and Settings

- [x] `can(user, feature)` reading `profiles.plan`, with a complete
      `FEATURE_PLAN` table (everything `free` in v1)
- [x] `FeatureGate` at the drill and listen entry points
- [x] Settings: account + sync state + sign out, auto-advance and its timing,
      cadence gap, instruments allowed in drills, theme, reset progress, delete
      account (both behind a typed confirmation)

### Tests

- [x] 157 new tests (715 total, 32 files): entitlements, settings parsing and
      store, username rules, the open-redirect guard, the queue, `SyncedStore`'s
      offline/flush/refusal paths, and the merge — including "running it twice
      changes nothing", which is the one that matters
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` all clean

### Carried into Phase 5

- [ ] Sign-in has not been exercised end to end by a human: the magic-link
      template and the Google provider are dashboard settings, and neither is
      covered by a test. `supabase/README.md` lists what to set.
- [ ] `pnpm db:test` has never been run — it needs Docker for the local stack.
      The same assertions were verified directly against the hosted project
      instead.
- [ ] The merge's "further along" rule for two devices at different levels is
      defensible but untested against real parallel use.
- [ ] `profiles.hide_from_leaderboards` and the `friendships` /
      `challenge_results` tables exist but nothing reads them yet — Phase 7.
- [ ] `sessions.score` stays null until Phase 6 computes it server-side.
- [ ] `AccountSetting` shows the sync state, but there is no way to force a
      flush from the UI. Probably fine; worth a button if it ever matters.

## Chord Flashcards tab (done, 2026-11-29 — outside the phase plan)

- [x] `lib/modes/chordFlashcards.ts`: 7 deck modes, the four root lists, cards
      (name, symbol, spelling, formula, pitches), seeded deck with no
      back-to-back repeat across a reshuffle, missed card back 3 cards later,
      score/streak math
- [x] `triadPitchClasses` + `spellByLetter` in `lib/theory/chords.ts` — `tonal`
      checked against the letter rule, letter rule wins
- [x] SVG `Piano` in `components/instruments` (didn't exist yet): 1–2 octaves,
      keys lit by pitch, labelled by spelling
- [x] `lib/session/flashcardStore.ts`: deck, phases, per-mode scores and last
      mode in localStorage, lazy session, answers through `DataStore`
- [x] `/chord-flashcards` behind `FeatureGate feature="chord-flashcards"`, fifth tab
- [x] `RecordedModeId` / `SELF_GRADED_MODE_IDS` / `isRankedMode`; data layer
      widened; the merge now carries flashcard answers too
- [x] Migrations: `mode_id` gains `chord-flashcards`; CHECKs keep it off
      `daily_challenges`, `challenges` and non-practice sessions
- [x] Tests: all 48 spellings vs. a hand-written table, deck, score, store,
      piano, entitlements — 816 Vitest total; first Playwright spec

### Still to do

- [x] **Applied both migrations to the hosted project** (2026-11-29) through the
      Supabase connector, since the CLI could not see the login. Verified in a
      rolled-back transaction: a flashcard practice session is accepted; a
      flashcard daily session, daily challenge and friend challenge are each
      rejected. Advisors show nothing new.
- [x] Generated types match the hand-edited `mode_id` in `database.types.ts`.
- [x] Migration files renamed to the versions the hosted history recorded
      (`20261014033647`… and `20261130051852`/`…54`). They had never matched:
      Phase 4's six were applied through the connector too. Verified with the CLI:
      `supabase migration list` shows all eight matching, and `pnpm db:push --dry-run`
      reports "Remote database is up to date."
- [x] Add Playwright to CI once `next build` stops exiting on its
      security-upgrade notice (see CLAUDE.md gotcha).
- [x] Dark mode draws the piano inverted (black keys in `text`, which is cream
      in dark). — fixed in Phase 5 with `key-white` / `key-black` / `key-edge`
      tokens, contrast-checked; an e2e test asserts dark-mode black keys.
- [ ] Listen to "Hear it" on a phone: arpeggio spacing (0.45 s) and chord length
      (1.6 s) were set by reasoning, not by ear.
- [x] Phase 7 leaderboard views over `sessions` must exclude
      `chord-flashcards` (`isRankedMode`).

## Phase 5 — Other modes + instruments (done)

### Generalising the drill

- [x] `lib/modes/registry.ts`: a `ModeDefinition` per mode — generator, ladder,
      describe(), reference button, shortcut scheme, instrument input
- [x] `lib/modes/ladder.ts`: carry-forward / cold-start / unlocked-set rules
      shared by the new modes; `pickFavouringDue`
- [x] `drillStore` runs any mode; multi-part questions (fill, undo, check),
      every part recorded and reviewed on its own; one session + progress
      record per mode a session touches
- [x] `Drill` / `DrillBody`, `ChoiceGrid` (DegreeGrid wraps it), `SlotRow`;
      `/drill/[mode]` replaces `/drill/scale-degrees` (same URL still works)
- [x] Positional shortcuts (`1–9 0 Q–I`) for modes without numbered answers

### Modes

- [x] Intervals: P5 vs P8 → + M3, P4 → all in an octave → falling → harmonic →
      compound. Feedback plays both notes, then together
- [x] Chords: major vs minor → + dim, aug → 7ths (maj7, 7, m7, m7♭5) →
      inversions → 9ths. Root reference; feedback chord then arpeggio.
      Spelling via the flashcards' `triadPitchClasses` (+ letter rule for 7ths/9ths)
- [x] Progressions: cadence + 4 chords, 4 slots scored per slot. I–IV–V → + vi → + ii → pop/rock patterns → minor keys → borrowed chords. Replay
      lights each slot in time; any slot replays alone
- [x] Melodic dictation: 3 by step → 4–5 with skips → two octaves → rhythm.
      Buttons, piano or fretboard; replay any single note

### Instruments

- [x] Piano extended (not replaced): tap, roving-focus keyboard input, on-key
      labels, correct/wrong marks. Flashcards unchanged
- [x] Fretboard: 6 strings, frets 0–12, standard tuning, same input model,
      44px cells, scrolls sideways
- [x] Label setting: degrees / solfège / note names / nothing; answer input
      picked in the drill and remembered (`UserSettings`)
- [x] Dark-mode piano fix with `key-*` tokens; `pnpm contrast` covers them

### Everywhere else

- [x] Learn tab has a mode picker and a ladder for every mode
- [x] Home "Your skills" reads real progress for all five; mock rows removed
- [x] Practice: a card per mode with due items, plus Mixed review
- [x] Mixed review: due items from every started mode, never Chord Flashcards
- [x] Shortcut badges and hint line hidden on touch devices

### Tests

- [x] 947 Vitest tests (up from 816): every generator (seeded, in range,
      correct answers, due-favouring), ladder, registry, mixed review, store
      multi-part flow, Piano/Fretboard/SlotRow/ChoiceGrid components
- [x] `e2e/drills.spec.ts`: intervals, progressions slots, dictation on piano,
      scale degrees on fretboard, touch hiding, dark keys, mixed review — all
      passing alongside the flashcards spec

### Carried into Phase 6

- [ ] Nothing has been played through by ear yet: interval note lengths, the
      progression tempo (1.1 s per chord) and gap after the cadence (1.0 s),
      and dictation's beat (0.62 s) were set by reasoning.
- [ ] Listen mode only exists for scale degrees.
- [ ] Rhythm is heard, not graded, on dictation's rhythm rung.
- [x] Progressions and dictation use 20 questions like every mode (80–100
      scored parts) — probably too long for "about five minutes". — 12 and 15
      since Phase 6, with 10-question level tests.
- [x] Black piano keys are ~32px wide on a phone. — 47px to touch since v1.
- [x] Playwright still is not in CI (the `next` security-notice exit).

## Phase 6 — Placement test, daily challenge, streaks (code done)

- [x] Progressions and dictation shortened to about five minutes
- [x] Onboarding: three screens, skipped for anyone with progress
- [x] Placement test: 21 adaptive questions, levels can be changed, never lowers one
- [x] Daily challenge: created on demand, graded on the server, one attempt
- [x] Streaks from `active_days`, one automatic freeze a week
- [x] Home and Play on real data; daily and streak mocks removed
- [x] Opt-in push reminders, manifest, icons, notification-only service worker
- [x] RLS tests extended, and now run by `pnpm test` in an in-process Postgres

### Setup still needed

- [x] Apply the four `20261230…` migrations to the hosted project
- [x] Set `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
      and `VAPID_PRIVATE_KEY` in Vercel
- [x] Add the two Vault secrets for reminders (`supabase/README.md` → "Scheduled jobs")
- [ ] Run `pnpm db:types` afterwards; the types were edited by hand to match
- [x] Upgrade Next.js: 16.4.0 has a known security vulnerability

### Carried into Phase 7

- [ ] Not tested end to end: posting a score from a signed-in account, and a real
      push arriving on a phone. Both need the setup above.
- [x] Leaderboards read `daily_results`; expose username, score and rank only.
- [ ] The scoring curve (full speed bonus to 1 s, none after 8 s) and the placement
      staircase are reasoned, not tuned on real players.
- [ ] `streaks` is unused and could be dropped.

## Phases 7 and 8 — v1 (code done)

Item by item in `docs/V1_PROGRESS.md`.

### For the owner, in order

- [ ] Fill in the four placeholders in `src/lib/legal/placeholders.ts` and review the
      privacy policy and terms
- [ ] Check the "Confirm sign up" email template (`supabase/README.md`)
- [ ] Sign-in email needs custom SMTP: the built-in sender only reaches Supabase team
      members, 2 an hour, and free projects made after 3 June 2026 cannot edit the
      templates without it. The app needs both edited templates. Google is off in the
      hosted project, so its button fails until it is set up
- [x] `pnpm db:push`, then `pnpm rls:check`
- [x] Merge `v1` into `main`
- [ ] `pnpm db:types` afterwards; the types were edited by hand to match

### Not verified by anything automated

- [ ] A real sign-in email and Google, a push reminder arriving, the phone's share sheet
- [ ] A real MIDI keyboard
- [ ] How anything sounds
- [ ] Installed to a home screen on an iPhone

## Carried over / nice to have

- [x] Add a real GitHub remote and push — <https://github.com/pollyearth88/Overtone>
      (note the capital O; it was created pre-flight). CI green on first run.
- [ ] CI annotations to tidy eventually: `pnpm/action-setup@v4` still targets
      Node 20 (deprecated, forced onto 24), and `ubuntu-latest` migrates to
      Ubuntu 26 on 19 Oct 2026. Both are warnings, not failures.
- [ ] Tune the dark palette once it has been looked at properly
- [ ] Visual diff of the Home screen against the actual A3 mockup
- [x] Favicon and PWA icons — done in Phase 6
