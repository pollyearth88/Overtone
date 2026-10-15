'use client';

/**
 * "You have progress on this device. Add it to your account?"
 *
 * > when they sign in, offer to merge local progress into their account (no
 * > data loss, no duplicates).
 *
 * **Offer**, not "do automatically", and that is the point. A user signing in
 * to an established account on a friend's phone should not have that phone's
 * practice folded into their history, and nobody can undo a merge afterwards.
 * So it asks, once per account per device.
 *
 * Declining does not delete anything: the local records stay on the device as
 * the offline mirror, and `markMergeOffered` only stops the asking.
 *
 * Rendered in the app shell rather than on one screen, because the user lands
 * wherever their sign-in link pointed.
 */

import { useAuth } from './AuthProvider';
import { Button } from '@/components/ui/Button';
import { CheckIcon } from '@/components/ui/icons';

export function MergePrompt() {
  const { mergeAvailable, mergeLocal, dismissMerge, mergeState, mergeError } = useAuth();

  if (mergeState === 'done') {
    return (
      <div
        role="status"
        className="bg-success-tint text-success rounded-card border-success/30 mb-4 flex items-center gap-2.5 border px-3.5 py-3 text-sm"
      >
        <CheckIcon className="size-4 shrink-0" aria-hidden="true" />
        <span>This device&rsquo;s progress has been added to your account.</span>
      </div>
    );
  }

  if (!mergeAvailable) return null;

  const merging = mergeState === 'merging';

  return (
    <div className="border-border bg-surface rounded-card mb-4 border p-4">
      <h2 className="font-medium">Add this device&rsquo;s progress?</h2>
      <p className="text-muted mt-1 text-sm">
        You practised here before signing in. We can add those sessions to your account — nothing is
        overwritten, and nothing is counted twice.
      </p>

      {mergeError ? (
        <p role="alert" className="text-danger mt-2.5 text-sm">
          That didn&rsquo;t work: {mergeError}. Trying again is safe.
        </p>
      ) : null}

      <div className="mt-3.5 flex gap-2">
        <Button className="flex-1" onClick={() => void mergeLocal()} disabled={merging}>
          {merging ? 'Adding…' : mergeError ? 'Try again' : 'Add it'}
        </Button>
        <Button variant="outline" className="flex-1" onClick={dismissMerge} disabled={merging}>
          Keep separate
        </Button>
      </div>
    </div>
  );
}
