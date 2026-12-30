# Supabase

Everything the database side of Overtone needs: migrations, row-level security,
the local stack, and the dashboard settings that cannot be expressed as SQL.

The hosted project is **`qgvssjtqlgrkwzqtxxdi`** (`Overtone`, us-west-1).

## Commands

```bash
pnpm db:link                 # one-off: supabase link --project-ref qgvssjtqlgrkwzqtxxdi
pnpm db:push                 # apply pending migrations to the linked project
pnpm db:reset                # rebuild the LOCAL database from migrations + seed.sql
pnpm db:start / db:stop      # the local stack (needs Docker)
pnpm db:test                 # pgTAP tests in supabase/tests (needs the local stack)
pnpm db:lint                 # supabase db lint --level warning
pnpm db:types                # regenerate src/lib/supabase/database.types.ts
pnpm rls:check               # end-to-end RLS proof against the linked project
```

`supabase` is a devDependency, so each of these runs the pinned CLI — there is
nothing to install globally.

## Migrations

| File                                                  | What it does                                                                                        |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `20261014033647_initial_schema.sql`                   | Enums, all eleven tables, indexes                                                                   |
| `20261014033704_profiles_trigger_and_rpcs.sql`        | `handle_new_user`, username claim, `delete_account`, `challenge_by_id`                              |
| `20261014033725_rls_policies.sql`                     | RLS on every table                                                                                  |
| `20261014033836_harden_function_grants.sql`           | Closes grants the previous one missed; two FK indexes                                               |
| `20261014034101_fix_challenge_policy_recursion.sql`   | Breaks the `challenges` ↔ `challenge_results` policy cycle                                          |
| `20261014035430_drop_level_within_unlocked_check.sql` | Removes a CHECK that was wrong                                                                      |
| `20261130051852_chord_flashcards_mode.sql`            | Adds `chord-flashcards` to `mode_id` (alone: a new enum value can't be used in its own transaction) |
| `20261130051854_chord_flashcards_practice_only.sql`   | Keeps the self-graded mode off daily challenges, friend challenges and non-practice sessions        |
| `20261230210543_daily_challenge_server.sql`           | `ensure_daily_challenge`, `daily_standing`; only the server writes `daily_results`                  |
| `20261230210548_active_days.sql`                      | The days a user practised, which streaks are computed from                                          |
| `20261230210601_push_reminders.sql`                   | Push subscriptions, `save_push_subscription`, `claim_due_reminders`                                 |
| `20261230210608_schedules.sql`                        | `pg_cron` jobs: daily challenge at 00:00 UTC, reminders hourly                                      |
| `20261230220000_social_server_writes.sql`             | Closes client writes to challenges, results, friendships and most of `profiles`; friends and blocks |
| `20261230220100_challenges.sql`                       | `create_challenge`, `record_challenge_result` (server only), invites, the link and list reads       |
| `20261230220200_leaderboards.sql`                     | `leaderboard`, `leaderboard_me`; `daily_standing` leaves hidden people out                          |
| `20261230220300_reports_and_usernames.sql`            | `reports`, and the word check inside `claim_username`                                               |

The last four are v1's and are **not on the hosted project yet**. `docs/DEPLOY.md`
has the order. `src/lib/server/migrations.test.ts` applies them on top of the
other twelve with data already in place.

Filenames carry the version the hosted project recorded when each was applied
(they were applied through the Supabase connector, which stamps the apply time),
so `supabase db push` sees local and remote agree.

The three before the flashcard pair are corrective, and each one explains the mistake in its header.
They are kept as separate migrations rather than folded into the originals
because applied history is append-only — and because all three were real bugs
worth being able to find again:

1. **`revoke … from public` is not enough on Supabase.** A stock project ships
   `alter default privileges … grant execute on functions to anon,
authenticated, service_role`, so a new function arrives with four grants and
   revoking PUBLIC removes one. **Rule: revoke from `public, anon,
authenticated`, then grant back only what is needed.**
2. **RLS policies must not reference each other.** `challenges` selected via
   `challenge_results` and vice versa, which Postgres detects as infinite
   recursion (42P17) on any read. The fix is a `SECURITY DEFINER` predicate
   function on one side of each direction, because a definer function does not
   re-enter RLS.
3. **`level` can exceed `highest_unlocked_level`.** The spec lets any level be
   opened at any time, and doing so does not earn it. A CHECK asserting
   otherwise would have rejected the first write after anyone explored ahead.

## Row-level security

Enabled on every table. The rule is _own rows only_, with two deliberate
exceptions:

- **`daily_challenges`** is world-readable — the same shared question set for
  everyone, and signed-out visitors may play it. It has no write policy at all;
  rows come only from `ensure_daily_challenge()`, which takes no arguments.
- **`challenges`** is readable by its participants through RLS, and by anyone
  holding the link through `challenge_by_id(uuid)`. "Readable by anyone with the
  id" cannot be an RLS policy — a policy sees the row, not how the caller came
  by its id, so `USING (true)` would also let any signed-in user enumerate the
  table and learn who challenged whom. The RPC is an exact-id lookup returning a
  fixed set of non-sensitive columns.

`answers` and `daily_results` have **no UPDATE policy**, and `answers` has no
way to be rewritten even by its owner. An answer is a record of something that
happened; the weakest-items analysis and any future server-side scoring would be
worthless if it could be edited.

**Tables no client can touch at all:** `blocks`, `challenge_invites`,
`friend_request_counts` and `reports`. Only functions read or write them. A direct
read of `blocks` would tell someone who had blocked them.

**Friendships change only through functions**, which know who is asking: only the
person who was asked can accept. **`challenges` and `challenge_results` are written
only by the server**, and `challenge_results.answers` isn't readable by anyone else.
On `profiles` a user may update `settings`, `display_name` and
`hide_from_leaderboards`, and not `plan` or `username`.

People are usernames in every function that shows somebody to somebody else. None
returns a user id, an email or a display name.

`daily_results` has no client write policy or grant at all. `/api/daily/submit`
grades an attempt and inserts it with the service-role key.

### Two proofs it works

Both test the same thing from different angles, and both are worth keeping.
`pnpm test` also runs the first one, in an in-process Postgres (PGlite) with
every migration applied, so it needs neither Docker nor the hosted project. See
`src/lib/testing/postgres.ts`.

**`supabase/tests/rls_isolation_test.sql`** — pgTAP, run with `pnpm db:test`
against the local stack. Checks the policies from inside Postgres with
`set role`, and needs no credentials. It covers delete-account cascades, which
the other one can only check after the fact.

**`scripts/check-rls.mjs`** — run with `pnpm rls:check` against the linked
project. Creates two real users, signs each in, and goes over HTTPS through
PostgREST with real JWTs. This is the one that tests what the app actually does:
the grants, the role claim in the token, and the policies as PostgREST applies
them. A mistake in any of those three would let it fail while the SQL test
passed. It deletes both users afterwards, including on failure.

It needs the **service-role key**, because creating a pre-confirmed user is an
admin operation. Put it in `.env.supabase.local` (gitignored), never in
`.env.local`:

```
SUPABASE_SERVICE_ROLE_KEY=eyJ...
```

Since Phase 6 the app's server needs the same key to post daily scores. For
that it goes in `.env.local` locally and in Vercel's environment variables in
production. It must never get a `NEXT_PUBLIC_` prefix. Only
`src/lib/server/admin.ts` reads it; that file is `server-only`, and a test fails
if any secret is read outside `src/lib/server` and `src/app/api`.

### Advisor warnings that stay

`supabase db lint` reports `username_available(text)`, `challenge_by_id(uuid)` and
`ensure_daily_challenge()` under lint 0028, "Public Can Execute SECURITY DEFINER
Function". All are intentional:

- `username_available` is called by the username picker on a session that has
  only just been created, and by Phase 7's friend lookup. It returns one boolean
  about a string the caller already typed.
- `challenge_by_id` is the share-link read. A signed-out visitor opening a
  challenge URL is the entire feature. They get everything but the seed.
- `ensure_daily_challenge` lets the first visitor of a day, signed in or not,
  create that day's row if the scheduled job didn't. It takes no arguments and
  changes nothing after the first call.

The first two are `SECURITY DEFINER` precisely so they can answer without the caller
being able to read the underlying tables, and both are exact-match lookups, so
neither can enumerate anything.

## Dashboard settings (not in SQL)

`config.toml` only configures the **local** stack. The hosted project needs
these set by hand:

### 1. Redirect URLs — Authentication → URL Configuration

Add every origin the app runs on. A URL that is not listed is silently rewritten
to the site URL, which presents as a magic link that signs you in and then drops
you on the wrong page.

```
http://localhost:3000/auth/callback
http://localhost:3000/auth/confirm
https://<your-vercel-domain>/auth/callback
https://<your-vercel-domain>/auth/confirm
https://<your-vercel-domain>/**        ← covers preview deployments
```

### 2. Magic link template — Authentication → Emails → Magic Link

Replace the default body with `supabase/templates/magic_link.html`, and set the
subject to "Your Overtone sign-in link". The key line:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=magiclink"></a>
```

The stock template uses `{{ .ConfirmationURL }}`, which points at Supabase's own
`/auth/v1/verify` endpoint. That verifies the token but cannot set cookies on
our domain, so the server half of the app would still see a signed-out visitor.
`/auth/confirm` calls `verifyOtp()` and writes the cookies through
`@supabase/ssr`.

**`{{ .RedirectTo }}`, not `{{ .SiteURL }}`.** `SiteURL` is the project's one
Site URL, so every link would go to the same origin — sign in from localhost
and you get emailed a production link. `RedirectTo` is the `emailRedirectTo`
that `SignInForm.tsx` passed, which is always exactly `<origin>/auth/confirm`
with no query string (the template appends `?token_hash=`).

**This depends on the redirect allow list above.** An origin that is not
listed makes `RedirectTo` fall back to the bare Site URL — no `/auth/confirm`
path — and the emailed link lands on the home page with an unused token.

**Without this template, magic links do not sign you in.** The stock link
returns to `/auth/confirm?code=…`, and `/auth/confirm` only reads
`token_hash`. `/auth/callback` is the route that handles `?code=`; Google OAuth
always uses it.

### 3. Confirm sign up template — Authentication → Emails → Confirm sign up

Someone signing in for the first time gets this email instead of the magic
link. Replace its body with `supabase/templates/confirm_signup.html` and use the
same subject. It is the same email except that the link ends in `type=email`:

```html
<a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email"></a>
```

To check it: sign in with an address that has never been used. The link should
start with your own domain and `/auth/confirm`, and land you on the username
page. If it starts with `supabase.co`, the template hasn't been changed.

### 4. Google sign-in — Authentication → Providers → Google

1. Google Cloud console → APIs & Services → Credentials → OAuth 2.0 Client ID,
   type **Web application**.
2. Authorised redirect URI — this is Supabase's callback, not ours:
   `https://qgvssjtqlgrkwzqtxxdi.supabase.co/auth/v1/callback`
3. Paste the client ID and secret into the Supabase dashboard and enable the
   provider.

`handle_new_user()` reads `full_name` from the provider metadata into
`profiles.display_name`, so a Google user arrives with a display name and still
picks their own username.

## Scheduled jobs

The schedules migration creates both `pg_cron` jobs. The daily challenge needs
nothing else. Reminders have to call the app, so they do nothing until these two
Vault secrets exist. Run once in the SQL editor:

```sql
select vault.create_secret('https://<your-domain>', 'overtone_app_url');
select vault.create_secret('<same value as CRON_SECRET in Vercel>', 'overtone_cron_secret');
```

To see what the jobs did:

```sql
select jobname, status, return_message, start_time
from cron.job_run_details d join cron.job j using (jobid)
order by start_time desc limit 20;

-- What the app answered to each reminder call:
select status_code, content, created from net._http_response order by created desc limit 20;
```

## Things the schema assumes

- **Client-generated ids.** `sessions.id` and `answers.id` are supplied by the
  client, not defaulted by Postgres. That is what makes the offline queue safe:
  a replayed insert conflicts on its primary key instead of duplicating, and the
  answer keeps the time it happened rather than the time the network returned.
- **`skill_progress.unlocked_choices` is `jsonb` holding a bare number.** The
  spec specifies json, and `TODO.md` wants it to become per-level (`{"6": 3}`),
  so the json type means that change needs no migration.
- **`sessions.score` is always null for now.** A restrictive policy stops clients
  setting it. Daily scores live in `daily_results`; Phase 7 decides whether
  challenges use this column.
- **`streaks` is unused.** Streaks are computed from `active_days`.
- **`profiles.username` starts null.** The trigger cannot know what name the
  user wants, and deriving one from their email would publish the local part of
  their address as a public username. `claim_username()` is the only thing that
  writes it.

## Regenerating the types

`src/lib/supabase/database.types.ts` is the contract between these migrations
and `src/lib/data/SupabaseStore.ts`. Regenerating it is **part of writing a
migration**, not an afterthought — rename a column without it and the store
keeps compiling against the old shape.

```bash
pnpm db:types
```
