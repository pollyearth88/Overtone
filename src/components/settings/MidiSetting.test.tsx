import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MidiSetting } from './MidiSetting';
import { resetMidi } from '@/lib/midi/controller';
import {
  FakeAccess,
  FakeInput,
  FakePermission,
  installFakeMidi,
  removeFakeMidi,
} from '@/lib/midi/testing';

const main = () => screen.getByRole('switch', { name: 'Use a MIDI keyboard' });

beforeEach(() => {
  localStorage.clear();
  resetMidi();
});
afterEach(removeFakeMidi);

describe('MidiSetting', () => {
  it('isn’t there without Web MIDI', () => {
    const { container } = render(<MidiSetting />);
    expect(container).toBeEmptyDOMElement();
  });

  it('starts off, and shows nothing else until it’s turned on', () => {
    const { request } = installFakeMidi({});
    render(<MidiSetting />);
    expect(main()).not.toBeChecked();
    expect(screen.queryByLabelText('Keyboard')).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('connects, names the device and shows the note it heard', async () => {
    const input = new FakeInput('a', 'Keystation');
    const access = new FakeAccess();
    installFakeMidi({ access });
    render(<MidiSetting />);
    await userEvent.click(main());
    expect(await screen.findByText(/^No keyboard found/)).toBeVisible();
    expect(screen.getByText('Connect your keyboard first.')).toBeVisible();

    act(() => access.plug(input));
    expect(screen.getByText('Connected to Keystation')).toBeVisible();
    act(() => input.press(63));
    expect(screen.getByText('Heard E♭4')).toHaveAttribute('role', 'status');

    await userEvent.click(main());
    expect(screen.queryByText(/Heard/)).toBeNull();
    expect(input.listening).toBe(0);
  });

  it('keeps an unplugged choice, and says it’s not connected', async () => {
    const input = new FakeInput('a', 'Keystation');
    const access = new FakeAccess([input, new FakeInput('b', 'Pads'), new FakeInput('c', 'Pads')]);
    installFakeMidi({ access });
    render(<MidiSetting />);
    await userEvent.click(main());
    const picker = await screen.findByLabelText('Keyboard');
    expect([...picker.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      'Any keyboard',
      'Keystation',
      'Pads (1)',
      'Pads (2)',
    ]);
    await userEvent.selectOptions(picker, 'Keystation');
    act(() => access.unplug(input));
    expect(screen.getByText(/^Keystation is not connected/)).toBeVisible();
    expect(picker).toHaveDisplayValue('Keystation (not connected)');

    act(() => access.plug(new FakeInput('z', 'Keystation')));
    expect(picker).toHaveDisplayValue('Keystation');
  });

  it('explains a refusal without asking again by itself', async () => {
    const { request } = installFakeMidi({
      permission: new FakePermission('prompt'),
      request: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
    });
    render(<MidiSetting />);
    await userEvent.click(main());
    expect(await screen.findByText(/^MIDI is blocked for Overtone/)).toBeVisible();
    expect(request).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('waits for a tap when connecting could prompt', async () => {
    localStorage.setItem('overtone:midi', JSON.stringify({ enabled: true }));
    const { request } = installFakeMidi({ permission: new FakePermission('prompt') });
    render(<MidiSetting />);
    const connect = await screen.findByRole('button', { name: 'Connect' });
    expect(request).not.toHaveBeenCalled();
    await userEvent.click(connect);
    expect(await screen.findByText(/^No keyboard found/)).toBeVisible();
  });

  it('remembers the sound switch on this device', async () => {
    installFakeMidi({});
    render(<MidiSetting />);
    await userEvent.click(main());
    const sound = await screen.findByRole('switch', { name: 'Play notes through Overtone' });
    expect(sound).toBeChecked();
    await userEvent.click(sound);
    expect(sound).not.toBeChecked();
    expect(localStorage.getItem('overtone:midi')).toContain('"sound":false');
  });
});
