'use client';

/**
 * The entitlement check at the entry to a mode.
 *
 * > every feature checks `can(user, feature)` against `profiles.plan`. In v1
 * > everything returns true; a paid tier is a one-line change per feature
 * > later.
 *
 * In v1 this always renders its children, because `FEATURE_PLAN` in
 * `lib/entitlements` maps every feature to `free`. Wrapping the entry points
 * anyway is the whole point: when a feature becomes paid, the change is one
 * line in that table and the gate is already in the right place. Retrofitting
 * the gates later — finding every entry point, deciding what the blocked state
 * looks like, getting it past review — is the work this avoids.
 *
 * It shows a placeholder while auth is loading. The plan comes off the profile, so
 * deciding before it arrives would mean either flashing a paywall at a paying
 * user or briefly showing a feature they do not have.
 */

import type { ReactNode } from 'react';
import Link from 'next/link';

import { useAuth } from './AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LockIcon } from '@/components/ui/icons';
import { planFor, type Feature } from '@/lib/entitlements';

export interface FeatureGateProps {
  feature: Feature;
  children: ReactNode;
  /** What to show instead of the default "needs a plan" card. */
  fallback?: ReactNode;
  /** What to show until it's known who is signed in. Defaults to a grey block. */
  loading?: ReactNode;
}

export function FeatureGate({ feature, children, fallback, loading }: FeatureGateProps) {
  const { status, storeReady, can } = useAuth();

  // 'signedOut' and 'unconfigured' both resolve to the `free` plan, which in v1 is
  // everything, so 'loading' is the only status worth waiting for.
  //
  // The store matters as much. A drill that starts a moment before the account's
  // store is in place opens its session in local storage alone, and the server
  // then refuses every answer in it for having no session.
  if (status === 'loading' || !storeReady) {
    if (loading !== undefined) return <>{loading}</>;
    return (
      <div
        className="border-border bg-surface rounded-card min-h-32 animate-pulse border motion-reduce:animate-none"
        aria-hidden="true"
      />
    );
  }

  if (can(feature)) return <>{children}</>;

  if (fallback !== undefined) return <>{fallback}</>;

  // Unreachable in v1 by construction, and written out properly anyway: the
  // day one of these turns paid, this is what the user sees, and it should not
  // be the first thing anybody has to design under time pressure.
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span
          className="bg-track text-muted flex size-9 shrink-0 items-center justify-center rounded-full"
          aria-hidden="true"
        >
          <LockIcon className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="font-medium">Not included in your plan</h2>
          <p className="text-muted mt-1 text-sm">
            This needs the <span className="font-mono">{planFor(feature)}</span> plan.
          </p>
        </div>
      </div>

      <Link href="/learn" className="mt-4 block">
        <Button variant="outline" fullWidth>
          Back to Learn
        </Button>
      </Link>
    </Card>
  );
}
