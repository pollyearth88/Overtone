'use client';

import { useState } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { CheckIcon } from '@/components/ui/icons';
import { cn } from '@/lib/cn';
import { useIsHydrated } from '@/lib/hooks/useIsHydrated';
import { getMidi, type MidiState } from '@/lib/midi/controller';
import type { MidiDevice } from '@/lib/midi/preferences';
import { useMidi, useMidiNotes } from '@/lib/midi/useMidi';
import { noteFromMidi, noteLabel } from '@/lib/theory/notes';

const ANY = 'any';

function Switch({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange(next: boolean): void;
}) {
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="min-w-0 text-sm font-medium">{label}</span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          aria-describedby={`${id}-help`}
          onChange={(event) => onChange(event.target.checked)}
          className={cn(
            'relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full border transition-colors duration-150',
            'before:absolute before:top-0.5 before:left-0.5 before:size-4.5 before:rounded-full',
            'before:transition-transform before:duration-150 before:content-[""]',
            checked
              ? 'bg-primary border-primary before:bg-primary-fg before:translate-x-5'
              : 'bg-track border-muted before:bg-muted',
          )}
        />
      </label>
      <p id={`${id}-help`} className="text-muted text-xs">
        {description}
      </p>
    </div>
  );
}

/** Two of the same keyboard get a number, so they can be told apart. */
function deviceOptions(devices: readonly MidiDevice[]): { id: string; label: string }[] {
  return devices.map((device, index) => {
    const twins = devices.filter((other) => other.name === device.name);
    const position = devices.slice(0, index + 1).filter((other) => other.name === device.name);
    return {
      id: device.id,
      label: twins.length > 1 ? `${device.name} (${position.length})` : device.name,
    };
  });
}

function statusText({ status, preferences, active }: MidiState): string {
  switch (status) {
    case 'asking':
      return 'Connecting… If your browser asks, choose Allow.';
    case 'waiting':
      return 'Your browser needs your permission again before it can connect.';
    case 'denied':
      return 'MIDI is blocked for Overtone. Allow it in your browser’s site settings, next to the address bar, then try again.';
    case 'failed':
      return 'Couldn’t connect. Unplug your keyboard, plug it back in, then try again.';
    case 'no-device':
      return preferences.device
        ? `${preferences.device.name} is not connected. Plug it in and it’ll carry on from here.`
        : 'No keyboard found. Plug one in and turn it on.';
    case 'on':
      return active.length === 1
        ? `Connected to ${active[0]?.name}`
        : `Connected to ${active.length} devices`;
    default:
      return '';
  }
}

/** Settings → MIDI keyboard. Kept on this device; not there at all without Web MIDI. */
export function MidiSetting() {
  const hydrated = useIsHydrated();
  const { can } = useAuth();
  const midi = useMidi();
  const [heard, setHeard] = useState<number | null>(null);
  const { status, preferences, devices, active } = midi;

  const allowed = hydrated && can('midi') && status !== 'unsupported';
  const connected = status === 'on';
  useMidiNotes((note) => setHeard(note.midi), allowed && connected);

  if (!allowed) return null;

  const { enabled, device, sound } = preferences;
  const ready = connected || status === 'no-device';
  const selected = device ? (active[0]?.id ?? device.id) : ANY;

  const toggle = (next: boolean) => {
    setHeard(null);
    if (next) void getMidi().enable();
    else getMidi().disable();
  };

  const choose = (id: string) => {
    setHeard(null);
    if (id === ANY) getMidi().chooseDevice(null);
    else {
      const picked = devices.find((candidate) => candidate.id === id);
      if (picked) getMidi().chooseDevice(picked);
    }
  };

  return (
    <Card id="midi">
      <h2 className="font-medium">MIDI keyboard</h2>
      <div className="mt-2 flex flex-col gap-4">
        <Switch
          id="midi-enabled"
          label="Use a MIDI keyboard"
          description="Answer scale degrees and dictation by playing the note, in any octave."
          checked={enabled}
          onChange={toggle}
        />

        {enabled ? (
          <>
            <p role="status" className={cn('text-sm', connected && 'text-success')}>
              {connected ? (
                <CheckIcon className="mr-1.5 inline size-4 align-text-bottom" aria-hidden="true" />
              ) : null}
              {statusText(midi)}
            </p>

            {status === 'waiting' || status === 'denied' || status === 'failed' ? (
              <Button variant="outline" onClick={() => void getMidi().enable()}>
                {status === 'waiting' ? 'Connect' : 'Try again'}
              </Button>
            ) : null}

            {ready ? (
              <>
                <div>
                  <label htmlFor="midi-device" className="text-sm font-medium">
                    Keyboard
                  </label>
                  <select
                    id="midi-device"
                    value={selected}
                    onChange={(event) => choose(event.target.value)}
                    className="border-border bg-bg rounded-control mt-1.5 min-h-11 w-full border px-3 text-sm"
                  >
                    <option value={ANY}>Any keyboard</option>
                    {deviceOptions(devices).map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                    {device && !connected ? (
                      <option value={device.id}>{device.name} (not connected)</option>
                    ) : null}
                  </select>
                </div>

                <Switch
                  id="midi-sound"
                  label="Play notes through Overtone"
                  description="Turn this off if your keyboard makes its own sound."
                  checked={sound}
                  onChange={(next) => getMidi().setSound(next)}
                />

                <div className="border-border bg-bg rounded-control border px-3 py-2.5">
                  <h3 className="text-sm font-medium">Play a note to test</h3>
                  <p role="status" className="text-muted mt-0.5 text-sm">
                    {!connected
                      ? 'Connect your keyboard first.'
                      : heard === null
                        ? 'Nothing heard yet.'
                        : `Heard ${noteLabel(noteFromMidi(heard))}`}
                  </p>
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </Card>
  );
}
