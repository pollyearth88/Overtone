'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';

import { useAuth } from '@/components/auth/AuthProvider';
import { OfflineCard } from '@/components/offline/OfflineCard';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { useOnline } from '@/lib/offline/useOnline';

/**
 * Renders its children once there is a signed-in person with a username, which
 * everything social needs. `UsernameGate` handles someone without one.
 */
export function SocialGate({
  children,
  why,
  next,
}: {
  children: ReactNode;
  /** One sentence: what signing in gets you here. */
  why: string;
  /** Where to come back to after signing in. */
  next: string;
}) {
  const { status, ready, profileFailed, refreshProfile } = useAuth();
  const online = useOnline();

  if (!online) {
    return (
      <OfflineCard title="You’re offline">
        Challenges, friends and leaderboards need a connection. They’ll be back when you are, and
        practice still works.
      </OfflineCard>
    );
  }

  if (ready) return <>{children}</>;

  if (status === 'signedOut') {
    return (
      <Card>
        <p className="text-sm">{why}</p>
        <Link
          href={`/auth/sign-in?next=${encodeURIComponent(next)}`}
          className="bg-primary text-primary-fg rounded-control mt-3 flex min-h-11 items-center justify-center px-4 font-medium"
        >
          Sign in
        </Link>
      </Card>
    );
  }

  if (profileFailed) {
    return (
      <LoadError what="Your account" onRetry={() => void refreshProfile().catch(() => undefined)} />
    );
  }

  if (status === 'unconfigured') {
    return (
      <Card>
        <p className="text-sm">Accounts aren’t set up in this build, so this isn’t available.</p>
      </Card>
    );
  }

  return (
    <div
      className="border-border bg-surface rounded-card min-h-20 animate-pulse border motion-reduce:animate-none"
      aria-hidden="true"
    />
  );
}
