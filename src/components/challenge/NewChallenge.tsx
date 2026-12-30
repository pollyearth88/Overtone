'use client';

import { useState } from 'react';
import Link from 'next/link';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ChoiceCards } from '@/components/ui/ChoiceCards';
import { useCreateChallenge } from './useCreateChallenge';
import { availableModes, getMode } from '@/lib/modes/registry';
import type { ModeId } from '@/lib/modes/types';
import { FIXED_SET_LENGTH } from '@/lib/ranked/fixedSet';

const MODES = availableModes().map(({ id, name }) => ({ value: id, label: name }));

/** Picks a skill and level, then makes the challenge. */
export function NewChallenge({
  mode: initialMode,
  level: initialLevel,
  opponent,
}: {
  mode: ModeId;
  level: number;
  opponent?: string;
}) {
  const [mode, setMode] = useState(initialMode);
  const [level, setLevel] = useState(initialLevel);
  const { busy, problem, create } = useCreateChallenge();

  const pickMode = (next: ModeId) => {
    setMode(next);
    setLevel(next === initialMode ? initialLevel : 1);
  };

  return (
    <>
      <ChoiceCards name="mode" legend="Skill" options={MODES} value={mode} onChange={pickMode} />

      <div>
        <label htmlFor="challenge-level" className="text-sm font-medium">
          Level
        </label>
        <select
          id="challenge-level"
          value={level}
          onChange={(event) => setLevel(Number(event.target.value))}
          className="border-border bg-surface rounded-control mt-2 min-h-11 w-full border px-3 text-sm"
        >
          {getMode(mode).levels.map((option) => (
            <option key={option.level} value={option.level}>
              Level {option.level} · {option.label}
            </option>
          ))}
        </select>
      </div>

      <Card>
        <ul className="flex flex-col gap-2 text-sm">
          <li>{FIXED_SET_LENGTH} questions, the same ones for both of you.</li>
          <li>
            You play first.{' '}
            {opponent
              ? `Then it goes to @${opponent}, and you get a link to share.`
              : 'Then you get a link to share.'}
          </li>
          <li>One attempt each, and seven days to play.</li>
        </ul>
      </Card>

      {problem ? (
        <p role="alert" className="text-danger text-sm">
          {problem}
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <Button
          fullWidth
          size="lg"
          disabled={busy}
          onClick={() => void create({ mode, level, opponent }, 'replace')}
        >
          {busy ? 'Making it…' : 'Make the challenge'}
        </Button>
        <Link
          href="/play"
          className="text-muted rounded-control hover:bg-track/60 flex min-h-11 items-center justify-center text-sm"
        >
          Not now
        </Link>
      </div>
    </>
  );
}
