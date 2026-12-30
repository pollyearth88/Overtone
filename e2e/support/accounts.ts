import type { BrowserContext } from '@playwright/test';

import { STAND_IN_URL } from './config';

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(`${STAND_IN_URL}${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
  return (await response.json()) as T;
}

export interface TestSession {
  user: { id: string };
}

/** A username nothing else in this run uses. */
export function uniqueName(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/** A new person. `null` for one who hasn't picked a username yet. */
export function createAccount(username: string | null): Promise<TestSession> {
  return post<TestSession>('/test/users', { username });
}

/**
 * Signs a browser in as that person, by writing the cookies `@supabase/ssr`
 * would have written after a real sign-in.
 */
export async function signInAs(context: BrowserContext, session: TestSession, baseURL: string) {
  const value = `base64-${Buffer.from(JSON.stringify(session)).toString('base64url')}`;
  await context.addCookies([{ name: 'sb-127-auth-token', value, url: baseURL }]);
}

/** Runs SQL as the database owner, for state a person can't create themselves. */
export function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  return post<T[]>('/test/sql', { sql: text, params });
}
