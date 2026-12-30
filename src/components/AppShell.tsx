import type { ReactNode } from 'react';
import { MergePrompt } from '@/components/auth/MergePrompt';
import { UsernameGate } from '@/components/auth/UsernameGate';
import { AppUpdate } from '@/components/offline/AppUpdate';
import { TabBar } from '@/components/ui/TabBar';

/**
 * Mobile-first app column. Designed at 390px, centred at 480px max on desktop.
 * Bottom padding clears the fixed tab bar.
 *
 * `UsernameGate` and `MergePrompt` live here rather than on a screen because
 * both are about the moment someone signs in, and a magic link can land them
 * on any route. The gate renders nothing; the prompt renders only when there
 * is local progress that has not been offered yet.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <div className="mx-auto w-full max-w-[480px] px-4 pt-3 pb-28">
        <UsernameGate />
        <MergePrompt />
        {children}
      </div>
      <AppUpdate />
      <TabBar />
    </div>
  );
}
