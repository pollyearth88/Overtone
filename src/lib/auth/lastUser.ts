/**
 * Who was signed in here last, so the app still knows them without a connection.
 *
 * Access tokens last an hour. Open the app offline after that and Supabase can't
 * renew the session, so it reports nobody signed in. Taking that at face value
 * would record practice as a signed-out visitor's, and it would never sync.
 *
 * This is only a name to file things under on this device. It opens nothing: the
 * server still wants a real session.
 */

const KEY = 'overtone:last-user';

export interface LastUser {
  id: string;
  email: string | null;
}

export function rememberUser(user: LastUser): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(user));
  } catch {
    // Private mode. Offline then means signed out, as it did before.
  }
}

export function forgetUser(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was remembered, then.
  }
}

export function lastUser(): LastUser | null {
  try {
    const user: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof user !== 'object' || user === null) return null;
    const { id, email } = user as Record<string, unknown>;
    if (typeof id !== 'string') return null;
    return { id, email: typeof email === 'string' ? email : null };
  } catch {
    return null;
  }
}
