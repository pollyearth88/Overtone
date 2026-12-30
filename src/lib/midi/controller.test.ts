import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MidiController, type MidiNote } from './controller';
import { parseMidiMessage } from './message';
import { parseMidiPreferences, type MidiPreferences } from './preferences';
import { FakeAccess, FakeInput, FakePermission, installFakeMidi, removeFakeMidi } from './testing';

const stored = new Map<string, string>();
const save = (preferences: Partial<MidiPreferences>) =>
  stored.set('overtone:midi', JSON.stringify(preferences));
const saved = () => parseMidiPreferences(JSON.parse(stored.get('overtone:midi') ?? 'null'));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const refusal = () => Promise.reject(new DOMException('no', 'NotAllowedError'));

/** A controller with something watching it, as on any screen that uses MIDI. */
function mount() {
  const midi = new MidiController();
  const heard: number[] = [];
  midi.subscribe(() => {});
  midi.onNote((note) => heard.push(note.midi));
  return { midi, heard, status: () => midi.getState().status };
}

beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
});

afterEach(() => {
  removeFakeMidi();
  vi.unstubAllGlobals();
});

describe('parseMidiMessage', () => {
  it.each([
    ['note on', [0x90, 60, 100], { type: 'on', midi: 60, velocity: 100 }],
    ['note on, channel 16', [0x9f, 61, 1], { type: 'on', midi: 61, velocity: 1 }],
    ['note on at velocity 0', [0x90, 60, 0], { type: 'off', midi: 60 }],
    ['note off', [0x83, 60, 64], { type: 'off', midi: 60 }],
    ['all notes off', [0xb0, 123, 0], { type: 'all-off' }],
    ['clock', [0xf8], null],
    ['active sensing', [0xfe], null],
    ['sustain pedal', [0xb0, 64, 127], null],
    ['pitch bend', [0xe0, 0, 64], null],
    ['aftertouch', [0xd0, 50], null],
    ['sysex', [0xf0, 0x7e, 0x7f, 0xf7], null],
    ['running status', [60, 100], null],
    ['running status, three bytes', [60, 100, 62], null],
    ['a cut-off note', [0x90, 60], null],
    ['a data byte out of range', [0x90, 200, 100], null],
    ['nothing', [], null],
    ['no data', null, null],
  ])('%s', (_, bytes, expected) => {
    expect(parseMidiMessage(bytes)).toEqual(expected);
  });
});

describe('parseMidiPreferences', () => {
  it('falls back field by field', () => {
    expect(parseMidiPreferences('junk')).toEqual({ enabled: false, device: null, sound: true });
    expect(parseMidiPreferences({ enabled: true, device: { id: 4 }, sound: false })).toEqual({
      enabled: true,
      device: null,
      sound: false,
    });
  });
});

describe('asking for permission', () => {
  it('is unsupported without Web MIDI, and enabling does nothing', async () => {
    const { midi, status } = mount();
    expect(status()).toBe('unsupported');
    await midi.enable();
    midi.disable();
    expect(status()).toBe('unsupported');
  });

  it('never asks until it is turned on, and then not for sysex', async () => {
    const { request } = installFakeMidi({ permission: new FakePermission('granted') });
    const { midi, status } = mount();
    await settle();
    expect(status()).toBe('off');
    expect(request).not.toHaveBeenCalled();

    const enabling = midi.enable();
    // Before any await, so the browser still counts it as the user's tap.
    expect(request).toHaveBeenCalledExactlyOnceWith({ sysex: false });
    await enabling;
    expect(status()).toBe('no-device');
    expect(saved().enabled).toBe(true);
  });

  it('reconnects on load when permission is already granted', async () => {
    save({ enabled: true });
    const { request } = installFakeMidi({
      access: new FakeAccess([new FakeInput('a', 'Keystation')]),
      permission: new FakePermission('granted'),
    });
    const { status } = mount();
    await settle();
    expect(request).toHaveBeenCalledOnce();
    expect(status()).toBe('on');
  });

  it.each([
    ['would prompt', new FakePermission('prompt'), 'waiting'],
    ['was denied', new FakePermission('denied'), 'denied'],
    ['can’t be checked', null, 'waiting'],
  ])('doesn’t ask on load when permission %s', async (_, permission, expected) => {
    save({ enabled: true });
    const { request } = installFakeMidi({ permission });
    const { midi, status } = mount();
    await settle();
    expect(request).not.toHaveBeenCalled();
    expect(status()).toBe(expected);

    await midi.enable();
    expect(request).toHaveBeenCalledOnce();
    expect(status()).toBe('no-device');
  });

  it('settles on denied when refused, and connects if it’s allowed later', async () => {
    const permission = new FakePermission('prompt');
    const access = new FakeAccess([new FakeInput('a', 'Keystation')]);
    const { request } = installFakeMidi({ access, permission, request: refusal });
    const { midi, status } = mount();
    await midi.enable();
    expect(status()).toBe('denied');
    expect(request).toHaveBeenCalledOnce();

    request.mockImplementation(async () => access);
    permission.set('granted');
    await settle();
    expect(status()).toBe('on');

    permission.set('denied');
    expect(status()).toBe('denied');
    expect(access.listening).toBe(0);
  });

  it('tells a failure apart from a refusal', async () => {
    installFakeMidi({
      request: () => Promise.reject(new DOMException('broken', 'InvalidStateError')),
    });
    const { midi, status } = mount();
    await midi.enable();
    expect(status()).toBe('failed');
  });

  it('stays off when it’s turned off while the browser is asking', async () => {
    const access = new FakeAccess([new FakeInput('a', 'Keystation')]);
    let allow = () => {};
    installFakeMidi({
      request: () => new Promise((resolve) => (allow = () => resolve(access))),
    });
    const { midi, status } = mount();
    const enabling = midi.enable();
    expect(status()).toBe('asking');
    midi.disable();
    allow();
    await enabling;
    expect(status()).toBe('off');
    expect(access.listening).toBe(0);
  });
});

describe('notes', () => {
  it('reports each press once, on any channel, however long it’s held', async () => {
    const input = new FakeInput('a', 'Keystation');
    installFakeMidi({ access: new FakeAccess([input]) });
    const { midi, heard } = mount();
    await midi.enable();

    input.send([0x90, 60, 100]);
    input.send([0x90, 60, 100]);
    // The same key on a second channel, as split and layered keyboards send.
    input.send([0x91, 60, 100]);
    expect(heard).toEqual([60]);
    input.send([0x90, 60, 0]);
    input.send([0x95, 60, 100]);
    input.send([0xb5, 123, 0]);
    input.send([0x95, 60, 100]);
    expect(heard).toEqual([60, 60, 60]);
  });

  it('gives two listeners the same notes, and stops the one that leaves', async () => {
    const input = new FakeInput('a', 'Keystation');
    installFakeMidi({ access: new FakeAccess([input]) });
    const midi = new MidiController();
    const first: MidiNote[] = [];
    const second: MidiNote[] = [];
    const leave = midi.onNote((note) => first.push(note));
    midi.onNote((note) => second.push(note));
    await midi.enable();

    input.press(60, 1234);
    leave();
    input.press(62);
    expect(first).toEqual([{ midi: 60, velocity: 100, time: 1234 }]);
    expect(second.map((note) => note.midi)).toEqual([60, 62]);
  });

  it('lets go of every listener when turned off, and works again when turned on', async () => {
    const input = new FakeInput('a', 'Keystation');
    const access = new FakeAccess([input]);
    installFakeMidi({ access });
    const { midi, heard, status } = mount();
    await midi.enable();
    midi.disable();
    expect(status()).toBe('off');
    expect([input.listening, access.listening, input.connection]).toEqual([0, 0, 'closed']);
    expect(saved().enabled).toBe(false);
    input.press(60);

    await midi.enable();
    expect([input.listening, access.listening]).toEqual([1, 1]);
    input.press(62);
    expect(heard).toEqual([62]);
  });
});

describe('plugging in and out', () => {
  it('follows the list, and forgets keys held when a keyboard is pulled out', async () => {
    const input = new FakeInput('a', 'Keystation');
    const access = new FakeAccess();
    installFakeMidi({ access });
    const { midi, heard, status } = mount();
    await midi.enable();
    expect(status()).toBe('no-device');

    access.plug(input);
    expect(status()).toBe('on');
    expect(midi.getState().devices).toEqual([
      { id: 'a', name: 'Keystation', manufacturer: 'Acme' },
    ]);
    input.send([0x90, 60, 100]);

    access.unplug(input);
    expect(status()).toBe('no-device');
    expect(midi.getState().devices).toEqual([]);
    access.plug(input);
    input.send([0x90, 60, 100]);
    expect(heard).toEqual([60, 60]);
    expect(input.listening).toBe(1);
  });

  it('listens only to the chosen device, and finds it again under a new id', async () => {
    const chosen = new FakeInput('a', 'Keystation');
    const other = new FakeInput('b', 'Drum pads');
    const access = new FakeAccess([chosen, other]);
    installFakeMidi({ access });
    const { midi, heard, status } = mount();
    await midi.enable();
    midi.chooseDevice({ id: 'a', name: 'Keystation' });
    other.press(40);
    chosen.press(60);
    expect(heard).toEqual([60]);

    access.unplug(chosen);
    expect(status()).toBe('no-device');
    expect(saved().device).toEqual({ id: 'a', name: 'Keystation' });
    other.press(40);

    const returned = new FakeInput('z', 'Keystation');
    access.plug(returned);
    expect(status()).toBe('on');
    returned.press(62);
    expect(heard).toEqual([60, 62]);

    midi.chooseDevice(null);
    other.press(40);
    expect(heard).toEqual([60, 62, 40]);
  });
});
