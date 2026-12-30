/** A pretend Web MIDI for unit and component tests. */

import { vi } from 'vitest';

export class FakeInput extends EventTarget {
  readonly type = 'input';
  readonly version = '1';
  readonly onmidimessage = null;
  readonly onstatechange = null;
  state: MIDIPortDeviceState = 'connected';
  connection: MIDIPortConnectionState = 'closed';
  /** `midimessage` listeners currently attached. */
  listening = 0;

  constructor(
    readonly id: string,
    readonly name: string,
    readonly manufacturer = 'Acme',
  ) {
    super();
  }

  override addEventListener(...args: Parameters<EventTarget['addEventListener']>): void {
    this.listening += 1;
    super.addEventListener(...args);
  }

  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>): void {
    this.listening -= 1;
    super.removeEventListener(...args);
  }

  async open(): Promise<MIDIPort> {
    this.connection = 'open';
    return this;
  }

  async close(): Promise<MIDIPort> {
    this.connection = 'closed';
    return this;
  }

  /** `at` sets when it was played, in ms. */
  send(bytes: readonly number[], at?: number): void {
    const event = Object.assign(new Event('midimessage'), { data: new Uint8Array(bytes) });
    if (at !== undefined) Object.defineProperty(event, 'timeStamp', { value: at });
    this.dispatchEvent(event);
  }

  press(midi: number, at?: number): void {
    this.send([0x90, midi, 100], at);
    this.send([0x80, midi, 0], at);
  }
}

export class FakeAccess extends EventTarget {
  readonly inputs = new Map<string, FakeInput>();
  readonly outputs = new Map<string, MIDIOutput>();
  readonly onstatechange = null;
  readonly sysexEnabled = false;
  listening = 0;

  constructor(inputs: readonly FakeInput[] = []) {
    super();
    for (const input of inputs) this.inputs.set(input.id, input);
  }

  override addEventListener(...args: Parameters<EventTarget['addEventListener']>): void {
    this.listening += 1;
    super.addEventListener(...args);
  }

  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>): void {
    this.listening -= 1;
    super.removeEventListener(...args);
  }

  plug(input: FakeInput): void {
    input.state = 'connected';
    this.inputs.set(input.id, input);
    this.dispatchEvent(new Event('statechange'));
  }

  unplug(input: FakeInput): void {
    input.state = 'disconnected';
    this.dispatchEvent(new Event('statechange'));
  }
}

export class FakePermission extends EventTarget {
  readonly name = 'midi';
  readonly onchange = null;
  constructor(public state: PermissionState) {
    super();
  }

  set(state: PermissionState): void {
    this.state = state;
    this.dispatchEvent(new Event('change'));
  }
}

/** Puts the fake on `navigator`. `permission: null` is a browser that can't be asked. */
export function installFakeMidi(options: {
  access?: FakeAccess;
  permission?: FakePermission | null;
  request?: () => Promise<unknown>;
}) {
  const access = options.access ?? new FakeAccess();
  const request = vi.fn(options.request ?? (async () => access));
  const { permission = null } = options;
  Object.defineProperty(navigator, 'requestMIDIAccess', { value: request, configurable: true });
  Object.defineProperty(navigator, 'permissions', {
    value: {
      query: async () => {
        if (!permission) throw new TypeError('midi is not a permission here');
        return permission;
      },
    },
    configurable: true,
  });
  return { access, request };
}

export function removeFakeMidi(): void {
  Reflect.deleteProperty(navigator, 'requestMIDIAccess');
  Reflect.deleteProperty(navigator, 'permissions');
}
