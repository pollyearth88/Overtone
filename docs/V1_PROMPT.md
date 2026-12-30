Finish Overtone v1 in this session: the security upgrade, then Phase 7 (challenges, friends, leaderboards) and Phase 8 (stats, MIDI, offline, desktop, launch prep).

Read CLAUDE.md, PLAN.md, TODO.md, docs/SPEC.md, docs/DESIGN.md and supabase/README.md on the phase-6 branch first. Where this prompt and the spec disagree, follow this prompt.

HOW TO WORK
- Work through every part without stopping for approval. If something is ambiguous, choose the simplest option that fits the existing code and record it in PLAN.md. If a part is truly blocked, log why, skip it and keep going.
- First save this whole prompt as docs/V1_PROMPT.md on the v1 branch. Keep a checklist in docs/V1_PROGRESS.md, updated after every numbered item, so a new session can resume from it.
- After each item: run lint, format check, typecheck and tests, fix failures, commit, push. Never skip, delete or weaken a test to get it passing.
- Reuse the drill screen, mode registry, seeded generators, DataStore, SyncedStore, daily scoring and design tokens. No second drill system, no hard-coded colors, no unneeded dependencies.
- Do NOT apply migrations to the hosted Supabase project, change Vercel or Supabase settings, or merge the v1 branch to main. I do those at the end. Test the database with the in-process Postgres setup that already exists.
- Never put secrets in client code, git or your replies.

USING SUBAGENTS
- Use subagents wherever they save time or give a fresh pair of eyes. You are the lead: you own the plan, shared code, merging, V1_PROGRESS.md and the final quality.
- Do these yourself, in order, not in parallel: all of Part 0, every database migration, the shared challenge and scoring code (Part 1, items 1 to 3), and changes to shared files such as the drill store, mode registry, AppShell, global styles and package.json.
- Once the shared code is committed, run independent items in parallel, at most 3 building at once, each in its own git worktree and branch off v1. Good groups:
  - Part 1: friends and privacy screens; leaderboard screens; challenge screens.
  - Part 2: Stats tab; MIDI; About, privacy and terms pages.
  - Do offline, desktop layout and the polish pass after those are merged, since they touch every screen.
- Give each builder the exact item text, the files it may change, the files it must not touch, the project rules above and how to prove it works. Subagents don't push, don't touch the hosted project and don't start their own subagents.
- Merge one branch at a time into v1. Read the diff yourself and rerun every check after each merge. Don't take "done" from a subagent without checking it.
- Use read-only subagents for exploring the code, and separate reviewers who didn't write the code.
- If parallel work causes conflicts or flaky tests, go back to one at a time.

SETUP ALREADY DONE
- All six Vercel environment variables, both Vault secrets, the auth URL settings and the Magic Link email template are set. I was also told to change the "Confirm sign up" template to the same email with type=email, so add that to supabase/README.md and remind me to check it.
- All four Phase 6 migrations are applied to the hosted project, so 12 are live. They went in through the connector, so the hosted versions differ from the filenames. On v1, before adding new migrations, rename the files to match and update any references:
  20261230000100_daily_challenge_server -> 20261230210543_daily_challenge_server
  20261230000200_active_days -> 20261230210548_active_days
  20261230000300_push_reminders -> 20261230210601_push_reminders
  20261230000400_schedules -> 20261230210608_schedules
  The SQL is the same apart from some comments. Do not run these four again. New migrations need later timestamps.

PART 0: SECURITY AND BRANCHES
1. On main, upgrade next and eslint-config-next to the latest stable 16.4.x (at least 16.4.6, no canary). Run all checks, run the production build twice, and run pnpm audit. If clean, commit and push to main so the live site is patched. This is the only change you may push to main.
2. Create branch v1 from phase-6 and merge main into it. Everything below happens on v1.
3. If the build no longer stops on the security notice, remove that gotcha from CLAUDE.md and add Playwright to CI.

PART 1: PHASE 7, SOCIAL (all of it requires sign-in and a username)
1. Close these gaps first, in new migrations:
   - Clients can currently insert and update challenges, including creator_score, and insert challenge_results. Make both server-write only, like daily_results.
   - Either side can currently update a friendship, so a requester could accept their own request. Only the recipient may accept. Do requests, accepts and removals through database functions.
   - Revoke default anon grants on anything new.
2. Challenge questions: a practice session can't be replayed for a friend because its questions adapt to the player. So "Challenge a friend" starts a fresh fixed set: pick mode and level (prefilled from the session just finished), 10 questions, random seed, the fixed instrument list, nothing user-specific. Generalize dailyQuestions and scoreDaily to serve both, with daily behavior unchanged.
3. Creating: the creator plays first. The server creates the challenge with its seed, then grades the submitted answers with the shared scoring code. The share link only appears once the creator's score is saved. Use the native share sheet, with copy link as the fallback.
4. Playing: /challenge/[id] shows the sender's username, mode, level, score to beat and time left. Signed-out visitors sign in, pick a username if needed, and land back on the challenge. One attempt per person, enforced by the database. A refresh resumes the attempt and never gives a second one. Several friends can play the same link. Challenges expire after 7 days.
5. Results: both players side by side with score, accuracy and median time, a clear win, loss or tie, and a Rematch button that makes a new challenge with a new seed, same mode and level.
6. Friends: add by exact username, or from a challenge result. Pending, accept, decline, remove and block. Blocking removes the friendship and stops requests and challenges both ways. Limit requests to 20 a day per user.
7. Play tab: daily challenge, then challenges grouped as Your turn, Waiting and Finished, then friends, then leaderboards. Connect the Home friend challenge row to real data, hide it when empty, and delete src/lib/mock.
8. Leaderboards, from daily_results only: Today (UTC day), This week (sum of daily scores, Monday to Sunday UTC), All time (sum of daily scores). Each has Everyone and Friends filters, 50 per page, ties share a rank, and my own rank is always shown. Return only username, score, rank and whether the row is me. Never return user ids or emails.
9. Privacy: a Settings switch to hide from the Everyone boards, a Report button on usernames that saves to a table only the server can read, and a profanity check inside claim_username.
10. Tests: tampered scores, second attempts, expired challenges, self-accepted friend requests, blocked users, hidden users, ties, pagination, and one user trying to read another's answers.

PART 2: PHASE 8, FINISH THE APP
1. Stats tab: accuracy and median answer time per mode (30 days, 90 days, all), a 12-week activity heatmap from active_days, streak history, and the 5 weakest items per mode with what each gets confused with where the data has it. "Practice these" starts a session of just those items. Works signed out from local data. Charts are SVG with design tokens, readable in both themes, with a text alternative. Give new users a helpful empty state.
2. MIDI: src/lib/midi, a device picker in Settings, hot-plug support, and a "play a note to test" check. MIDI answers scale degrees and dictation in any octave through the same input path as the on-screen piano. Hide it all where Web MIDI doesn't exist, and only ask permission when the user turns it on.
3. Offline: replace public/sw.js with a service worker that keeps the push reminder code working. Check that @serwist/next supports our Next version and bundler first; if not, use the simplest approach that works. Cache the app shell, and instrument samples once used. Never cache auth, API or Supabase responses. Offline practice works and syncs later; daily, challenges and leaderboards show a clear offline message. When a new version is ready, offer a refresh, never mid-drill.
4. Desktop: from 1024px wide, two columns with side navigation. Drill on the left, instrument or session stats on the right. Phone layout stays as it is.
5. Fix from TODO.md: black piano keys too narrow on phones (at least 44px of touch area), and the level progress bar that sticks at 70% should say "Pass the level test to finish".
6. Polish every screen: loading, empty and error states, error boundaries, a sound-loading indicator, a "sound failed, try again" state, optional haptics, reduced motion, focus order and screen-reader labels. Check every screen at 390px and 1280px in light and dark with Playwright screenshots, look at them, and fix what looks wrong.
7. About page (sample credits from docs/CREDITS.md), privacy policy (exactly what is stored, who processes it, how to delete it) and terms. Write them from what the code really does, use [CONTACT EMAIL] as a placeholder, and mark them as drafts for me to review.
8. Page titles, descriptions, a social share image using our wordmark, a 404 page, security headers, and noindex on /dev routes. Delete /dev from the production build if nothing needs it.
9. Lighthouse on production builds of Home and a drill: aim for 90+ in performance, accessibility and best practices. Report the real numbers.
10. Playwright flows: first launch, skip placement, finish a session; placement test; daily challenge; create and answer a challenge as two users; offline practice; stats after a session. If a flow needs a real signed-in account, test it against a stand-in and say so plainly.

PART 3: CHECK THE WORK
1. Run three fresh reviewer subagents in parallel over the full v1 diff, each read-only and given this prompt:
   - Security: database access rules, score tampering, leaked secrets, exposed user data.
   - Completeness: every numbered item above, marked done, partial or missing, with the file that proves it.
   - User experience: broken flows, confusing screens, phone and desktop layout, accessibility.
   Confirm each finding yourself, fix the real ones, and rerun the affected checks.
2. Confirm all migrations run in order on an empty database, and that the new ones run on top of the 12 already live.
3. Run every check once more, plus pnpm audit. Confirm CI is green on v1, and remove leftover worktrees and helper branches.
4. Update CLAUDE.md, PLAN.md, TODO.md and supabase/README.md. Write docs/DEPLOY.md, and docs/NEXT.md for later ideas (mic singing, more instruments, App Store wrap, paid tier).

WHEN DONE, tell me:
- What works, and separately what you could not verify.
- Every decision you made that I might want to change.
- One launch checklist in exact order with only what's left: new migrations, any new settings, then merging v1 to main. For each step, where to click or what to run, and how to tell it worked.
- A 15-minute test script for me, with a phone and two accounts.
Then stop.
