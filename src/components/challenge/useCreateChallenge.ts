'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { createChallenge } from '@/lib/challenges/client';
import { rememberSentTo } from '@/lib/challenges/sentTo';
import { createProblem } from '@/lib/challenges/summary';
import type { ModeId } from '@/lib/modes/types';

/** Makes a challenge and goes to it. `busy` stays set while the next page loads. */
export function useCreateChallenge() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const create = async (
    input: { mode: ModeId; level: number; opponent?: string },
    how: 'push' | 'replace',
  ) => {
    setBusy(true);
    setProblem(null);
    const made = await createChallenge(input);
    if (!made.ok) {
      setProblem(createProblem(made.reason, input.opponent));
      setBusy(false);
      return;
    }
    if (input.opponent) rememberSentTo(made.id, input.opponent);
    router[how](`/challenge/${made.id}`);
  };

  return { busy, problem, create };
}
