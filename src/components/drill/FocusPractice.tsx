'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { DrillBody, useDrillKeyboard } from './Drill';
import { getDataStore } from '@/lib/data/activeStore';
import { prepareFocus } from '@/lib/modes/focus';
import { getMode } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';
import { playableInstruments } from '@/lib/offline/instruments';
import { useDrillStore } from '@/lib/session/drillStore';
import { currentSettings } from '@/lib/settings/store';

function freshSeed(): string {
  return `foc${Math.trunc(Math.random() * 0xffffffff)}`;
}

export function NothingToPractise() {
  return (
    <main id="main" className="pt-2">
      <h1 className="text-xl font-semibold">Nothing to practise here</h1>
      <p className="text-muted mt-1 text-sm">That link doesn’t name anything Overtone asks.</p>
      <Link
        href="/stats"
        className="bg-primary text-primary-fg rounded-control mt-4 inline-flex min-h-11 items-center px-4 font-medium"
      >
        Back to Stats
      </Link>
    </main>
  );
}

/**
 * A practice session of particular items, from the Stats tab. The same drill as
 * every other session, with a different way of choosing questions.
 */
export function FocusPractice({ mode, items }: { mode: ModeId; items: string }) {
  const router = useRouter();
  const { storeReady } = useAuth();
  const definition = getMode(mode);
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({ id: null, nonce: 0 });
  const [level, setLevel] = useState(1);
  const [nothing, setNothing] = useState(false);
  const startWith = useDrillStore((state) => state.startWith);
  const reset = useDrillStore((state) => state.reset);
  const fail = useDrillStore((state) => state.fail);

  const begin = useCallback(async () => {
    const seed = freshSeed();
    const prepared = await prepareFocus(getDataStore(), getMode(mode), {
      itemKeys: items.split(',').filter(Boolean),
      seed,
      settings: { instruments: await playableInstruments(currentSettings().instruments) },
    });
    if (prepared.questions.length === 0) {
      setNothing(true);
      return;
    }
    setLevel(prepared.level);
    await startWith(prepared, { mode, seed, level: prepared.level });
  }, [items, mode, startWith]);
  const start = useCallback(() => void begin().catch(fail), [begin, fail]);

  useEffect(() => {
    if (!storeReady) return;
    // Deferred so StrictMode's extra mount starts one session, not two.
    const timer = setTimeout(start, 0);
    return () => {
      clearTimeout(timer);
      reset();
    };
  }, [start, reset, storeReady]);

  useDrillKeyboard(setShake);

  if (nothing) return <NothingToPractise />;

  return (
    <DrillBody
      title={`${definition.name} · weakest items`}
      level={level}
      kind="practice"
      maxLevel={null}
      shake={shake}
      setShake={setShake}
      onClose={() => {
        reset();
        router.push('/stats');
      }}
      onRestart={start}
      back={{ href: '/stats', label: 'Back to Stats' }}
    />
  );
}
