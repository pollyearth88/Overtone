'use client';

/**
 * Account info, sync state, and sign out.
 *
 * The sync line is here rather than buried, because it is the only place the
 * user can find out that answers are still waiting to upload. An ear-training
 * app is used on trains and in practice rooms, so "3 answers waiting for a
 * connection" is real information, not debug output.
 */

import { useAuth } from '@/components/auth/AuthProvider';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { CheckIcon, ClockIcon } from '@/components/ui/icons';
import { displayNameFor, initialsFor } from '@/lib/auth/types';

function SyncLine() {
  const { sync } = useAuth();
  if (!sync) return null;

  if (sync.pending > 0) {
    return (
      <p className="text-muted mt-3 inline-flex items-center gap-1.5 text-xs">
        <ClockIcon className="size-3.5 shrink-0" aria-hidden="true" />
        {sync.flushing
          ? `Syncing ${sync.pending} change${sync.pending === 1 ? '' : 's'}…`
          : `${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting for a connection. ` +
            `They are saved on this device and will upload automatically.`}
      </p>
    );
  }

  return (
    <p className="text-success mt-3 inline-flex items-center gap-1.5 text-xs">
      <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" />
      Everything is synced.
    </p>
  );
}

export function AccountSetting() {
  const { status, email, profile, signOut } = useAuth();

  if (status === 'loading') {
    return (
      <div
        className="border-border bg-surface rounded-card min-h-28 animate-pulse border motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }

  if (status === 'unconfigured') {
    return (
      <Card>
        <h2 className="font-medium">Account</h2>
        <p className="text-muted mt-1.5 text-sm">
          No Supabase project is configured in this build, so there are no accounts. Your progress
          is saved on this device.
        </p>
      </Card>
    );
  }

  if (status === 'signedOut') {
    return (
      <Card>
        <h2 className="font-medium">Account</h2>
        <p className="text-muted mt-1.5 text-sm">
          You are practising without an account. Progress is saved on this device only — signing in
          keeps it across devices and lets you play the daily challenge and challenge friends.
        </p>
        <ButtonLink href="/auth/sign-in" fullWidth className="mt-3.5">
          Sign in
        </ButtonLink>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="font-medium">Account</h2>

      <div className="mt-3 flex items-center gap-3">
        <Avatar initials={initialsFor(profile)} label={displayNameFor(profile)} />
        <div className="min-w-0">
          <p className="truncate font-medium">
            {profile?.username ? `@${profile.username}` : displayNameFor(profile, 'Your account')}
          </p>
          {/* The email is shown to its owner here and nowhere else — the spec's
              privacy rule is "usernames only, never emails" for anything other
              people can see. */}
          <p className="text-muted truncate font-mono text-xs">{email}</p>
        </div>
      </div>

      <SyncLine />

      <Button variant="outline" fullWidth className="mt-4" onClick={() => void signOut()}>
        Sign out
      </Button>
      <p className="text-muted mt-2 text-xs">
        Signing out leaves your synced progress on your account. This device keeps its own copy for
        offline practice.
      </p>
    </Card>
  );
}
