/**
 * MIDI keyboards, over the browser's Web MIDI API. Framework-free: React reads
 * it through `useMidi` and `useMidiNotes`.
 *
 * The browser's permission prompt only ever follows a tap. `enable()` may
 * prompt; loading a page connects only if permission is already granted.
 */

import { parseMidiMessage } from './message';
import {
  DEFAULT_MIDI_PREFERENCES,
  readMidiPreferences,
  writeMidiPreferences,
  type MidiDevice,
  type MidiPreferences,
} from './preferences';

export type MidiStatus =
  | 'unsupported'
  | 'off'
  /** Turned on, but connecting could prompt, so it needs a tap first. */
  | 'waiting'
  | 'asking'
  | 'denied'
  /** Allowed, but the browser couldn't start MIDI. */
  | 'failed'
  | 'no-device'
  | 'on';

export interface MidiState {
  status: MidiStatus;
  preferences: MidiPreferences;
  /** Everything plugged in. */
  devices: readonly MidiDevice[];
  /** The ones being listened to: the chosen device, or all of them. */
  active: readonly MidiDevice[];
}

export interface MidiNote {
  midi: number;
  velocity: number;
  /** When it was played, in ms on the page's clock. */
  time: number;
}

type NoteListener = (note: MidiNote) => void;

export const SERVER_MIDI_STATE: MidiState = {
  status: 'off',
  preferences: DEFAULT_MIDI_PREFERENCES,
  devices: [],
  active: [],
};

function toDevice(input: MIDIInput): MidiDevice {
  return {
    id: input.id,
    name: input.name?.trim() || 'MIDI keyboard',
    manufacturer: input.manufacturer?.trim() ?? '',
  };
}

function isRefusal(cause: unknown): boolean {
  const name = cause instanceof Error || cause instanceof DOMException ? cause.name : '';
  return name === 'NotAllowedError' || name === 'SecurityError';
}

export class MidiController {
  private state: MidiState;
  private access: MIDIAccess | null = null;
  private permission: PermissionStatus | null = null;
  /** Bumped by every connect and disconnect, so a late answer can tell it's stale. */
  private attempt = 0;
  private connecting = false;
  private restored = false;

  private readonly listeners = new Set<() => void>();
  private readonly noteListeners = new Set<NoteListener>();
  private readonly attached = new Map<MIDIInput, (event: MIDIMessageEvent) => void>();
  /** Keys that are down, with the input holding each. */
  private readonly held = new Map<number, MIDIInput>();

  constructor() {
    const preferences = readMidiPreferences();
    this.state = {
      status: !this.isSupported() ? 'unsupported' : preferences.enabled ? 'asking' : 'off',
      preferences,
      devices: [],
      active: [],
    };
  }

  isSupported(): boolean {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  readonly getState = (): MidiState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    void this.restore();
    return () => this.listeners.delete(listener);
  };

  onNote(listener: NoteListener): () => void {
    this.noteListeners.add(listener);
    void this.restore();
    return () => this.noteListeners.delete(listener);
  }

  /** Turns MIDI on. Call it from a tap: the browser may ask for permission. */
  async enable(): Promise<void> {
    if (!this.isSupported()) return;
    this.restored = true;
    this.prefer({ enabled: true });
    if (this.access || this.connecting) return;
    await this.connect();
    await this.watchPermission();
  }

  disable(): void {
    this.prefer({ enabled: false });
    this.disconnect();
    if (this.isSupported()) this.update({ status: 'off' });
  }

  /** `null` for any device. */
  chooseDevice(device: MidiPreferences['device']): void {
    this.prefer({ device: device && { id: device.id, name: device.name } });
    this.refresh();
  }

  setSound(sound: boolean): void {
    this.prefer({ sound });
  }

  dispose(): void {
    this.disconnect();
    this.permission?.removeEventListener('change', this.onPermissionChange);
    this.permission = null;
    this.listeners.clear();
    this.noteListeners.clear();
  }

  /** Reconnects after a page load, if that can't prompt. Runs once. */
  private async restore(): Promise<void> {
    if (this.restored || !this.isSupported() || !this.state.preferences.enabled) return;
    this.restored = true;
    const attempt = this.attempt;
    const permission = await this.watchPermission();
    if (attempt !== this.attempt) return;
    if (permission === 'granted') await this.connect();
    else this.update({ status: permission === 'denied' ? 'denied' : 'waiting' });
  }

  private async connect(): Promise<void> {
    const attempt = ++this.attempt;
    this.connecting = true;
    this.update({ status: 'asking' });
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      if (attempt !== this.attempt) return;
      this.connecting = false;
      this.access = access;
      access.addEventListener('statechange', this.refresh);
      this.refresh();
    } catch (cause) {
      if (attempt !== this.attempt) return;
      this.connecting = false;
      this.update({ status: isRefusal(cause) ? 'denied' : 'failed' });
    }
  }

  private disconnect(): void {
    this.attempt += 1;
    this.connecting = false;
    this.access?.removeEventListener('statechange', this.refresh);
    this.access = null;
    for (const input of [...this.attached.keys()]) this.detach(input);
    this.update({ devices: [], active: [] });
  }

  /** The permission's state, or `null` where the browser won't say. */
  private async watchPermission(): Promise<PermissionState | null> {
    try {
      if (!this.permission) {
        const permission = await navigator.permissions.query({ name: 'midi' });
        this.permission ??= permission;
        this.permission.addEventListener('change', this.onPermissionChange);
      }
      return this.permission.state;
    } catch {
      return null;
    }
  }

  /** Allowed or blocked from the browser's own site settings. */
  private readonly onPermissionChange = () => {
    if (!this.state.preferences.enabled || this.connecting) return;
    const state = this.permission?.state;
    if (state === 'granted' && !this.access) void this.connect();
    else if (state === 'denied') {
      this.disconnect();
      this.update({ status: 'denied' });
    }
  };

  /** Matches the listeners to what's plugged in and what's chosen. */
  private readonly refresh = () => {
    if (!this.access) return;
    const inputs: MIDIInput[] = [];
    // Some browsers keep unplugged devices in the list.
    this.access.inputs.forEach((input) => {
      if (input.state === 'connected') inputs.push(input);
    });

    const chosen = this.state.preferences.device;
    // Ids can change when a device is plugged back in; its name doesn't.
    const match =
      chosen &&
      (inputs.find((input) => input.id === chosen.id) ??
        inputs.find((input) => toDevice(input).name === chosen.name));
    const wanted = chosen ? (match ? [match] : []) : inputs;

    for (const input of [...this.attached.keys()]) {
      if (!wanted.includes(input)) this.detach(input);
    }
    for (const input of wanted) this.attach(input);

    this.update({
      status: wanted.length > 0 ? 'on' : 'no-device',
      devices: inputs.map(toDevice),
      active: wanted.map(toDevice),
    });
  };

  private attach(input: MIDIInput): void {
    if (this.attached.has(input)) return;
    const onMessage = (event: MIDIMessageEvent) => this.receive(input, event);
    this.attached.set(input, onMessage);
    input.addEventListener('midimessage', onMessage);
    // Listening this way doesn't open the port by itself.
    void input.open().catch(() => undefined);
  }

  private detach(input: MIDIInput): void {
    const onMessage = this.attached.get(input);
    if (!onMessage) return;
    this.attached.delete(input);
    input.removeEventListener('midimessage', onMessage);
    this.release(input);
    if (input.state === 'connected') void input.close().catch(() => undefined);
  }

  /** Forgets an input's held keys: an unplugged keyboard never sends the note-offs. */
  private release(input: MIDIInput): void {
    for (const [midi, holder] of this.held) if (holder === input) this.held.delete(midi);
  }

  private receive(input: MIDIInput, event: MIDIMessageEvent): void {
    const message = parseMidiMessage(event.data);
    if (!message) return;
    if (message.type === 'all-off') {
      this.release(input);
      return;
    }
    if (message.type === 'off') {
      this.held.delete(message.midi);
      return;
    }
    // Also covers a keyboard that sends each note on two channels or ports.
    if (this.held.has(message.midi)) return;
    this.held.set(message.midi, input);

    const note: MidiNote = {
      midi: message.midi,
      velocity: message.velocity,
      time: event.timeStamp || performance.now(),
    };
    for (const listener of [...this.noteListeners]) listener(note);
  }

  private prefer(patch: Partial<MidiPreferences>): void {
    const preferences = { ...this.state.preferences, ...patch };
    writeMidiPreferences(preferences);
    this.update({ preferences });
  }

  private update(patch: Partial<MidiState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of [...this.listeners]) listener();
  }
}

let shared: MidiController | null = null;

/** The app's one controller. Browser only. */
export function getMidi(): MidiController {
  shared ??= new MidiController();
  return shared;
}

/** For tests: the next `getMidi()` starts as a fresh page load would. */
export function resetMidi(): void {
  shared?.dispose();
  shared = null;
}
