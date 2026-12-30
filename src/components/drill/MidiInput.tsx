'use client';

import { useRef } from 'react';

import { useAuth } from '@/components/auth/AuthProvider';
import { Chip } from '@/components/ui/Chip';
import { useMidi, useMidiNotes } from '@/lib/midi/useMidi';
import { noteFromMidi } from '@/lib/theory/notes';

/** Notes closer together than this are one chord, or a key bouncing. Only the first answers. */
const CHORD_MS = 80;

/** Whether the page may make sound yet. Notes sent before then would all sound at once later. */
function canSound(): boolean {
  return navigator.userActivation?.hasBeenActive ?? true;
}

export interface MidiInputProps {
  onNote: (note: string, options: { sound: boolean; answers: boolean }) => void;
  /** "♭3 isn't unlocked yet", when nothing else on screen is showing it. */
  notice: string | null;
}

/** A MIDI keyboard as an answer pad, with a chip saying it's live. Nothing when there isn't one. */
export function MidiInput({ onNote, notice }: MidiInputProps) {
  const { can } = useAuth();
  const { status, active, preferences } = useMidi();
  const live = can('midi') && status === 'on';
  const lastNoteAt = useRef(-Infinity);

  useMidiNotes(({ midi, time }) => {
    const answers = time - lastNoteAt.current >= CHORD_MS;
    lastNoteAt.current = time;
    onNote(noteFromMidi(midi), { sound: preferences.sound && canSound(), answers });
  }, live);

  if (!live) return null;

  return (
    <div className="flex flex-col items-center gap-1.5">
      {notice === null ? null : (
        <p role="status" aria-live="polite" className="text-muted min-h-4 text-center text-xs">
          {notice}
        </p>
      )}
      <Chip className="max-w-full">
        <span className="truncate leading-4">
          MIDI: {active.length === 1 ? active[0]?.name : `${active.length} devices`}
        </span>
      </Chip>
    </div>
  );
}
