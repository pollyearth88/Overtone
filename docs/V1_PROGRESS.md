# v1 progress

The work is described in [V1_PROMPT.md](./V1_PROMPT.md). To resume: check out
`v1`, read the prompt, then continue from the first unchecked item.

## Part 0: security and branches

- [x] 1. Next.js 16.4.6 on main, audit clean, pushed (`bd467e6`)
- [x] 2. `v1` created from `phase-6`, main merged in, migrations renamed
- [x] 3. Security-notice gotcha removed, Playwright in CI

## Part 1: social

- [x] 1. Close the write gaps
- [x] 2. Fixed question sets shared by daily and challenges
- [x] 3. Creating a challenge
- [x] 4. Playing a challenge
- [x] 5. Results and rematch
- [x] 6. Friends
- [x] 7. Play tab and Home row on real data
- [x] 8. Leaderboards
- [x] 9. Privacy
- [x] 10. Tests

## Part 2: finish the app

- [x] 1. Stats tab
- [x] 2. MIDI
- [x] 3. Offline
- [x] 4. Desktop layout
- [x] 5. Black keys and the 70% bar
- [x] 6. Polish pass
- [x] 7. About, privacy, terms
- [x] 8. Metadata, share image, 404, headers
- [x] 9. Lighthouse
- [x] 10. Playwright flows

## Part 3: check the work

- [x] 1. Three reviews, findings confirmed and fixed
- [x] 2. Migrations on an empty database and on top of the live 12
- [x] 3. Final checks, CI green, worktrees removed
- [x] 4. Docs

## Final measurements

December 30, 2026, on the finished code. CI green, `pnpm audit` clean.

Lighthouse performance. Accessibility and best practices were 100 on every run.

| Page  | Mobile | Desktop |
| ----- | -----: | ------: |
| Home  |    100 |      99 |
| Drill |     83 |      98 |

The mobile drill is **below the 90 target** in Lighthouse's default mode, which
estimates a slow phone. With the slowdown really applied (`--throttling-method=devtools`)
it scores 91. What's left is mostly the audio library starting up.

Known and left: an emailed sign-in link signs in whoever opens it (`PLAN.md`, open
questions); a few buttons on Learn are still two Tab stops; lock icons sit close to
"III" and "VII" at 320px.
