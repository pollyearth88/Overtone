'use client';

import { useAuth } from '@/components/auth/AuthProvider';
import { greetingFor } from '@/lib/greeting';
import { useIsHydrated } from '@/lib/hooks/useIsHydrated';

/** Rendered on the client, because only the device knows its own time zone. */
export function Greeting() {
  const hydrated = useIsHydrated();
  const { profile } = useAuth();
  const name = profile?.displayName?.trim() || profile?.username;

  return (
    <div>
      <p className="text-muted min-h-5 text-sm">{hydrated ? greetingFor(new Date()) : ''}</p>
      <h1 className="mt-0.5 text-2xl font-semibold tracking-tight wrap-anywhere">
        {name ? `Ready to train, ${name}?` : 'Ready to train?'}
      </h1>
    </div>
  );
}
