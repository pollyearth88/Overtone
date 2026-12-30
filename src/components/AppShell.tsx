import type { ReactNode } from 'react';
import { MergePrompt } from '@/components/auth/MergePrompt';
import { UsernameGate } from '@/components/auth/UsernameGate';
import { AppUpdate } from '@/components/offline/AppUpdate';
import { SideNav } from '@/components/ui/SideNav';
import { TabBar } from '@/components/ui/TabBar';

/**
 * On a phone, one column with the tab bar under it. Designed at 390px, 480px at
 * most, with bottom padding to clear the bar.
 *
 * From 1024px, side navigation and a wider page. A screen that has two columns to
 * fill marks its `main` with `data-wide`; the rest stay a comfortable width.
 *
 * `UsernameGate` and `MergePrompt` live here rather than on a screen because
 * both are about the moment someone signs in, and a magic link can land them
 * on any route. The gate renders nothing; the prompt renders only when there
 * is local progress that has not been offered yet.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:pl-60">
      <SideNav />
      <div className="mx-auto w-full max-w-[480px] px-4 pt-3 pb-28 lg:max-w-[600px] lg:px-8 lg:pt-8 lg:pb-12 lg:has-[[data-wide]]:max-w-[1080px]">
        <UsernameGate />
        <MergePrompt />
        {children}
      </div>
      <AppUpdate />
      <TabBar />
    </div>
  );
}
