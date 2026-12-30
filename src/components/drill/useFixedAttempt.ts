'use client';

import { useCallback, useEffect, useState } from 'react';

import { useDrillKeyboard } from './Drill';
import type { Attempt } from '@/lib/ranked/attempt';
import { fixedQuestions, type FixedSet, type FixedSetKind } from '@/lib/ranked/fixedSet';
import { useDrillStore } from '@/lib/session/drillStore';

/**
 * Plays a fixed set (the daily, a friend challenge) in the ordinary drill and
 * saves the attempt after every answer. Render `DrillBody` with `drillProps`
 * while `playing` is set.
 */
export function useFixedAttempt<S extends FixedSet, A extends Attempt>(
  kind: FixedSetKind,
  save: (set: S, attempt: A) => void,
) {
  /** Stays set afterwards, so a reload of the page's data can't swap the result out. */
  const [playing, setPlaying] = useState<{ set: S; attempt: A } | null>(null);
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({ id: null, nonce: 0 });
  const startWith = useDrillStore((state) => state.startWith);
  const reset = useDrillStore((state) => state.reset);

  useEffect(() => () => reset(), [reset]);
  useDrillKeyboard(setShake);

  const begin = useCallback(
    async (set: S, attempt: A) => {
      save(set, attempt);
      setPlaying({ set, attempt });
      await startWith(
        { questions: fixedQuestions(set, kind), progressByMode: {}, resume: attempt.results },
        { mode: set.mode, level: set.level, seed: set.seed, kind },
      );
    },
    [kind, save, startWith],
  );

  // Save after every answer, before the feedback has finished playing.
  useEffect(() => {
    if (!playing) return;
    return useDrillStore.subscribe((state, previous) => {
      if (state.kind !== kind || state.results === previous.results) return;
      if (state.results.length <= playing.attempt.results.length) return;
      const attempt = { ...playing.attempt, results: [...state.results] };
      save(playing.set, attempt);
      setPlaying({ set: playing.set, attempt });
    });
  }, [kind, playing, save]);

  return {
    playing,
    begin,
    reset,
    drillProps: {
      kind,
      maxLevel: null,
      shake,
      setShake,
      onRestart: () => {
        if (playing) void begin(playing.set, playing.attempt);
      },
    },
  };
}
