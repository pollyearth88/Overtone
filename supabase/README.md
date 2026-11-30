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

Enabled on all eleven tables. The rule is _own rows only_, with two deliberate
exceptions:

- **`daily_challenges`** is world-readable — the same shared question set for
  everyone, and signed-out visitors may play it. It has no write policy at all;
  rows come from the Phase 6 Edge Function using the service-role key.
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

### Two proofs it works

Both test the same thing from different angles, and both are worth keeping.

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

Keeping it in a separate file is the point: the file Next.js loads cannot
contain it, so nothing under `src/` can reach it even by accident.

### Two advisor warnings that stay

`supabase db lint` reports `username_available(text)` and
`challenge_by_id(uuid)` under lint 0028, "Public Can Execute SECURITY DEFINER
Function". Both are intentional:

- `username_available` is called by the username picker on a session that has
  only just been created, and by Phase 7's friend lookup. It returns one boolean
  about a string the caller already typed.
- `challenge_by_id` is the share-link read. A signed-out visitor opening a
  challenge URL is the entire feature.

Both are `SECURITY DEFINER` precisely so they can answer without the caller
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

### 3. Google sign-in — Authentication → Providers → Google

1. Google Cloud console → APIs & Services → Credentials → OAuth 2.0 Client ID,
   type **Web application**.
2. Authorised redirect URI — this is Supabase's callback, not ours:
   `https://qgvssjtqlgrkwzqtxxdi.supabase.co/auth/v1/callback`
3. Paste the client ID and secret into the Supabase dashboard and enable the
   provider.

`handle_new_user()` reads `full_name` from the provider metadata into
`profiles.display_name`, so a Google user arrives with a display name and still
picks their own username.

## Things the schema assumes

- **Client-generated ids.** `sessions.id` and `answers.id` are supplied by the
  client, not defaulted by Postgres. That is what makes the offline queue safe:
  a replayed insert conflicts on its primary key instead of duplicating, and the
  answer keeps the time it happened rather than the time the network returned.
- **`skill_progress.unlocked_choices` is `jsonb` holding a bare number.** The
  spec specifies json, and `TODO.md` wants it to become per-level (`{"6": 3}`),
  so the json type means that change needs no migration.
- **`sessions.score` is null until Phase 6**, which computes it server-side from
  the stored answers. A score sent by a client is never trusted.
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
