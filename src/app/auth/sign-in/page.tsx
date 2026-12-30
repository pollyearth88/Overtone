import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { SignInForm } from '@/components/auth/SignInForm';
import { Wordmark } from '@/components/Wordmark';
import { safeNextPath } from '@/lib/auth/redirects';
import { getServerUser } from '@/lib/supabase/server';

export const metadata: Metadata = {
  title: 'Sign in — Overtone',
  description: 'Sign in with an email link or Google to keep your progress and play with friends.',
};

interface PageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

export default async function SignInPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  // Checked on the server so an already-signed-in user never sees the form
  // flash. `getServerUser` verifies the JWT with the auth server rather than
  // trusting the cookie.
  const user = await getServerUser();
  if (user) redirect(next);

  return (
    <main id="main" className="pt-6">
      <div className="mb-7 lg:hidden">
        <Wordmark />
      </div>

      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="text-muted mt-1 mb-5 text-sm">
        To keep your progress across devices, play the daily challenge and challenge friends.
      </p>

      <SignInForm next={next} {...(params.error ? { error: params.error } : {})} />

      <p className="text-muted mt-3 text-xs">
        By signing in you agree to the{' '}
        <Link href="/terms" className="text-text underline">
          Terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="text-text underline">
          Privacy policy
        </Link>
        .
      </p>
    </main>
  );
}
