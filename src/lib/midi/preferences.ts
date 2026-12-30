/**
 * Whether this browser uses a MIDI keyboard, and which. Kept apart from
 * `UserSettings`, which sync: a keyboard plugged into one computer means
 * nothing to the others.
 */

const STORAGE_KEY = 'overtone:midi';

export interface MidiDevice {
  id: string;
  name: string;
  manufacturer: string;
}

export interface MidiPreferences {
  enabled: boolean;
  /** `null` listens to whatever is plugged in. */
  device: Pick<MidiDevice, 'id' | 'name'> | null;
  /** Play the notes in the app too, for keyboards that make no sound. */
  sound: boolean;
}

export const DEFAULT_MIDI_PREFERENCES: MidiPreferences = {
  enabled: false,
  device: null,
  sound: true,
};

export function parseMidiPreferences(raw: unknown): MidiPreferences {
  if (typeof raw !== 'object' || raw === null) return DEFAULT_MIDI_PREFERENCES;
  const { enabled, device, sound } = raw as Record<string, unknown>;
  const { id, name } = (typeof device === 'object' && device !== null ? device : {}) as Record<
    string,
    unknown
  >;
  return {
    enabled: enabled === true,
    device: typeof id === 'string' && typeof name === 'string' ? { id, name } : null,
    sound: sound !== false,
  };
}

export function readMidiPreferences(): MidiPreferences {
  try {
    return parseMidiPreferences(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return DEFAULT_MIDI_PREFERENCES;
  }
}

export function writeMidiPreferences(preferences: MidiPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage blocked or full. The choice still holds until the page closes.
  }
}
