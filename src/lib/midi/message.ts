/** What a MIDI message means to the app. Everything else is `null`. */
export type MidiMessage =
  | { type: 'on'; midi: number; velocity: number }
  | { type: 'off'; midi: number }
  /** "All notes off" or "all sound off". */
  | { type: 'all-off' };

const NOTE_OFF = 0x80;
const NOTE_ON = 0x90;
const CONTROL_CHANGE = 0xb0;
const ALL_SOUND_OFF = 120;
const ALL_NOTES_OFF = 123;

/**
 * Reads one message, from any channel. Clock, active sensing, pedals and
 * anything malformed (including data with no status byte) come back `null`.
 */
export function parseMidiMessage(data: ArrayLike<number> | null): MidiMessage | null {
  const status = data?.[0];
  const first = data?.[1];
  const second = data?.[2];
  if (status === undefined || first === undefined || second === undefined) return null;
  if (first > 127 || second > 127) return null;

  switch (status & 0xf0) {
    case NOTE_ON:
      // Many keyboards send velocity 0 instead of a note-off.
      return second === 0
        ? { type: 'off', midi: first }
        : { type: 'on', midi: first, velocity: second };
    case NOTE_OFF:
      return { type: 'off', midi: first };
    case CONTROL_CHANGE:
      return first === ALL_SOUND_OFF || first === ALL_NOTES_OFF ? { type: 'all-off' } : null;
    default:
      return null;
  }
}
