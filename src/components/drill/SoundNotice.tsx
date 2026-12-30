'use client';

import { Button } from '@/components/ui/Button';
import type { SoundState } from '@/lib/session/drillStore';

/** Why a question is silent, under the play button. Holds its place so nothing jumps. */
export function SoundNotice({ sound, onRetry }: { sound: SoundState; onRetry: () => void }) {
  return (
    <div className="flex min-h-5 flex-col items-center gap-2 text-center text-sm">
      <p role="status" className="text-muted empty:hidden">
        {sound === 'loading' ? 'Loading the sound…' : ''}
        {sound === 'blocked' ? 'Tap play to hear the question.' : ''}
      </p>
      {sound === 'failed' ? (
        <>
          <p role="alert">The sound didn’t load.</p>
          <Button variant="outline" onClick={onRetry}>
            Try again
          </Button>
        </>
      ) : null}
    </div>
  );
}
