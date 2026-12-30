'use client';

import { useAuth } from '@/components/auth/AuthProvider';
import { Avatar } from '@/components/Avatar';
import { Wordmark } from '@/components/Wordmark';
import { StreakPill } from './StreakPill';
import { initialsFor } from '@/lib/auth/types';
import { useStreak } from '@/lib/streaks/useStreak';

/** Wordmark on the left, streak pill and avatar on the right. */
export function AppHeader() {
  const { profile } = useAuth();
  const streak = useStreak();

  return (
    <header className="flex items-center justify-between gap-3">
      {/* The side navigation has it from 1024px. */}
      <div className="lg:hidden">
        <Wordmark />
      </div>

      <div className="flex items-center gap-2 lg:ml-auto">
        <StreakPill streak={streak} />
        {/* size md keeps the link at the 44px minimum touch target */}
        <Avatar initials={initialsFor(profile)} label="Open settings" href="/settings" />
      </div>
    </header>
  );
}
