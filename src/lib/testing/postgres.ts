/**
 * A real Postgres, in process, with every migration applied.
 *
 * `pnpm db:test` needs Docker, which not every machine (or CI job) has. PGlite
 * is Postgres compiled to WASM, so policies, grants, constraints and functions
 * behave as they do on the hosted project. What Supabase adds on top is stubbed
 * below, only as far as the migrations use it: the three API roles, `auth`,
 * and the default privileges that make revoking from PUBLIC insufficient.
 *
 * It does not cover PostgREST or real JWTs. `pnpm rls:check` does.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const SUPABASE = join(process.cwd(), 'supabase');

const PLATFORM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema extensions;
  create schema auth;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key,
    instance_id uuid,
    aud text,
    role text,
    email text unique,
    encrypted_password text,
    email_confirmed_at timestamptz,
    created_at timestamptz,
    updated_at timestamptz,
    raw_user_meta_data jsonb
  );

  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
  $$;
`;

/** The few pgTAP functions our test file uses. A failed assertion throws. */
const PGTAP = `
  create function no_plan() returns text language sql as $$ select '' $$;
  create function finish() returns setof text language sql as $$ select '' where false $$;
  create function "is"(have anyelement, want anyelement, description text) returns text
  language plpgsql as $$
  begin
    if have is distinct from want then
      raise exception 'not ok: % (have %, want %)', description, have, want;
    end if;
    return 'ok';
  end $$;
`;

export async function createTestDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(PLATFORM);
  await applyMigrations(db, () => true);
  return db;
}

/** An empty platform, for a test that applies migrations in stages. */
export async function createEmptyDatabase(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(PLATFORM);
  return db;
}

/** Runs the chosen migrations in order and returns their names. */
export async function applyMigrations(
  db: PGlite,
  chosen: (file: string) => boolean,
): Promise<string[]> {
  const folder = join(SUPABASE, 'migrations');
  const files = readdirSync(folder)
    .filter((name) => name.endsWith('.sql') && chosen(name))
    .sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(join(folder, file), 'utf8'));
    } catch (cause) {
      throw new Error(`${file}: ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }
  return files;
}

/** Runs a pgTAP file from supabase/tests, translating the psql-only syntax. */
export async function runPgTap(db: PGlite, file: string): Promise<number> {
  await db.exec(PGTAP);
  let sql = readFileSync(join(SUPABASE, 'tests', file), 'utf8');
  const variables = new Map<string, string>();
  sql = sql.replace(/^\\set (\w+)\s+'([^']*)'.*$/gm, (_, name: string, value: string) => {
    variables.set(name, value);
    return '';
  });
  for (const [name, value] of variables) sql = sql.replaceAll(`:'${name}'`, `'${value}'`);
  sql = sql.replace(/^create extension if not exists pgtap.*$/m, '');
  await db.exec(sql);
  return (sql.match(/^select is\(/gm) ?? []).length;
}

/** Runs `work` as an API role, with that user's JWT claims, then goes back. */
export async function asUser<T>(
  db: PGlite,
  who: { role: 'anon' | 'authenticated' | 'service_role'; id?: string },
  work: () => Promise<T>,
): Promise<T> {
  const claims = JSON.stringify({ role: who.role, ...(who.id ? { sub: who.id } : {}) });
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await db.exec(`set role ${who.role}`);
  try {
    return await work();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

export async function createTestUser(db: PGlite, id: string): Promise<void> {
  await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@overtone.test`]);
}
