/**
 * A stand-in for Supabase, for browser tests that need a signed-in account.
 *
 * It is the real database: every migration, in PGlite, with row-level security
 * and grants applied as the hosted project would. In front of it is just enough
 * of PostgREST and the auth server for what this app asks of them.
 *
 * What it does NOT prove: real sign-in emails, Google, real JWT signatures (any
 * well-formed token is believed), or PostgREST itself. `pnpm rls:check` covers
 * the last two against the hosted project.
 *
 * Run by playwright.config.ts. Test-only endpoints live under /test.
 */

import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';

import { asUser, createTestDatabase, createTestUser } from '../../src/lib/testing/postgres.ts';
import { SERVICE_KEY, STAND_IN_PORT } from './config.ts';

type Role = 'anon' | 'authenticated' | 'service_role';
interface Reply {
  status: number;
  body?: unknown;
}

const db = await createTestDatabase();

// PGlite is one connection, and `asUser` changes its role, so take turns.
let tail: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = tail.then(work, work);
  tail = next.catch(() => undefined);
  return next;
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** A token with the right shape and no real signature. */
function session(user: { id: string; email: string }) {
  const expires = Math.floor(Date.now() / 1000) + 86_400;
  const token = [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: user.id, email: user.email, role: 'authenticated', exp: expires }),
    'c3RhbmQtaW4',
  ].join('.');
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: expires,
    refresh_token: user.id,
    user: {
      ...user,
      aud: 'authenticated',
      role: 'authenticated',
      app_metadata: {},
      user_metadata: {},
      created_at: new Date().toISOString(),
    },
  };
}

function caller(request: IncomingMessage): { role: Role; id?: string; email?: string } {
  const token = (request.headers.authorization ?? '').replace(/^Bearer /, '');
  if (token === SERVICE_KEY || request.headers.apikey === SERVICE_KEY) {
    return { role: 'service_role' };
  }
  const payload = token.split('.')[1];
  if (!payload) return { role: 'anon' };
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
    sub: string;
    email: string;
  };
  return { role: 'authenticated', id: claims.sub, email: claims.email };
}

const name = (value: string) => {
  if (!/^[a-z_]+$/.test(value)) throw new Error(`Not a name: ${value}`);
  return `"${value}"`;
};

const OPERATORS: Record<string, string> = { eq: '=', gte: '>=', lte: '<=', gt: '>', lt: '<' };
const NOT_FILTERS = ['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'];

function where(query: URLSearchParams, values: unknown[]): string {
  const parts: string[] = [];
  for (const [column, condition] of query) {
    if (NOT_FILTERS.includes(column)) continue;
    const dot = condition.indexOf('.');
    const operator = OPERATORS[condition.slice(0, dot)];
    if (!operator) throw new Error(`The stand-in has no filter for ${column}=${condition}`);
    values.push(condition.slice(dot + 1));
    parts.push(`${name(column)} ${operator} $${values.length}`);
  }
  return parts.length > 0 ? ` where ${parts.join(' and ')}` : '';
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<Reply> {
  const { rows } = await db.query<{
    names: string[] | null;
    types: string[];
    many: boolean;
    kind: string;
  }>(
    `select p.proargnames as names, p.proretset as many, t.typtype as kind,
       coalesce((select array_agg(format_type(a.type, null) order by a.n)
         from unnest(p.proargtypes::oid[]) with ordinality a(type, n)), '{}') as types
     from pg_proc p
     join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
     join pg_type t on t.oid = p.prorettype
     where p.proname = $1`,
    [fn],
  );
  const spec = rows[0];
  if (!spec) return { status: 404, body: { code: 'PGRST202', message: `No function ${fn}` } };

  const values: unknown[] = [];
  const given = Object.entries(args).map(([key, value]) => {
    const type = spec.types[(spec.names ?? []).indexOf(key)];
    if (!type) throw new Error(`${fn} has no argument ${key}`);
    values.push(type === 'jsonb' ? JSON.stringify(value) : value);
    return `${name(key)} := $${values.length}::${type}`;
  });
  const source = `public.${name(fn)}(${given.join(', ')})`;
  if (spec.many || spec.kind === 'c') {
    const found = await db.query<{ row: unknown }>(
      `select to_jsonb(r) as row from ${source} r`,
      values,
    );
    const all = found.rows.map(({ row }) => row);
    return { status: 200, body: spec.many ? all : all[0] };
  }
  const one = await db.query<{ value: unknown }>(`select ${source} as value`, values);
  return { status: 200, body: one.rows[0]?.value === '' ? null : one.rows[0]?.value };
}

async function table(
  request: IncomingMessage,
  target: string,
  query: URLSearchParams,
  body: unknown,
): Promise<Reply> {
  const from = `public.${name(target)}`;
  const prefer = String(request.headers.prefer ?? '');
  const wantsRows = prefer.includes('return=representation');
  const values: unknown[] = [];
  const columns = (query.get('select') ?? '*')
    .split(',')
    .map((column) => (column === '*' ? '*' : name(column)))
    .join(', ');
  /** Everything a write does runs once, then its rows come back as JSON. */
  const run = async (sql: string) => {
    const result = await db.query<Record<string, unknown>>(
      wantsRows ? `${sql} returning ${columns}` : sql,
      values,
    );
    return wantsRows ? result.rows : undefined;
  };

  switch (request.method) {
    case 'GET': {
      const filter = where(query, values);
      const order = (query.get('order') ?? '')
        .split(',')
        .filter(Boolean)
        .map((part) => {
          const [column = '', direction] = part.split('.');
          return `${name(column)} ${direction === 'desc' ? 'desc' : 'asc'}`;
        });
      const limit = query.get('limit');
      const offset = query.get('offset');
      const { rows } = await db.query<{ row: unknown }>(
        `select to_jsonb(r) as row from (select ${columns} from ${from}${filter}` +
          (order.length > 0 ? ` order by ${order.join(', ')}` : '') +
          (limit === null ? '' : ` limit ${Number(limit)}`) +
          (offset === null ? '' : ` offset ${Number(offset)}`) +
          ') r',
        values,
      );
      return { status: 200, body: rows.map(({ row }) => row) };
    }
    case 'POST': {
      const rows = Array.isArray(body) ? body : [body];
      if (rows.length === 0) return { status: 201, body: [] };
      const keys = Object.keys(rows[0] as object);
      const listed = keys.map(name).join(', ');
      values.push(JSON.stringify(rows));
      const conflict = query.get('on_conflict')?.split(',').map(name).join(', ');
      const updates = keys.map((key) => `${name(key)} = excluded.${name(key)}`).join(', ');
      const resolution = prefer.includes('ignore-duplicates')
        ? ` on conflict ${conflict ? `(${conflict})` : ''} do nothing`
        : prefer.includes('merge-duplicates')
          ? ` on conflict (${conflict ?? '"id"'}) do update set ${updates}`
          : '';
      const inserted = await run(
        `insert into ${from} (${listed})
         select ${listed} from jsonb_populate_recordset(null::${from}, $1::jsonb)${resolution}`,
      );
      return { status: 201, body: inserted };
    }
    case 'PATCH': {
      values.push(JSON.stringify(body));
      const sets = Object.keys(body as object)
        .map(
          (key) =>
            `${name(key)} = (select ${name(key)} from jsonb_populate_record(null::${from}, $1::jsonb))`,
        )
        .join(', ');
      const changed = await run(`update ${from} set ${sets}${where(query, values)}`);
      return { status: wantsRows ? 200 : 204, body: changed };
    }
    case 'DELETE': {
      const removed = await run(`delete from ${from}${where(query, values)}`);
      return { status: wantsRows ? 200 : 204, body: removed };
    }
    default:
      return { status: 405 };
  }
}

async function handle(request: IncomingMessage, url: URL, body: unknown): Promise<Reply> {
  const { pathname: path, searchParams: query } = url;
  if (path === '/test/ready') return { status: 200, body: 'ok' };

  // Makes a person, with a username unless told not to, and signs them in.
  if (path === '/test/users') {
    const { username } = body as { username: string | null };
    const id = randomUUID();
    await inTurn(async () => {
      await createTestUser(db, id);
      if (username) {
        await db.query('update public.profiles set username = $2 where id = $1', [id, username]);
      }
    });
    return { status: 200, body: session({ id, email: `${id}@overtone.test` }) };
  }
  // Runs SQL as the database owner, to set up what a person can't: an expiry, a past score.
  if (path === '/test/sql') {
    const { sql, params } = body as { sql: string; params?: unknown[] };
    return inTurn(async () => ({ status: 200, body: (await db.query(sql, params)).rows }));
  }

  const who = caller(request);
  if (path === '/auth/v1/user') {
    if (!who.id || !who.email) return { status: 401, body: { message: 'not signed in' } };
    return { status: 200, body: session({ id: who.id, email: who.email }).user };
  }
  if (path === '/auth/v1/token') {
    const id = (body as { refresh_token?: string } | null)?.refresh_token ?? '';
    return { status: 200, body: session({ id, email: `${id}@overtone.test` }) };
  }
  if (path === '/auth/v1/logout') return { status: 204 };
  // Accepts any address, as the real one does, and sends nothing.
  if (path === '/auth/v1/otp') return { status: 200, body: {} };

  const rest = /^\/rest\/v1\/(rpc\/)?([a-z_]+)$/.exec(path);
  if (!rest) return { status: 404, body: { message: `The stand-in has no ${path}` } };
  const target = rest[2]!;
  return inTurn(() =>
    asUser(db, who, () =>
      rest[1]
        ? rpc(target, (body ?? {}) as Record<string, unknown>)
        : table(request, target, query, body),
    ),
  );
}

createServer((request, response) => {
  const cors = {
    'Access-Control-Allow-Origin': request.headers.origin ?? '*',
    'Access-Control-Allow-Headers': String(
      request.headers['access-control-request-headers'] ?? '*',
    ),
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  };
  if (request.method === 'OPTIONS') {
    response.writeHead(204, cors).end();
    return;
  }
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    const text = Buffer.concat(chunks).toString();
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${STAND_IN_PORT}`);
    Promise.resolve()
      .then(() => handle(request, url, text ? (JSON.parse(text) as unknown) : null))
      .catch((cause: unknown): Reply => {
        const error = cause as { code?: string; message?: string };
        const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : 400;
        if (!error.code) console.error('[stand-in]', request.method, url.pathname, cause);
        return {
          status,
          body: {
            code: error.code ?? 'stand-in',
            message: error.message,
            details: null,
            hint: null,
          },
        };
      })
      .then(({ status, body }) => {
        const empty = body === undefined || status === 204;
        response
          .writeHead(status, empty ? cors : { ...cors, 'Content-Type': 'application/json' })
          .end(empty ? undefined : JSON.stringify(body));
      });
  });
}).listen(STAND_IN_PORT, '127.0.0.1', () => {
  console.log(`Stand-in database on http://127.0.0.1:${STAND_IN_PORT}`);
});
