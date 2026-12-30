'use client';

/**
 * Sends a signed-in user with no username to the picker.
 *
 * Rendered once in the app shell rather than per page, because the user can
 * arrive anywhere: a magic link carries a `next` path, Google's callback
 * returns to wherever the flow began, and a second tab can be sitting on any
 * screen when the session appears.
 *
 * Why a client component and not middleware: deciding this requires reading
 * `profiles`, which is a database round trip. Doing it in middleware would add
 * one to *every* request for the sake of a state that lasts a few seconds,
 * once per account. `AuthProvider` has already fetched the profile, so here it
 * is free.
 *
 * Deliberately not a redirect for signed-*out* users. Everything in Overtone
 * works without an account; the only gated state is "signed in but
 * anonymous", because a username is what the social features identify people
 * by.
 */

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';

import { useAuth } from './AuthProvider';

/** Routes that must not bounce: signing in itself, and what you agree to by doing it. */
const EXEMPT = [
  '/auth/username',
  '/auth/sign-in',
  '/auth/callback',
  '/auth/confirm',
  '/about',
  '/privacy',
  '/terms',
];

export function UsernameGate() {
  const { needsUsername } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!needsUsername) return;
    if (EXEMPT.some((route) => pathname.startsWith(route))) return;

    // `next` so the user lands back where they were. `replace`, not `push`, so
    // the back button does not return them to a page the gate will bounce again.
    // With the query, which is where a new challenge keeps its mode and level.
    const here = pathname + window.location.search;
    router.replace(`/auth/username?next=${encodeURIComponent(here)}`);
  }, [needsUsername, pathname, router]);

  return null;
}
