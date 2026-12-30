# Deploying Overtone

The app runs on Vercel, the database and sign-in on Supabase (project
`qgvssjtqlgrkwzqtxxdi`). Pushing to `main` deploys to production.

## Every release

Always in this order. The database goes first: new code needs the new functions,
and the migrations are written so that the old code keeps working on them.

1. **Check CI is green** on the branch: <https://github.com/pollyearth88/Overtone/actions>
2. **See what the database is missing**, without changing it:

   ```bash
   pnpm db:push --dry-run
   ```

   It should list only the migrations new in this release. If it lists old ones,
   stop: a filename no longer matches the hosted history (see `supabase/README.md`).

3. **Apply them:** `pnpm db:push`
4. **Check the access rules** against the real project: `pnpm rls:check`. It makes
   two throwaway users, tries everything they shouldn't be able to do, and deletes
   them. Needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.supabase.local`.
   For v1 only, also look for names chosen before there was a word check. In the SQL
   editor:

   ```sql
   select username from public.profiles
   where username is not null and not private.username_allowed(username);
   ```

5. **Merge to `main`** and push. Vercel builds and deploys by itself.
6. **Open the site** and play one question.

If a deploy is bad, use Vercel → Deployments → the last good one → Instant
Rollback. Migrations aren't rolled back; write a new one that fixes forward.

People with the app open see "A new version is ready" the next time they're
outside a drill.

## Settings, once

### Vercel → Settings → Environment Variables

| Name                            | Where it's used | Secret |
| ------------------------------- | --------------- | ------ |
| `NEXT_PUBLIC_SUPABASE_URL`      | browser, server | no     |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser, server | no     |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`  | browser         | no     |
| `SUPABASE_SERVICE_ROLE_KEY`     | server only     | yes    |
| `CRON_SECRET`                   | server only     | yes    |
| `VAPID_PRIVATE_KEY`             | server only     | yes    |

Changing one needs a redeploy. The first two are also part of the security header
that lists where the browser may connect, so a build without them can't sign in.

Vercel fills in `VERCEL_GIT_COMMIT_SHA` (names the build, so the offline copy
knows it's out of date) and `VERCEL_PROJECT_PRODUCTION_URL` (makes the share image's
address). Both come from "Automatically expose System Environment Variables",
which is on by default.

### Supabase

Redirect addresses, both email templates, Google sign-in and the two Vault secrets
for reminders: `supabase/README.md`.

## Moving to your own domain

1. Vercel → Settings → Domains → add it, and follow the DNS steps.
2. Supabase → Authentication → URL Configuration: change the Site URL and add
   `/auth/callback` and `/auth/confirm` on the new domain.
3. Update the `overtone_app_url` Vault secret, or reminders keep calling the old one.
4. Reminders and "installed" copies belong to the old address, so people have to
   install and turn them on again.

## Watching it

- **Errors in the app's server code:** Vercel → Logs. Ours start with `[daily]`,
  `[challenges]` or `[challenges/submit]`.
- **Scheduled jobs:** the queries in `supabase/README.md` → "Scheduled jobs".
- **Reports about players:** Supabase → Table Editor → `reports`. To take a name
  away, set that person's `profiles.username` to null: they choose again next time.
