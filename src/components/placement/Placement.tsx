'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { DrillBody, useDrillKeyboard } from '@/components/drill/Drill';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PlacementResults } from './PlacementResults';
import {
  PLACEMENT_QUESTIONS,
  PLACEMENT_TOTAL,
  createPlacementPlan,
  firstLevel,
  type PlacementSuggestion,
} from '@/lib/learning/placement';
import { availableModes } from '@/lib/modes/registry';
import { playableInstruments } from '@/lib/offline/instruments';
import { useDrillStore } from '@/lib/session/drillStore';
import { currentSettings } from '@/lib/settings/store';

/**
 * The placement test. Questions come from `lib/learning/placement`; asking,
 * playing and answering them is the ordinary drill.
 */
export function Placement() {
  const router = useRouter();
  const { storeReady } = useAuth();
  const [started, setStarted] = useState(false);
  const [suggestions, setSuggestions] = useState<PlacementSuggestion[] | null>(null);
  const [shake, setShake] = useState<{ id: string | null; nonce: number }>({ id: null, nonce: 0 });
  const plan = useRef<ReturnType<typeof createPlacementPlan> | null>(null);
  const startWith = useDrillStore((state) => state.startWith);
  const reset = useDrillStore((state) => state.reset);

  const begin = useCallback(async () => {
    const { experience, instruments } = currentSettings();
    const seed = `placement${Math.trunc(Math.random() * 0xffffffff)}`;
    const next = createPlacementPlan({
      seed,
      experience,
      instruments: await playableInstruments(instruments),
    });
    plan.current = next;
    setSuggestions(null);
    setStarted(true);

    const first = next.next([]);
    await startWith(
      {
        questions: first ? [first] : [],
        progressByMode: {},
        nextQuestion: (results) => next.next(results),
        total: next.total,
        sessions: availableModes().map((mode) => ({
          mode: mode.id,
          level: firstLevel(mode.generator.maxLevel, experience),
          questionCount: PLACEMENT_QUESTIONS[mode.id],
        })),
      },
      { mode: 'mixed', seed, kind: 'placement' },
    );
  }, [startWith]);

  useEffect(() => () => reset(), [reset]);
  useDrillKeyboard(setShake);

  // The results outlive the drill store, which is cleared on the way out.
  useEffect(
    () =>
      useDrillStore.subscribe((state, previous) => {
        if (state.kind !== 'placement' || state.phase !== 'summary') return;
        if (previous.phase === 'summary' || !plan.current) return;
        setSuggestions(plan.current.suggestions(state.results));
      }),
    [],
  );

  const leave = () => {
    reset();
    router.push('/');
  };

  if (!started) {
    return (
      <main id="main" className="flex min-h-[calc(100dvh-3rem)] flex-col gap-5 pt-4">
        <h1 className="text-2xl font-semibold tracking-tight">Placement test</h1>
        <Card>
          <ul className="flex flex-col gap-2 text-sm">
            <li>{PLACEMENT_TOTAL} questions across five skills, about three minutes.</li>
            <li>Right answers make it harder. You’re meant to reach things you can’t do yet.</li>
            <li>
              If you don’t know, tap <span className="font-medium">Not sure</span>. A guess can put
              you too high.
            </li>
          </ul>
        </Card>
        <p className="text-muted text-sm">
          Any progress you already have is safe. This can move you up, never down.
        </p>
        <div className="mt-auto flex flex-col gap-2 pb-2">
          <Button fullWidth size="lg" disabled={!storeReady} onClick={() => void begin()}>
            Start
          </Button>
          <Button fullWidth size="lg" variant="outline" onClick={leave}>
            Skip
          </Button>
        </div>
      </main>
    );
  }

  return (
    <DrillBody
      title="Placement test"
      level={0}
      kind="placement"
      maxLevel={null}
      summary={
        suggestions ? <PlacementResults suggestions={suggestions} onDone={leave} /> : <main />
      }
      shake={shake}
      setShake={setShake}
      onClose={leave}
      onRestart={() => void begin()}
    />
  );
}
