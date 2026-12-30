/**
 * Where an auth flow is allowed to send someone afterwards.
 *
 * Both of these exist to stop the `?next=` parameter becoming an open
 * redirect. An auth callback that forwards to an arbitrary URL is a phishing
 * primitive: the link lives on our real domain, carries a real sign-in, and
 * lands the user wherever the attacker chose — and because the hop happens
 * *after* authentication, it can also leak the referrer.
 */

/** Where to go after signing in with no destination asked for. */
export const DEFAULT_SIGNED_IN_PATH = '/';

/**
 * Reduce a requested destination to a safe same-origin path.
 *
 * Rejects, in order: anything not starting with `/` (absolute URLs,
 * `javascript:`), `//evil.example` (protocol-relative — a browser reads it as
 * another origin), and `/\evil.example` (which some parsers normalise to the
 * same thing).
 */
export function safeNextPath(requested: string | null | undefined): string {
  if (!requested) return DEFAULT_SIGNED_IN_PATH;
  if (!requested.startsWith('/')) return DEFAULT_SIGNED_IN_PATH;
  if (requested.startsWith('//') || requested.startsWith('/\\')) return DEFAULT_SIGNED_IN_PATH;
  // Browsers drop tabs and newlines from a URL and fold up `/./` and `/../`, so
  // `/<tab>/evil` and `/.//evil` get past the checks above. Resolve it as they
  // would, and go by the result.
  const base = 'https://overtone.invalid';
  if (!URL.canParse(requested, base)) return DEFAULT_SIGNED_IN_PATH;
  const url = new URL(requested, base);
  if (url.origin !== base || url.pathname.startsWith('//')) return DEFAULT_SIGNED_IN_PATH;
  return requested;
}

/**
 * Where a magic link should land, kept in a cookie because the link itself has
 * no room for it: the email template appends `?token_hash=` to a bare URL.
 *
 * Works when the link is opened in the browser that asked for it. In another
 * one there is no cookie, and the user lands on Home.
 */
export const NEXT_COOKIE = 'overtone-next';

/** The `document.cookie` string that remembers `next`, or forgets the last one. */
export function nextCookie(next: string, secure: boolean): string {
  const keep = next !== DEFAULT_SIGNED_IN_PATH;
  return [
    `${NEXT_COOKIE}=${keep ? encodeURIComponent(next) : ''}`,
    'Path=/auth',
    // As long as the link lasts.
    `Max-Age=${keep ? 3600 : 0}`,
    'SameSite=Lax',
    ...(secure ? ['Secure'] : []),
  ].join('; ');
}

/**
 * The origin to build redirect URLs against.
 *
 * `new URL(request.url).origin` is wrong behind a proxy: on Vercel the request
 * arrives at an internal host, so the redirect would point at something the
 * user's browser cannot resolve. `x-forwarded-host` is what the edge actually
 * sets, so it wins where present.
 */
export function originFrom(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host');
  if (!forwardedHost) return url.origin;

  const proto = request.headers.get('x-forwarded-proto') ?? 'https';
  return `${proto}://${forwardedHost}`;
}

/** Back to the sign-in page carrying a message the UI can show. */
export function signInWithError(origin: string, message: string, next?: string): string {
  const url = new URL('/auth/sign-in', origin);
  url.searchParams.set('error', message);
  if (next && next !== DEFAULT_SIGNED_IN_PATH) url.searchParams.set('next', next);
  return url.toString();
}
