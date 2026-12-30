'use client';

import { useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { getMidi, SERVER_MIDI_STATE, type MidiNote, type MidiState } from './controller';

const subscribe = (listener: () => void) => getMidi().subscribe(listener);
const getSnapshot = () => getMidi().getState();
const getServerSnapshot = () => SERVER_MIDI_STATE;

export function useMidi(): MidiState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Calls `handler` for each key pressed, while `enabled` and the tab is showing. */
export function useMidiNotes(handler: (note: MidiNote) => void, enabled = true): void {
  const onNote = useEffectEvent((note: MidiNote) => {
    // Someone playing into another app shouldn't be answering questions here.
    if (!document.hidden) handler(note);
  });

  useEffect(() => {
    if (!enabled) return;
    return getMidi().onNote((note) => onNote(note));
  }, [enabled]);
}
