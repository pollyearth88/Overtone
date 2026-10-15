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
  return requested;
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
