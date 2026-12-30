'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChoiceCards, type ChoiceCardOption } from '@/components/ui/ChoiceCards';
import { Wordmark } from '@/components/Wordmark';
import { markOnboarded } from '@/lib/onboarding/onboarding';
import { useSettingsStore } from '@/lib/settings/store';
import type { AnswerInput, Experience, PlayedInstrument } from '@/lib/settings/types';

const PLAYS: readonly ChoiceCardOption<PlayedInstrument>[] = [
  { value: 'piano', label: 'Piano or keys' },
  { value: 'guitar', label: 'Guitar or bass' },
  { value: 'strings', label: 'Strings' },
  { value: 'winds', label: 'Wind or brass' },
  { value: 'voice', label: 'Voice' },
  { value: 'other', label: 'Other or none' },
];

const EXPERIENCE: readonly ChoiceCardOption<Experience>[] = [
  { value: 'beginner', label: 'New to it', detail: 'I haven’t trained my ear before' },
  { value: 'some', label: 'Some', detail: 'I can pick out simple tunes or name a few intervals' },
  { value: 'experienced', label: 'A lot', detail: 'I transcribe, or have studied ear training' },
];

const TRAINS = [
  ['Scale degrees', 'where a note sits in its key'],
  ['Intervals and chords', 'the distance between notes, and what a chord is made of'],
  ['Progressions and melodies', 'following real music as it moves'],
] as const;

/** Players of these can answer on a picture of their own instrument. */
const INPUT_FOR: Partial<Record<PlayedInstrument, AnswerInput>> = {
  piano: 'piano',
  guitar: 'fretboard',
};

const LAST_STEP = 2;

/** The first-launch welcome: what this is, who you are, and an offer to be placed. */
export function Welcome() {
  const router = useRouter();
  const { status } = useAuth();
  const settings = useSettingsStore((state) => state.settings);
  const update = useSettingsStore((state) => state.update);
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  // Move focus with the step, or a screen reader stays on a button that's gone.
  useEffect(() => {
    if (step > 0) heading.current?.focus();
  }, [step]);

  const leave = (href: '/' | '/placement') => {
    markOnboarded();
    router.replace(href);
  };

  const headingProps = {
    ref: heading,
    tabIndex: -1,
    className: 'text-2xl font-semibold tracking-tight outline-none',
  };

  return (
    <main id="main" className="flex min-h-[calc(100dvh-3rem)] flex-col gap-6 pt-1">
      <div className="flex min-h-11 items-center justify-between">
        <Wordmark />
        <span className="text-muted font-mono text-xs">
          {step + 1} of {LAST_STEP + 1}
        </span>
      </div>

      {step === 0 ? (
        <>
          <h1 {...headingProps}>Train your ear to know what it’s hearing</h1>
          <ul className="flex flex-col gap-2.5">
            {TRAINS.map(([name, what]) => (
              <li key={name}>
                <Card>
                  <p className="font-medium">{name}</p>
                  <p className="text-muted mt-0.5 text-sm">{what}</p>
                </Card>
              </li>
            ))}
          </ul>
          <p className="text-muted text-sm">
            Sessions take about five minutes. There’s also a daily challenge, the same one for
            everybody. Turn your sound on.
          </p>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <h1 {...headingProps}>A little about you</h1>
          <ChoiceCards
            name="plays"
            legend="What do you play?"
            columns={2}
            options={PLAYS}
            value={settings.plays}
            onChange={(plays) => {
              const answerInput = INPUT_FOR[plays] ?? 'buttons';
              update({ plays, answerInput });
            }}
          />
          {settings.plays && INPUT_FOR[settings.plays] ? (
            <p className="text-muted -mt-3 text-xs">
              You’ll answer melody questions on an on-screen{' '}
              {settings.plays === 'piano' ? 'piano' : 'fretboard'}. You can switch to buttons in any
              drill.
            </p>
          ) : null}
          <ChoiceCards
            name="experience"
            legend="How much ear training have you done?"
            options={EXPERIENCE}
            value={settings.experience}
            onChange={(experience) => update({ experience })}
          />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <h1 {...headingProps}>Find your starting level?</h1>
          <Card>
            <p className="text-sm">
              A placement test takes about three minutes. Questions get harder when you’re right and
              easier when you’re not, and it ends with a suggested level for each skill.
            </p>
            <p className="text-muted mt-2 text-sm">
              Skip it and everything starts at level 1. You can open any level yourself, or take the
              test later from Settings.
            </p>
          </Card>
        </>
      ) : null}

      <div className="mt-auto flex flex-col gap-2 pb-2">
        {step < LAST_STEP ? (
          <Button fullWidth size="lg" onClick={() => setStep(step + 1)}>
            Continue
          </Button>
        ) : (
          <>
            <Button fullWidth size="lg" onClick={() => leave('/placement')}>
              Take the placement test
            </Button>
            <Button fullWidth size="lg" variant="outline" onClick={() => leave('/')}>
              Skip
            </Button>
          </>
        )}
        {step > 0 ? (
          <Button fullWidth variant="ghost" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : status === 'signedOut' ? (
          <Link
            href="/auth/sign-in"
            className="text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm"
          >
            I already have an account
          </Link>
        ) : null}
      </div>
    </main>
  );
}
