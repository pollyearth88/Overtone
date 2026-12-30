# Overtone

Ear-training web app for musicians, beginner through advanced. Core is
**functional (scale-degree) training**, with honest progress tracking and a daily
challenge everyone shares. Next.js PWA on Vercel first, structured so it can be
wrapped with Capacitor for the App Store later.

**`docs/SPEC.md` is the source of truth.** Read it before each phase. This file is
the short version. `docs/DESIGN.md` is the design system.

## Stack

- **App:** Next.js 16 (App Router) + TypeScript, pnpm, Tailwind CSS v4, `next-themes`.
- **State:** Zustand (live session, settings). TanStack Query is named in the
  spec but still **not installed** — see the Phase 4 decision in `PLAN.md`.
- **Audio:** Tone.js `Sampler` per instrument, real samples, lazy-loaded, SW-cached.
- **Music logic:** `tonal`; all generation pure + seeded (same seed = same questions).
- **Backend:** Supabase (Auth + Postgres with RLS + Edge Functions). Project ref
  `qgvssjtqlgrkwzqtxxdi`; `supabase/README.md` has the dashboard settings that
  are not expressible as SQL.
- **Testing:** Vitest (logic + components + the real migrations in PGlite),
  Playwright (flows, every screen at two sizes and both themes).
- **Quality:** ESLint flat config + Prettier; GitHub Actions on every push.

Three things sit behind interfaces so they can be swapped: the **audio engine**,
the **question generators**, and the **data layer** (`DataStore`: `LocalStore` now,
`SupabaseStore` later).

## Commands

```bash
pnpm dev            # dev server on http://localhost:3000
pnpm build          # production build
pnpm lint           # eslint (NOT `next lint` — removed in Next 16)
pnpm typecheck      # tsc --noEmit
pnpm test           # vitest run
pnpm test:e2e       # playwright (starts `pnpm dev` on :3100, or reuses one)
pnpm contrast       # verify design-token contrast ratios
pnpm format         # prettier --write
pnpm samples        # download instrument samples named in the audio manifest
pnpm samples:check  # report any manifest sample missing from public/samples
pnpm tonal:check    # diagnose the tonal packaging problem (see Gotchas)
```

Database (details and dashboard settings in `supabase/README.md`):

```bash
pnpm db:link        # one-off: link the CLI to the hosted project
pnpm db:push        # apply pending migrations to the linked project
pnpm db:reset       # rebuild the LOCAL database from migrations + seed.sql
pnpm db:test        # pgTAP RLS tests (needs the local stack / Docker)
pnpm db:lint        # supabase db lint
pnpm db:types       # regenerate src/lib/supabase/database.types.ts
pnpm rls:check      # end-to-end RLS proof with two real users
```

`/dev/sound` is a bench for auditioning the audio engine: instruments, cadences,
degrees, chords, noise bursts and a real generated question. It exists only under
`pnpm dev`: files named `page.dev.tsx` aren't pages in a production build.

## Folder layout

```
src/
  app/            routes: welcome, placement, daily, challenge/[id], challenge/new,
                  leaderboard, about, privacy, terms, offline, api/daily/submit,
                  api/challenges, api/cron/reminders, learn (?mode=), practice, drill/[mode] (one route for
                  every mode), drill/mixed, drill/focus ("Practice these"),
                  listen/scale-degrees, chord-flashcards, play, stats, settings, auth
  components/     ui/ (design-system pieces), drill/ (Drill + DrillBody for every
                  mode, ChoiceGrid, SlotRow, InstrumentInput, MixedReview),
                  instruments/ (Piano, Fretboard), flashcards/, home/, settings/
  lib/audio/      AudioEngine interface + ToneAudioEngine, event types, instrument manifest
  lib/theory/     notes, keys, degrees, intervals, chords, romanNumerals, voicing,
                  cadence, fretboard
  lib/modes/      types.ts (Generator contract), registry.ts (a ModeDefinition per
                  mode — the only place that knows what a mode looks like),
                  ladder.ts (shared carry-forward rules), sound.ts ("vary the
                  sound"), one generator per mode: scaleDegrees, intervals, chords,
                  progressions, dictation; mixedReview.ts, skillView.ts (Learn/
                  Home/Practice numbers), instrumentLabels.ts, degreeShortcuts.ts,
                  choiceShortcuts.ts; chordFlashcards.ts (deck, no Generator)
  lib/rng.ts      seeded RNG (mulberry32) — generators never touch Math.random
  lib/learning/   adaptive.ts, leitner.ts, mastery.ts, progress.ts (composes them),
                  placement.ts
  lib/daily/      challenge.ts (which day asks what), submission.ts, attempt.ts, client.ts
  lib/streaks/    streak.ts — a pure function of the days practised
  lib/push/       reminders in the browser; endpoint.ts is the allowed push services
  lib/server/     server-only: admin.ts (service role), dailySubmit.ts, reminders.ts
  lib/testing/    postgres.ts — every migration in an in-process Postgres (PGlite)
  lib/onboarding/ whether to show the first-launch welcome
  lib/session/    drillStore.ts, flashcardStore.ts — live Zustand sessions
  lib/data/       DataStore interface; LocalStore (IndexedDB), SupabaseStore,
                  SyncedStore (mirror + offline queue), SyncQueue, merge.ts,
                  activeStore.ts (which store is live)
  lib/supabase/   env.ts (config or null), client.ts (browser), server.ts (RSC),
                  database.types.ts (GENERATED — pnpm db:types)
  lib/auth/       types.ts (Profile, username rules), redirects.ts (open-redirect guard)
  lib/settings/   types.ts + store.ts — the four drill preferences
  lib/entitlements.ts  can(user, feature)
  lib/midi/       Web MIDI: one controller, plus useMidi and useMidiNotes
  lib/ranked/     fixed question sets: questions, scoring, timing and saved attempts,
                  shared by the daily and friend challenges
  lib/challenges/ friend challenges in the browser
  lib/social/     friends, blocks, reports and leaderboards in the browser
  lib/stats/      the Stats tab's numbers, all pure
  lib/offline/    service worker registration, useOnline, which instruments are saved
  lib/legal/      what the privacy policy and About page list, checked against the code
  proxy.ts        session refresh on every request (Next 16's middleware)
  components/auth/     AuthProvider, SignInForm, UsernamePicker, UsernameGate,
                       MergePrompt, FeatureGate
supabase/         config.toml, migrations, tests (pgTAP), templates, seed.sql,
                  README.md (dashboard settings that are not SQL)
public/samples/   instrument samples, one folder per instrument
e2e/              Playwright specs (playwright.config.ts at the root)
docs/             SPEC.md (the plan), DESIGN.md (tokens), CREDITS.md (sample licences)
scripts/          check-contrast.mjs, fetch-samples.mjs, check-tonal-resolution.mjs,
                  check-rls.mjs
```

## Design tokens

Defined once in `src/app/globals.css`: light values in `@theme` (emitted on
`:root`), dark values re-bound under `[data-theme="dark"]`. Tailwind utilities
compile to `var(--color-*)`, so the UI re-themes with **no `dark:` variants in
component code**. `next-themes` writes `data-theme`, defaulting to `system`.

| Token                                   | Light                             | Dark                              |
| --------------------------------------- | --------------------------------- | --------------------------------- |
| `bg`                                    | `#F7F3EA`                         | `#14171C`                         |
| `surface`                               | `#FFFCF7`                         | `#1C2027`                         |
| `primary` / `primary-fg`                | `#183153` / `#FFFCF7`             | `#8FB0DA` / `#14171C`             |
| `accent` (marks)                        | `#B8654B`                         | `#D98A6F`                         |
| `accent-strong` (text bg) / `accent-fg` | `#A65B44` / `#FFFCF7`             | `#D98A6F` / `#14171C`             |
| `text`                                  | `#292D33`                         | `#EDE8DE`                         |
| `muted`                                 | `#6B655C`                         | `#A39C90`                         |
| `border`                                | `#DDD6CA`                         | `#2E333B`                         |
| `track`                                 | `#E6DFD2`                         | `#2A2F37`                         |
| `success` / `success-tint`              | `#2F6B4A` / `#E7F0E8`             | `#5FB383` / `#17291F`             |
| `danger` / `danger-tint`                | `#A8322D` / `#F6E4E1`             | `#E07A6E` / `#2C1B1A`             |
| `key-white` / `key-black` / `key-edge`  | `#FFFCF7` / `#292D33` / `#968E81` | `#D9D2C5` / `#0E1013` / `#7A7367` |

Type: **Space Grotesk** (`font-sans`) for UI; **JetBrains Mono** (`font-mono`) for
labels, levels, timers, scores, chips. Shape: `rounded-card` 20px,
`rounded-control` 14px. See `docs/DESIGN.md` for the full rules.

## Coding rules

- **TypeScript strict; no `any`.** `noUncheckedIndexedAccess` is on — index
  access is `T | undefined`, handle it.
- **Mobile first** at 390px. From 1024px (`lg:`) there's side navigation, and a
  `main` marked `data-wide` gets room for two columns.
- **Accessible:** real `<button>`/`<a>`, `IconButton` requires a `label`, every
  touch target ≥44px (`min-h-11` / `size-11`), text contrast ≥4.5:1
  (`pnpm contrast`), `prefers-reduced-motion` respected globally.
- **Never colour alone** for correct/wrong — always an icon plus text.
- **Keep music logic, audio and data access out of components.** They live in
  `src/lib`. Components receive data as props.
- **No hard-coded colours.** Add a token instead.
- **Seeded randomness only** in generators — never `Math.random()`.
- Commit per meaningful unit of work, with a descriptive message.

## Gotchas

- `next lint` was **removed in Next 16** — the `lint` script runs `eslint` directly
  against `eslint.config.mjs`, which imports `eslint-config-next`'s flat configs
  (no `FlatCompat`).
- **TypeScript is pinned to 5.9.3.** `typescript@7` (the native compiler) is
  `latest` on npm but typescript-eslint does not support it yet, and lint dies
  with "typescript-eslint does not support TS 7.0". Don't bump it until
  typescript-eslint ships support.
- The React Compiler lint rules are active: `react-hooks/set-state-in-effect`
  rejects the usual `useEffect(() => setMounted(true), [])` mount guard. Use
  `useIsHydrated()` (`src/lib/hooks/`), which wraps `useSyncExternalStore`.
- `pnpm` build scripts are gated. Approving one writes to `allowBuilds` in
  `pnpm-workspace.yaml` (pnpm 12 moved these settings out of `package.json`).
- The tab bar has **five** tabs: the spec's four (Learn, Practice, Play, Stats)
  plus **Flashcards** (`/chord-flashcards`), added on request on 2026-11-29. Its
  visible label is shortened to fit; the accessible name is "Chord Flashcards".
  **Home is `/`, reached via the "overtone." wordmark**, and the avatar links to
  `/settings`.
- Audio must be unlocked by a user tap (iOS rule) — the first play button does it.
- `next dev` writes and re-adds `AGENTS.md` itself — commit it, don't delete it.
  Next 16 has breaking changes vs. older docs; the real reference is
  `node_modules/next/dist/docs/`. Check there before trusting memory of Next APIs.
- **`tonal` is pinned to exactly `6.4.3`, and three `@tonaljs/*` packages are
  pinned under `overrides` in `pnpm-workspace.yaml`.** The 6.5.0 wave of releases
  switched build tool and ships `dist/index.cjs` while `package.json` still says
  `main: dist/index.js`, so _nothing_ can resolve them — not Node, not Vite, not
  Turbopack. Symptom is `Cannot find module .../dist/index.js`. Run
  `pnpm tonal:check` to get the named list of culprits instead of guessing, and
  don't unpin until upstream fixes the `main` fields. Do not "fix" this with Vite
  `mainFields`/`deps.inline`: the ESM build's CJS interop is also broken (half
  the named exports end up under `default`), so the CJS path is the working one.
- **Tone.js is imported dynamically** inside `ToneAudioEngine`, with a top-level
  `import type * as Tone` for the types. A static runtime import breaks SSR and
  bloats the initial bundle. The engine prefetches the module on construction so
  `unlock()` inside a tap handler doesn't lose iOS's user-activation flag.
- The React Compiler lint rules also ban **reading a mutable singleton during
  render** and **calling `Date.now()` in component scope**. `SoundLab` mirrors
  engine state (`unlocked`, `loaded`) into `useState` and seeds from a counter
  rather than a clock. Fetch the engine via `getAudioEngine()` inside handlers.
- Sample files spell sharps with `s` (`G#3` → `Gs3.mp3`); `sampleFileName()` is
  the only place that conversion lives.
- The **cadence never rotates instruments** — it always plays on
  `REFERENCE_INSTRUMENT` (piano). A voiced I–IV–V–I spans ~2 octaves, which no
  single-octave sample set can hold; only the question itself rotates.
- **The allowed-instrument list is a preference, not a constraint.**
  `rollVoicing` falls back to any instrument that can reach the question rather
  than throwing — a user who restricts the drill to flute and opens the
  two-octave level would otherwise crash the session.
- **Only the drill screen plays a question automatically.** `drillStore.next()`
  deliberately does not play; an effect keyed on the question id does. Doing
  both sounds every question twice.
- Level 8 ("no cadence replay") still populates `Question.reference` — it
  withholds the cadence from _automatic_ playback, not from the Replay button.
  `autoPlayReference` is the flag to read.
- `FocusLayer` covers the tab bar on a phone, so it can't be brushed mid-session. On
  a desktop the side navigation stays.
- `LocalStore` is key/value, so every write is read-modify-write serialised
  through `mutate()`. Answers are capped at 5000, oldest dropped.

### Phase 4 gotchas

- **`middleware.ts` is `proxy.ts` in Next 16**, exporting `proxy` rather than
  `middleware`. The old name still works but warns on every build. `proxy`
  always runs on the Node runtime and that is not configurable. Nearly all
  Supabase documentation still says "middleware" — the mapping is one rename.
- **The app must work with no Supabase project at all.** `isSupabaseConfigured()`
  gates every entry point and the app falls back to `LocalStore`; CI builds
  without secrets. Do not make env vars required.
- **`revoke execute … from public` is not enough on Supabase.** A stock project
  ships `alter default privileges … grant execute on functions to anon,
authenticated, service_role`, so a new function arrives with four grants.
  Revoke from `public, anon, authenticated`, then grant back deliberately.
- **RLS policies must not reference each other.** `challenges` selecting via
  `challenge_results` while `challenge_results` selected via `challenges` is
  infinite recursion (42P17) on any read. A `SECURITY DEFINER` predicate breaks
  the cycle, because a definer function does not re-enter RLS.
- **A read or UPDATE with no matching policy does not raise** — RLS filters the
  rows and the statement succeeds touching nothing. Only INSERT (and UPDATE's
  `WITH CHECK`) raise 42501. So "cannot read" is asserted as a row count of
  zero. `anon` holds table-level SELECT on everything via default privileges;
  what stops it reading `answers` is the absence of an anon policy.
- **`skill_progress.level` can exceed `highest_unlocked_level`.** Any level can
  be opened at any time and doing so does not earn it. A CHECK asserting
  otherwise was added and removed in this phase.
- **Ids for sessions and answers are minted on the client**, by `SyncedStore`,
  so the local mirror and the server hold the _same_ row. Every `SupabaseStore`
  write therefore has a `put*` form taking a complete record, which is also
  what the queue replays and what the merge uses.
- **Transport failure vs rejection** is the axis `SyncedStore` turns on. A
  thrown `TypeError` is `fetch` failing → queue it, fall back to the mirror. A
  `SupabaseStoreError` is the server refusing → rethrow, because retrying
  forever is worse. Queue entries get 5 attempts before being dropped (and
  logged), since a 5xx looks like a rejection but is transient.
- **While anything is queued, reads come from the mirror**, not the server. The
  adaptive window would otherwise get a short count and could unlock a choice
  off the back of answers the server has not seen.
- **`SyncQueue` has its own IndexedDB database.** `LocalStore.clear()` calls
  idb-keyval's `clear()`, which empties the whole default database — a shared
  one would mean "reset my progress" silently discarding unsynced answers.
- **The merge is idempotent via what was actually inserted.** `putAnswers`
  upserts with `ignoreDuplicates` and returns only new rows; those give the
  exact per-item `seen`/`correct` delta. Summing both sides would double-count,
  taking the max would discard a device's practice.
- **Do not `await` a Supabase call inside `onAuthStateChange`.** supabase-js
  holds an internal lock during the callback and an awaited call wanting the
  same lock deadlocks. `AuthProvider` only records the session there.
- The React Compiler lint rule also forbids `setState` in an effect _body_ (not
  just the mount guard). `AuthProvider` tags per-user state with the user id and
  `UsernamePicker` derives availability during render instead.
- **`profiles.username` starts null** and `claim_username()` is the only writer.
  The trigger cannot know what name the user wants, and deriving one from the
  email would publish its local part publicly.
- `?next=` is funnelled through `safeNextPath()`. An auth callback that
  redirects anywhere is a phishing primitive; `//evil.example` passes a naive
  `startsWith('/')` check.

### Chord Flashcards gotchas

- **Self-graded, so never ranked.** `chord-flashcards` is in
  `SELF_GRADED_MODE_IDS`, not `MODE_IDS`; the data layer takes
  `RecordedModeId` (both). Anything iterating "every mode" (Learn, Home skills,
  mixed review) keeps using `MODE_IDS`. The database refuses it on
  `daily_challenges`, `challenges` and any non-`practice` session; Phase 7's
  leaderboard views over `sessions` must filter it themselves — use
  `isRankedMode()`.
- **Migration filenames must match the hosted history's versions.** Applying
  through the Supabase connector records the apply time as the version, not the
  filename's. After applying that way, rename the file to the recorded version
  (`list_migrations`), or `supabase db push` refuses.
- **A new enum value needs its own migration file.** `ALTER TYPE … ADD VALUE`
  can't be used in the transaction that added it, so the constraints naming
  `'chord-flashcards'` live in the next file.
- **Spelling is by letter, not by pitch.** `triadPitchClasses` takes `tonal`'s
  answer only if it passes the letter rule (3rd = 2 letters up, 5th = 4), so
  F° is F–A♭–C♭ and B+ is B–D♯–F𝄪. Octaves follow the pitch: C♭ above F4 is
  `Cb5` (= B4). The Piano lights keys by MIDI and labels them by spelling.
- Score/streak per deck mode and the last mode live in **localStorage**
  (`overtone:chord-flashcards`), not `DataStore`: "Reset score" has to work
  and `answers` is append-only. A session starts lazily on the first grade and
  closes on mode change, leaving the tab, or `pagehide`.
- **Next is held to `~16.4.6`** (16.4.x patches only). 16.4.0 had a known
  vulnerability and stopped builds with a notice.

### Phase 5 gotchas

- **A new mode is a `ModeDefinition` in `lib/modes/registry.ts`**, not a new
  screen. The drill, Learn ladder, Home skills, Practice and mixed review all
  read the registry. Don't switch on mode ids in components — add a field.
- **Multi-part questions** (`Question.parts`: progressions, dictation) record
  one `answers` row _per part_, with the question's time shared evenly. The
  combo counts whole questions; the summary, level test and adaptive window
  count parts. `correctChoiceId` is the part ids joined with spaces.
- `scaleDegrees.ts` keeps its own copy of the ladder rules (and its tests);
  the four newer modes go through `ladder.ts`. A level that carries nothing in
  (chord inversions, minor-key progressions) opens with its starter set even
  when earned.
- **Ranges are hard limits, so ladders bend to them.** Dictation's two-octave
  rung is tonic to two octaves up, not "5 below to two octaves": 29 semitones
  fits no sampled instrument. Progressions pick whichever allowed instrument
  holds the voiced chords and fall back to piano.
- Interval item keys carry direction (`intervals:M6:down`); the _answer_ is
  still `M6`. Summaries group by `itemKey` prefix so `3` in dictation and `3`
  in scale degrees stay apart in mixed review.
- The Piano and Fretboard **stop propagation of Enter/Space** on a focused
  key, so the drill's window-level shortcuts don't also fire. Black keys are
  ~32px wide on a phone (they are >100px tall); every other target is ≥44px. The
  fretboard keeps 44px cells by scrolling sideways inside its own container.
- `touch:` is a custom variant (`(hover: none) and (pointer: coarse)`), not a
  width breakpoint. Shortcut badges and the hint line use `touch:hidden`.
- Chord Flashcards is **not** in the registry, which is what keeps it out of
  mixed review, Learn and Home skills. It still uses the same `Piano`
  (display-only: no `onKeyPress`, labels in the strip under the keys).
- A `next dev` you start in the background can outlive its shell: Next then
  refuses a second dev server in the same folder ("Another next dev server is
  already running", with its PID). Playwright reuses an existing server on
  :3100, so start that one if its own `webServer` keeps hitting the notice.

### Phase 6 gotchas

- **The daily set is a function of the seed and the generator code.** Changing a
  generator, a ladder or `DAILY_INSTRUMENTS` and deploying mid-day changes that
  day's questions for anyone who hasn't finished. Nothing user-specific may
  reach `dailyQuestions()`.
- **The daily rotation exists twice**, in `daily_challenge_spec()` (SQL) and
  `dailySpec()` (TS, used only with no Supabase project). A test compares a year
  of both. Change them together.
- **Daily response times start when the question sounds**, not when it stops as
  in practice. `minimumResponseMs()` is the floor: the drill won't take an answer
  before it and the server rejects one that claims to.
- **Daily and placement never touch levels, the adaptive window or Leitner**
  (`movesProgress` in `drillStore.ts`). They save a session row and no `answers`.
- **`startWith` is the door for any session that isn't one mode's practice or
  test**: mixed review, daily, placement. `nextQuestion` chooses questions as it
  goes; `resume` picks up an interrupted attempt.
- **Streaks are computed, never stored.** `active_days` merges by union, so
  offline and second devices can't overwrite each other. The `streaks` table is
  unused. Days are local `YYYY-MM-DD` strings; only `localDay()` touches a clock.
- **Read the store only once `useAuth().storeReady`.** Before that a component on
  a signed-in page reads the local mirror and never looks again.
- **A new Supabase table is granted to `anon` by default privileges.** Revoke, as
  well as adding policies.
- **`pnpm test` runs the pgTAP file** through a stand-in for the few pgTAP
  functions it uses. If you use another one, add it to `lib/testing/postgres.ts`.
- `public/sw.js` has no `fetch` handler on purpose. Phase 8 replaces it.
- Session length is per mode: `sessionLength` in the registry.

### v1 gotchas (Phases 7 and 8)

- **`lib/ranked` decides every daily and open friend challenge.** Changing it, a
  generator or `FIXED_SET_INSTRUMENTS` changes questions people are halfway
  through. `lib/daily/fingerprint.test.ts` fails when that happens.
- **Wait for `storeReady` before starting anything that saves.** `FeatureGate`
  does. A drill that began a moment early opened its session on this device only,
  and the server refused every answer in it.
- **supabase-js returns network failures, it doesn't throw them.** An error with no
  database code is a dead network. `SupabaseStore.fail()` turns it into a
  `TypeError`, which is what makes `SyncedStore` queue it.
- **Offline with an expired session, Supabase says nobody is signed in.**
  `lib/auth/lastUser.ts` remembers who it was, and `SyncedStore` holds its queue
  until the session renews. That can take a minute after reconnecting.
- **Anything in `?query` is read in the browser** (`useSearchParams`), not by the
  page. The service worker keeps one copy of each page, whatever the query.
- **The service worker is plain JavaScript in `public/sw.js`.** `@serwist/next` says
  itself that it doesn't support Turbopack. A new screen that should open offline
  goes in its `APP_SHELL`. It isn't registered by `next dev`.
- **The browser may refuse sound until a tap** (`sound: 'blocked'` in `drillStore`).
  Playwright's scripts count as a tap, so tests have to fake
  `navigator.userActivation`.
- **A function is open to everyone until revoked**, `private` ones too. A test in
  `social.test.ts` lists the only three a signed-out caller may run.
- **Playwright never reaches the hosted project.** It runs against
  `e2e/support/stand-in.ts`: the real migrations behind just enough of the Supabase
  API. `createAccount` and `signInAs` make signed-in people. Real emails, Google and
  token signatures are not covered. Use `CI=1 pnpm test:e2e` for the production build.
- Don't run `pnpm typecheck` while a build is running: both use `.next/types`.
- A new table or a new `overtone` storage key fails `lib/legal/data.test.ts` until
  the privacy policy covers it.

## Phase status

- [x] **Phase 1 — Foundation.** Scaffold, design tokens, base UI, app shell, Home
      screen, placeholder tabs, CI.
- [x] **Phase 2 — Sound and music-theory engine.** `AudioEngine` + `ToneAudioEngine`,
      `tonal` theory helpers, cadence builder, seeded RNG, generator contract,
      `/dev/sound` page.
- [x] **Phase 3 — The core scale-degree drill.** First point the app is actually
      usable: generator, learning engine (adaptive choices, Leitner, level tests),
      drill screen, feedback, session summary, Listen mode, Learn tab, `LocalStore`.
- [x] **Phase 4 — Accounts and synced progress.** Six migrations covering all
      eleven tables with RLS, proved two ways (pgTAP + a two-user run through
      PostgREST); magic-link and Google auth on `@supabase/ssr` with a username
      gate and a DB trigger for the profile row; `SupabaseStore` behind the same
      `DataStore` interface, wrapped by `SyncedStore` (local mirror + offline
      queue); an idempotent local→account merge; `can(user, feature)`; and a
      real Settings page.
- [x] **Chord Flashcards tab** (added outside the phase plan, 2026-11-29). Self-graded
      triad flashcards, 7 deck modes, SVG `Piano` answer panel, "Hear it", per-mode
      score/streak, recorded as `chord-flashcards` practice sessions, kept off
      every competitive surface. First Playwright spec.
- [x] **Phase 5 — Other modes + instruments.** Intervals (6 rungs), chords (5),
      progressions (6, four slots scored per slot), melodic dictation (4) — all
      through one generic drill fed by a mode registry. The flashcards' Piano
      became playable (tap, roving-focus keyboard, label modes) and a Fretboard
      was added; scale degrees and dictation can be answered on either. Dark-mode
      piano fixed with `key-*` tokens; shortcut hints hidden on touch. Mixed
      review across every started mode. Learn, Home and Practice cover all five.
- [x] **Phase 6 — Placement test, daily challenge, streaks.** Onboarding, adaptive
      placement, server-scored daily challenge, streaks with freezes, push
      reminders. Code complete; see `TODO.md` for the hosted setup it needs.
- [x] **Phase 7 — Friend challenges, friends, leaderboards.** Fixed sets shared with
      the daily, played by the creator first and graded on the server; friends,
      blocks and reports through database functions; three leaderboards; privacy.
- [x] **Phase 8 — Stats, MIDI, offline, desktop, launch prep.** Code complete on the
      `v1` branch. What's left is the owner's: `docs/DEPLOY.md`.

Later ideas: `docs/NEXT.md`.
