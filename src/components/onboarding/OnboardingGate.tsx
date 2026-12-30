'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { getDataStore } from '@/lib/data/activeStore';
import { needsOnboarding } from '@/lib/onboarding/onboarding';

/**
 * Sends a first-time visitor from Home to the welcome. Only on Home, so a
 * link to a drill or the daily challenge still opens what it says.
 */
export function OnboardingGate() {
  const router = useRouter();
  const { storeReady, userId } = useAuth();

  useEffect(() => {
    if (!storeReady) return;
    let cancelled = false;
    void needsOnboarding(getDataStore()).then((needed) => {
      if (needed && !cancelled) router.replace('/welcome');
    });
    return () => {
      cancelled = true;
    };
  }, [storeReady, userId, router]);

  return null;
}
