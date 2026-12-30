# Plan

The full architecture and roadmap live in **[docs/SPEC.md](./docs/SPEC.md)** —
this file only tracks where we are and what is still unresolved. Don't duplicate
the spec here.

## Goal

An ear-training app anyone can use, whose core is functional (scale-degree)
training. Honest progress tracking, a shared daily challenge, async head-to-head.
Web first on Vercel; the same build wraps for iOS/Android later.

## Architecture in one line

Next.js App Router + Tailwind tokens for the UI; three swappable interfaces
underneath — `AudioEngine`, question `Generator`s, and `DataStore` — so audio,
music logic and persistence can each change without a rewrite.

## Current phase

**v1 is code complete on the `v1` branch.** What's left is the owner's: apply four
migrations, fill in the legal placeholders, merge. The order is in
`docs/DEPLOY.md`, the work is logged in `docs/V1_PROGRESS.md`, and later ideas are
in `docs/NEXT.md`.

### Before that

**Phase 5 — Other modes + instruments: complete.** All five ear-training
modes run through one drill: intervals, chords, progressions and melodic
dictation joined scale degrees as `ModeDefinition`s in a registry, and the
drill, Learn, Home, Practice and mixed review all read that registry. The
Chord Flashcards piano became a playable input with label modes, a fretboard
was added, and scale degrees and dictation can be answered on either.

## Decisions made in Phase 1

- **Tailwind v4 with one token set.** Light values in `@theme`, dark re-bound
  under `[data-theme="dark"]`. No `dark:` variants in components.
- **`accent-strong` added to the palette.** The spec's `accent` fails 4.5:1
  behind white text (4.10:1); `#A65B44` fixes it at 4.88:1. See `docs/DESIGN.md`.
- **TypeScript pinned to 5.9.3**, because typescript-eslint rejects TS 7.
- **Four tabs only** (Learn, Practice, Play, Stats), per the spec. Home is `/`,
  reached via the wordmark; Settings via the avatar.
- **Contrast is enforced in CI** (`pnpm contrast`), not left to review.

## Decisions made in Phase 2

- **The cadence does not rotate instruments.** A voiced I–IV–V–I spans about two
  octaves; no single-octave sample set holds that, so the key reference always
  plays on piano and only the question rotates. This is also what printed
  functional-ear-training material does, and it keeps the reference timbrally
  constant so only the question's colour changes.
- **Minor cadences use a major V** (`i–iv–V–i`). Natural minor's own `v` leaves
  the key ambiguous; the raised third is what makes the ear commit.
- **Instruments declare a `range` narrower than their samples could stretch to**,
  and generation refuses to place a note outside it. Past ~3 semitones of
  pitch-shift the timbre changes audibly, which in an ear trainer is a cue the
  user could learn _instead of_ the pitch.
- **Voice leading is computed, not tabulated.** `voicing.ts` keeps upper voices
  in a fixed octave window and picks the inversion that moves least. That
  reproduces the textbook I–IV–V–I without special cases, and generalises to the
  Phase 5 progression mode for free.
- **`tonal` pinned to 6.4.3** plus three transitive `overrides` — the 6.5.0
  releases are unresolvable by any bundler. See the gotcha in `CLAUDE.md`.
- **Samples are manifest-driven.** `instruments.ts` is the source of truth for
  both the downloader and the `Sampler` URLs, and a test fails if a declared
  sample is missing from disk — a missing file would otherwise be a silent 404
  and an instrument that never loads.

## Decisions made in Phase 3

- **The learning engine is pure and separate from the session.** `lib/learning`
  holds one file per rule (`adaptive`, `leitner`, `mastery`) plus `progress` to
  compose them; `lib/session/drillStore` sequences a session but decides nothing
  about progression. That split is why the rules are cheap to test.
- **`LocalStore` mirrors the spec's Postgres tables field for field**, ISO
  strings and all, so Phase 4's `SupabaseStore` is a transport change rather
  than a data-model change.
- **Allowed instruments are a preference, not a constraint.** Restricting the
  drill to the flute and opening the two-octave level is unsatisfiable, so
  `rollVoicing` substitutes a wider instrument instead of throwing.
- **A level test never costs anything.** Failing changes nothing — no demotion,
  no lost choices. A bad test is information, and it can be retaken.
- **Moving level resets earned choices** to the starting two, because the answer
  set is genuinely different: earning all seven major degrees says nothing about
  readiness for all twelve chromatic ones.
- **Level 8 keeps `reference` populated** and flags `autoPlayReference: false`.
  The level withholds the cadence from automatic playback, not from a user who
  presses Replay.
- **The drill runs in a `FocusLayer`** that covers the tab bar, rather than
  restructuring Phase 1's root layout into route groups. Revisit in Phase 8.

## Decisions made in Phase 4

- **The app works with no Supabase project at all.** `isSupabaseConfigured()`
  gates every entry point, and everything falls back to `LocalStore`. Phase 3
  shipped a fully usable app without accounts, CI builds without secrets, and a
  contributor cloning the repo should get a running app before they get an
  account. Making the env vars required would have traded all of that for a few
  saved null checks.
- **`SyncedStore` wraps rather than replaces.** A signed-in user gets Supabase
  with `LocalStore` as a write-through mirror, not Supabase alone. That is what
  makes offline practice work for a signed-in user, which is the normal case on
  a train — and it means the fallback path is exercised constantly rather than
  only in a disaster.
- **Transport failure and rejection are different things.** A thrown `TypeError`
  from `fetch` means _try later_, so the write queues. A `PostgrestError` means
  the server refused, and queueing it would mean retrying a doomed write
  forever. Everything in `SyncedStore` turns on that distinction. Queue entries
  still get five attempts before being dropped, because a 5xx is shaped like a
  rejection but is transient.
- **Ids are minted on the client.** `SyncedStore` generates the uuid and
  timestamp for a session or answer, and both stores are handed the _same_
  record. Letting each store default its own id would make the mirror hold
  different rows than the server, and queue replay would duplicate instead of
  conflicting.
- **The merge is idempotent through what was actually inserted**, not through a
  marker. `putAnswers` upserts with `ignoreDuplicates` and returns only the new
  rows, which gives the exact per-item `seen`/`correct` delta. Summing both
  sides would double-count shared answers; taking the maximum would throw away
  a device's practice. The localStorage marker only stops the app asking twice.
- **The merge is offered, never automatic.** Signing in to an established
  account on a friend's phone must not fold that phone's practice into your
  history, and there is no undo. Declining deletes nothing — the local records
  stay as the offline mirror.
- **`can()` is a real implementation that happens to return true.**
  `FEATURE_PLAN` is a complete table of every gateable feature, all mapped to
  `free`, and the gates are already at the entry points. A `return true` stub
  would have left the call sites to be found and the blocked state to be
  designed on the day there is a paid tier and pressure to ship it.
- **Usernames are claimed through an RPC, not an UPDATE.** A UNIQUE violation
  through PostgREST is a raw constraint error, and turning it into "that
  username is taken" would mean pattern-matching the message.
  `claim_username()` also refuses to rename an account that already has one,
  which no UPDATE policy could express.
- **"Readable by anyone with the id" is an RPC, not a policy.** RLS sees the
  row, not how the caller came by its id, so the nearest policy —
  `USING (true)` — would also let any signed-in user enumerate `challenges` and
  learn who challenged whom. `challenge_by_id()` is an exact-id lookup returning
  a fixed set of non-sensitive columns.
- **`answers` is append-only.** No UPDATE policy at all, not even for its owner.
  The weakest-items analysis and Phase 6's server-side scoring both read it as a
  record of what happened.
- **TanStack Query is still not installed**, though the spec's stack names it.
  Phase 4's server data is all behind `DataStore`, which has its own cache (the
  mirror), its own invalidation (the queue) and its own offline story; and auth
  is a subscription, not a query. A second cache with nothing to cache would be
  pure surface area. It is deferred to Phase 8's stats screens, where charts
  over date ranges are the shape Query is actually good at.

## Decisions made for the Chord Flashcards tab (2026-11-29)

Added on request between Phase 4 and Phase 5; not part of the spec's roadmap.

- **A fifth tab, against the spec's "four tabs only".** Asked for explicitly.
  The visible label is "Flashcards" (the full name doesn't fit a fifth of
  390px); the accessible name is "Chord Flashcards".
- **Self-graded modes are a separate list, not new `MODE_IDS`.** Everything
  that iterates `MODE_IDS` means "an ear-training mode with a generator and a
  ladder". The data layer takes `RecordedModeId` instead, which is both.
- **Kept off competition in the database, not just the UI.** CHECK constraints
  on `daily_challenges`, `challenges` and `sessions.kind`. Leaderboards don't
  exist yet; the constraint can't reach a future view, so it is a documented
  rule (`isRankedMode`) for Phase 7.
- **The Piano was built here, not in Phase 5.** It is general (from, octaves,
  highlights with labels) so Phase 5 extends it with tap-to-play and label
  modes rather than replacing it.
- **Score is local, history is in `DataStore`.** "Reset score" can't be built on
  append-only answers, so the running tally is a preference-like value in
  localStorage and the answers/sessions are the record.
- **A missed card's later copy is removed before reinserting**, so it returns
  exactly once, where promised, and never next to itself. If it was the last
  card of a pass, the next pass is shuffled in first so "3 cards later" still
  holds rather than "immediately".
- **Feature id `chord-flashcards`, mode id `chord-flashcards`** — as asked,
  though existing ids are `mode:camelCase` / `camelCase`.

## Decisions made in Phase 5

- **A registry, not a drill per mode.** Each mode is a `ModeDefinition`
  (generator, ladder, how an answer reads, shortcut scheme, reference button,
  whether an instrument can answer). The generic `Drill` lays those out. The
  spec asked for exactly this ("each mode just supplies its generator, answer
  layout and feedback text"), and it is also why mixed review was cheap: it
  is the same `DrillBody` fed a different question list.
- **Multi-part answers are scored per part.** A progression's four chords and
  a melody's notes are each one `answers` row with its own `itemKey`, so
  spaced review learns "your `vi` is weak", not "pattern 7 is weak". The
  question still counts once for the combo.
- **The last progression rung is split in two** — minor keys (5), borrowed
  chords (6). Asked together they would share one grid of fourteen numerals,
  half of which could never be right in the key being played.
- **Chord inversions are their own question** ("which inversion?"), on major
  and minor triads only. Quality × inversion would be 12+ buttons for a skill
  that is really about the bass note.
- **Dictation grades degrees, not rhythm.** The rhythm rung makes the melody
  harder to hear; entering durations would need a different input entirely.
  Two-octave dictation is tonic to two octaves up, because a fifth below on
  top of that is wider than any sampled instrument.
- **Instrument input answers by pitch class.** A piano key or fret maps to a
  degree through the question's key; octave is not graded, the same call scale
  degrees makes on its two-octave rung. The piano is one octave (C4–B4) so the
  white keys are ~51px on a phone; the fretboard keeps 44px cells and scrolls.
- **Labels and input are settings.** `instrumentLabels` (degrees, solfège,
  note names, nothing) and `answerInput` (buttons, piano, fretboard) live in
  `UserSettings`, so they sync with the profile like the other drill
  preferences. The input is picked in the drill; labels in Settings.
- **The piano was extended, not replaced.** Display-only use (no
  `onKeyPress`) renders exactly what the flashcards had, plus the `key-*`
  tokens that fix dark mode.
- **Mixed review takes modes you've started**, or all five at level 1 if you
  have started none, so the button is never a dead end. It leans on due items
  at 0.9 rather than practice's 0.6 — bringing them back is its whole job.

## Decisions made in Phase 6

- **Scoring runs in a Next.js route, not an Edge Function.** The spec names Edge
  Functions, but grading means regenerating the questions, and a route imports the
  same generators the drill uses. An Edge Function would need a second copy.
- **The first request can create the day's challenge.** `ensure_daily_challenge()`
  takes no arguments, so it is safe to expose, and a missed job costs nothing.
- **The seed has a random part.** "Seeded from the date" alone would let anyone
  with the code work out every future challenge. On the day itself the browser has
  to know the seed to play the sounds, so a determined cheat can still find the
  answers. What the server guarantees is that a score matches its answers.
- **Speed pays only on fully right questions**, 70/30 with accuracy, so guessing
  fast never beats listening.
- **Streaks come from a set of days** rather than the spec's stored counters.
- **Only practice sessions and the daily count toward a streak**, as asked. Level
  tests, placement and flashcards don't.
- **Placement asks 3 progressions and 3 melodies, not 5**, to stay near three
  minutes, and has a "Not sure" button so guesses don't inflate the result.
- **Reminders need an account**, because the server has to know where to send them.

## Decisions made in Phases 7 and 8

Social:

- **The creator's attempt is a `challenge_results` row like everyone else's**, so one
  primary key enforces one attempt for all of them.
- **Challenge scores don't reach leaderboards.** People choose what to challenge each
  other with, so the scores aren't comparable.
- **A challenge can be sent straight to a friend or a past opponent**, not a stranger.
  Opening a link while signed in also puts it under "Your turn".
- **The seven days start when the creator's score is saved**, with an hour's grace for
  an attempt under way, like the daily.
- **Friend challenges don't count toward a streak**, or anyone could make one any time.
- **At most 50 new challenges and 20 reports a day**, beside the 20 friend requests
  asked for. Requests are counted apart from friendships, so cancelling one doesn't
  give it back.
- **Blocking hides unfinished and finished challenges between the two people.** A
  blocked person is told only that something "isn't available".
- **Hidden people still see their own rank**, and friends still see them.
  `daily_standing` skips them too, so the two screens agree.
- **The username check is two short word lists**, one matched anywhere and one only as
  a whole word, so that Akshita, Dickson and "sextet" get through.
- **Users can no longer change their own `plan` or `username` directly.** They could
  before; nobody had asked for that to be closed, but the username check depended on it.
- **Rows written by hand under the old rules are closed, not deleted**, when the
  migrations run: old challenges lose their score, old "accepted" friendships go back
  to requests, and any `pro` plan goes back to `free`. No released screen ever wrote
  any of these.
- **Official-sounding usernames** (admin, support, overtone…) are refused too.
- **Signing in by email returns to where you were** through a cookie. In a different
  browser it lands on Home.

Everything else:

- **A hand-written service worker.** `@serwist/next` doesn't support Turbopack, and the
  package that does is experimental and brings a compiler.
- **Offline drills use only instruments already saved on the device.**
- **Sounds load in the order questions need them**, not all five instruments at once.
- **"Practice these" filters a generator's output** rather than teaching generators a
  new trick, because changing them changes the daily. In progressions and dictation
  every question contains a chosen item, since none could be made only of them.
- **A level that opens with every answer starts its bar at zero** and fills with
  practice to 70%, then asks for the test.
- **MIDI settings stay on the device**, and notes under 80 ms apart count as one.
- **`/dev/sound` exists only in `pnpm dev`** now. Listen on a phone over the wifi.
- **Inline scripts are allowed by the security policy**, because Next needs them on
  prerendered pages. Scripts from other sites are not.
- **Lighthouse's LCP** is why a drill shows its question before it can be answered.

## Open questions

- An emailed sign-in link signs in whoever opens it. Someone could send you _their_
  link, and your practice would go to their account. Asking for a tap on the landing
  page would stop that, and stop mail scanners using links up, at the cost of a step
  for everyone. Left as it is for v1.

- The dark palette is the spec's untested proposal. Now that it runs, does it
  need tuning? (Spec invites this.)
- The A3 mockup was described in prose, not supplied as an image — the Home
  screen is built from that description. Worth a visual diff against the real
  mockup before Phase 3 locks the drill layout.
- The audio engine has been verified by test and by eye, **but not yet by ear**.
  The per-instrument `gainDb` trims and the cadence tempo are first guesses;
  `/dev/sound` is there to correct them.
- The merge's progress rule picks the record that is "further along" as a set.
  For two devices used in parallel at different levels that is defensible but
  arbitrary; nobody has had two devices yet to say whether it feels right.
- `SyncedStore` reads the mirror while anything is queued, which is correct for
  the adaptive window but means a second device's progress is invisible until
  the queue drains. Fine at one answer of lag; worth revisiting if the queue
  ever sits deep.
- Row-level security is proved, but the Google OAuth provider and the magic-link
  email template are dashboard settings — neither is exercised by any automated
  test. Phase 8's Playwright run is the first thing that could cover them.

- Listen mode exists only for scale degrees. The spec's "every mode follows
  the same loop" includes it; intervals and chords would be easy, progressions
  and dictation need a labelled-in-time display. Not asked for by Prompt 5.
- Rhythm in dictation is heard, not graded. If rhythm dictation matters, it
  needs its own input (tap the rhythm) — probably a v2 idea.

Resolved in Phase 2: the sample-set licence review (all CC BY 3.0 via
tonejs-instruments — see `docs/CREDITS.md`, which also records why Salamander
was considered and not used).
