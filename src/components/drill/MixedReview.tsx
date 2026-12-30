'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { DrillBody, useDrillKeyboard } from './Drill';
import { getDataStore } from '@/lib/data/activeStore';
import { prepareMixedReview } from '@/lib/modes/mixedReview';
import { playableInstruments } from '@/lib/offline/instruments';
import { useDrillStore } from '@/lib/session/drillStore';
import { currentSettings } from '@/lib/settings/store';

function freshSeed(): string {
  return `mix${Math.trunc(Math.random() * 0xffffffff)}`;
}

/**
 * A mixed-review session. Plans the questions from every started mode, then
 * hands them to the same drill store and drill body every mode uses — there
 * is no second drill here, only a different way of choosing questions.
 */
export function MixedReview() {
  const router = useRouter();
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({
    id: null,
    nonce: 0,
  });
  const startWith = useDrillStore((state) => state.startWith);
  const reset = useDrillStore((state) => state.reset);

  const fail = useDrillStore((state) => state.fail);

  const begin = useCallback(async () => {
    const seed = freshSeed();
    const prepared = await prepareMixedReview(getDataStore(), seed, {
      instruments: await playableInstruments(currentSettings().instruments),
    });
    await startWith(prepared, { mode: 'mixed', seed });
  }, [startWith]);
  const start = useCallback(() => void begin().catch(fail), [begin, fail]);

  useEffect(() => {
    start();
    return () => reset();
  }, [start, reset]);

  useDrillKeyboard(setShake);

  return (
    <DrillBody
      title="Mixed review"
      level={0}
      kind="practice"
      maxLevel={null}
      shake={shake}
      setShake={setShake}
      onClose={() => {
        reset();
        router.push('/practice');
      }}
      onRestart={start}
    />
  );
}
