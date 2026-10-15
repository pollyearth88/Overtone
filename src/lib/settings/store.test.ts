/**
 * The settings store: persistence, the profile hand-off, and the one rule that
 * protects the drill (never zero instruments).
 *
 * A localStorage shim is installed on `globalThis` rather than running this in
 * jsdom, because the store's only environment dependency *is* localStorage and
 * the rest of the suite's logic tests run in node. The shim can also be made to
 * throw, which is how the private-mode path gets covered — jsdom would not do
 * that on request.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Shim {
  store: Map<string, string>;
  throwOnWrite: boolean;
  throwOnRead: boolean;
}

const shim: Shim = { store: new Map(), throwOnWrite: false, throwOnRead: false };

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem(key: string) {
      if (shim.throwOnRead) throw new Error('SecurityError');
      return shim.store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      if (shim.throwOnWrite) throw new Error('QuotaExceededError');
      shim.store.set(key, value);
    },
    removeItem(key: string) {
      shim.store.delete(key);
    },
  },
});

const { currentSettings, setSettingsRemoteSink, toggleInstrument, useSettingsStore } =
  await import('./store');
const { DEFAULT_USER_SETTINGS } = await import('./types');
import type { UserSettings } from './types';

const KEY = 'overtone:settings';

function stored(): Record<string, unknown> | null {
  const raw = shim.store.get(KEY);
  return raw === undefined ? null : (JSON.parse(raw) as Record<string, unknown>);
}

beforeEach(() => {
  shim.store.clear();
  shim.throwOnWrite = false;
  shim.throwOnRead = false;
  setSettingsRemoteSink(null);
  useSettingsStore.setState({ settings: DEFAULT_USER_SETTINGS, hydrated: false });
});

describe('hydrate', () => {
  it('starts from the defaults when nothing is stored', () => {
    useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_USER_SETTINGS);
    expect(useSettingsStore.getState().hydrated).toBe(true);
  });

  it('reads what was stored', () => {
    shim.store.set(KEY, JSON.stringify({ ...DEFAULT_USER_SETTINGS, autoAdvance: false }));
    useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings.autoAdvance).toBe(false);
  });

  it('survives unparseable storage', () => {
    shim.store.set(KEY, 'not json');
    useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_USER_SETTINGS);
  });

  it('survives storage that throws, as in private mode', () => {
    shim.throwOnRead = true;
    useSettingsStore.getState().hydrate();
    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_USER_SETTINGS);
  });

  it('only does the work once', () => {
    useSettingsStore.getState().hydrate();
    shim.store.set(KEY, JSON.stringify({ ...DEFAULT_USER_SETTINGS, autoAdvance: false }));
    useSettingsStore.getState().hydrate();
    // Already hydrated, so the later write is not picked up — `adoptRemote` is
    // the only thing that replaces settings after hydration.
    expect(useSettingsStore.getState().settings.autoAdvance).toBe(true);
  });
});

describe('update', () => {
  it('applies a patch and persists it immediately', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().update({ autoAdvanceMs: 2000 });

    expect(useSettingsStore.getState().settings.autoAdvanceMs).toBe(2000);
    expect(stored()?.autoAdvanceMs).toBe(2000);
  });

  it('leaves the other fields alone', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().update({ autoAdvance: false });

    expect(useSettingsStore.getState().settings.cadenceGapMs).toBe(
      DEFAULT_USER_SETTINGS.cadenceGapMs,
    );
  });

  it('skips a no-op change, so the database is not churned', () => {
    useSettingsStore.getState().hydrate();
    const sink = vi.fn(async () => undefined);
    setSettingsRemoteSink(sink);

    useSettingsStore.getState().update({ autoAdvance: DEFAULT_USER_SETTINGS.autoAdvance });

    expect(sink).not.toHaveBeenCalled();
  });

  it('pushes to the profile when signed in', () => {
    useSettingsStore.getState().hydrate();
    // Typed through the sink signature, so `mock.calls[0][0]` is the settings
    // object rather than `never` — `vi.fn(async () => undefined)` infers a
    // zero-argument tuple.
    const sink = vi.fn<(settings: UserSettings) => Promise<void>>(async () => undefined);
    setSettingsRemoteSink(sink);

    useSettingsStore.getState().update({ autoAdvance: false });

    expect(sink).toHaveBeenCalledTimes(1);
    expect(sink.mock.calls[0]?.[0]).toMatchObject({ autoAdvance: false });
  });

  /**
   * A settings change has to take effect whether or not the network
   * cooperates. The localStorage copy means nothing is lost, and the next
   * change tries again.
   */
  it('still applies the change when the push fails', async () => {
    useSettingsStore.getState().hydrate();
    setSettingsRemoteSink(() => Promise.reject(new Error('offline')));

    useSettingsStore.getState().update({ autoAdvance: false });
    await Promise.resolve();

    expect(useSettingsStore.getState().settings.autoAdvance).toBe(false);
    expect(stored()?.autoAdvance).toBe(false);
  });

  it('still applies the change when storage is full', () => {
    useSettingsStore.getState().hydrate();
    shim.throwOnWrite = true;

    useSettingsStore.getState().update({ autoAdvance: false });

    // In memory for this session, which beats refusing the change.
    expect(useSettingsStore.getState().settings.autoAdvance).toBe(false);
  });
});

describe('adoptRemote', () => {
  it('takes the profile settings, because the server is the shared truth', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().adoptRemote({ autoAdvance: false, cadenceGapMs: 800 });

    expect(useSettingsStore.getState().settings.autoAdvance).toBe(false);
    expect(useSettingsStore.getState().settings.cadenceGapMs).toBe(800);
  });

  it('writes what it adopted to localStorage', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().adoptRemote({ autoAdvance: false });
    expect(stored()?.autoAdvance).toBe(false);
  });

  /**
   * The case that makes a first sign-in carry local preferences *up* rather
   * than wiping them: a brand-new account has `settings = '{}'`.
   */
  it('keeps the local settings when the profile has never stored any', () => {
    shim.store.set(KEY, JSON.stringify({ ...DEFAULT_USER_SETTINGS, autoAdvanceMs: 2500 }));
    useSettingsStore.getState().hydrate();

    useSettingsStore.getState().adoptRemote({});

    expect(useSettingsStore.getState().settings.autoAdvanceMs).toBe(2500);
  });

  it('keeps the local settings when the column is null', () => {
    shim.store.set(KEY, JSON.stringify({ ...DEFAULT_USER_SETTINGS, autoAdvanceMs: 2500 }));
    useSettingsStore.getState().hydrate();

    useSettingsStore.getState().adoptRemote(null);

    expect(useSettingsStore.getState().settings.autoAdvanceMs).toBe(2500);
  });

  it('does not push back what it just adopted', () => {
    useSettingsStore.getState().hydrate();
    const sink = vi.fn(async () => undefined);
    setSettingsRemoteSink(sink);

    useSettingsStore.getState().adoptRemote({ autoAdvance: false });

    expect(sink).not.toHaveBeenCalled();
  });

  it('marks the store hydrated even when it changes nothing', () => {
    useSettingsStore.setState({ hydrated: false });
    useSettingsStore.getState().adoptRemote({});
    expect(useSettingsStore.getState().hydrated).toBe(true);
  });
});

describe('toggleInstrument', () => {
  it('removes an instrument', () => {
    useSettingsStore.getState().hydrate();
    toggleInstrument('flute');
    expect(useSettingsStore.getState().settings.instruments).not.toContain('flute');
  });

  it('adds one back', () => {
    useSettingsStore.getState().hydrate();
    toggleInstrument('flute');
    toggleInstrument('flute');
    expect(useSettingsStore.getState().settings.instruments).toContain('flute');
  });

  /**
   * A drill with no instruments cannot generate a question at all, so the last
   * one has to stay. The Settings UI disables the control too; this is the
   * backstop.
   */
  it('refuses to empty the list', () => {
    useSettingsStore.setState({
      settings: { ...DEFAULT_USER_SETTINGS, instruments: ['piano'] },
      hydrated: true,
    });

    toggleInstrument('piano');

    expect(useSettingsStore.getState().settings.instruments).toEqual(['piano']);
  });
});

describe('reset', () => {
  it('goes back to the defaults and persists them', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().update({ autoAdvance: false, cadenceGapMs: 900 });

    useSettingsStore.getState().reset();

    expect(useSettingsStore.getState().settings).toEqual(DEFAULT_USER_SETTINGS);
    expect(stored()?.cadenceGapMs).toBe(DEFAULT_USER_SETTINGS.cadenceGapMs);
  });
});

describe('currentSettings', () => {
  /**
   * How the drill store reads preferences: outside React, synchronously, at
   * the moment a session starts. It has to hydrate on demand, or a session
   * started before any component mounted would silently use the defaults.
   */
  it('hydrates on demand', () => {
    shim.store.set(KEY, JSON.stringify({ ...DEFAULT_USER_SETTINGS, autoAdvance: false }));
    expect(useSettingsStore.getState().hydrated).toBe(false);

    expect(currentSettings().autoAdvance).toBe(false);
    expect(useSettingsStore.getState().hydrated).toBe(true);
  });

  it('returns the live values afterwards', () => {
    useSettingsStore.getState().hydrate();
    useSettingsStore.getState().update({ cadenceGapMs: 700 });
    expect(currentSettings().cadenceGapMs).toBe(700);
  });
});
