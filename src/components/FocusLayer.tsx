import type { ReactNode } from 'react';

/**
 * Gives an activity the whole phone screen, tab bar included.
 *
 * A drill has its own close button, and leaving it halfway by brushing a tab
 * would quietly abandon a session. So this covers the bar rather than sharing the
 * screen with it. On a desktop the side navigation is well clear of the drill and
 * takes a deliberate click, so it stays.
 */
export function FocusLayer({ children }: { children: ReactNode }) {
  return (
    <div data-focus-layer className="bg-bg fixed inset-0 z-40 overflow-y-auto lg:left-60">
      <div className="mx-auto w-full max-w-[480px] px-4 pt-3 pb-6 lg:max-w-[600px] lg:px-8 lg:pt-8 lg:has-[[data-wide]]:max-w-[1080px]">
        {children}
      </div>
    </div>
  );
}
