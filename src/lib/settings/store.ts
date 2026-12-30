/**
 * The live settings store.
 *
 * Zustand, like the drill session, because the Settings page writes it and the
 * drill reads it without either rendering the other.
 *
 * Two deliberate choices:
 *
 *  1. **localStorage, not IndexedDB.** Everything else persistent in this app
 *     lives in `LocalStore` on IndexedDB, which is async. Settings are read at
 *     the instant a drill starts, so an async read would mean either a loading
 *     state on the drill or a first session generated with default settings.
 *     Four small fields in localStorage are read synchronously.
 *
 *  2. **The remote write is injected, not imported.** `setRemoteSink` is how
 *     `AuthProvider` connects this store to `profiles.settings`. Importing the
 *     Supabase client here instead would make the store untestable without a
 *     network and would couple settings to auth in the wrong direction —
 *     settings work perfectly well with no account at all.
 */

import { create } from 'zustand';

import type { InstrumentId } from '../audio/instruments';
import {
  DEFAULT_USER_SETTINGS,
  parseUserSettings,
  sameUserSettings,
  type UserSettings,
} from './types';

const STORAGE_KEY = 'overtone:settings';

/** Writes settings to the signed-in user's profile. Null when signed out. */
type RemoteSink = ((settings: UserSettings) => Promise<void>) | null;

let remoteSink: RemoteSink = null;

/**
 * Called by `AuthProvider`: a function while signed in, `null` on sign-out.
 * Set outside the store because it is not state anything renders.
 */
export function setSettingsRemoteSink(sink: RemoteSink): void {
  remoteSink = sink;
}

function readLocal(): UserSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_USER_SETTINGS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? DEFAULT_USER_SETTINGS : parseUserSettings(JSON.parse(raw));
  } catch {
    // Unparseable or blocked (private mode, disabled storage). Defaults are a
    // perfectly good answer; nothing here is worth an error state.
    return DEFAULT_USER_SETTINGS;
  }
}

function writeLocal(settings: UserSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Quota or private mode. The in-memory value still applies for this
    // session, which is better than refusing the change.
  }
}

interface SettingsState {
  settings: UserSettings;
  /** False until `hydrate()` has run, so the UI can avoid flashing defaults. */
  hydrated: boolean;

  /** Read localStorage. Safe to call repeatedly; only the first call does work. */
  hydrate(): void;
  /**
   * Adopt the settings stored on a profile. The server is the shared truth
   * across devices, so it wins over whatever this device had — except that an
   * empty/absent profile value leaves the local ones alone, which is what
   * makes a first sign-in carry local preferences up rather than wiping them.
   */
  adoptRemote(raw: unknown): void;
  /** Change some settings. Writes localStorage immediately and the profile if signed in. */
  update(patch: Partial<UserSettings>): void;
  /** Settings page "reset to defaults". */
  reset(): void;
}

export const useSettingsStore = create<SettingsState>((set, getState) => {
  /** Persist locally now; push to the profile in the background. */
  const persist = (settings: UserSettings) => {
    writeLocal(settings);
    // Not awaited, and failures are swallowed: a settings change must take
    // effect instantly whether or not the network cooperates, and the
    // localStorage copy means nothing is lost if the push fails. The next
    // change tries again.
    void remoteSink?.(settings).catch(() => undefined);
  };

  return {
    settings: DEFAULT_USER_SETTINGS,
    hydrated: false,

    hydrate() {
      if (getState().hydrated) return;
      set({ settings: readLocal(), hydrated: true });
    },

    adoptRemote(raw) {
      // An absent or empty object means the profile has never stored settings
      // — a brand-new account. Keep what this device already had, and let the
      // next `update()` push it up.
      if (typeof raw !== 'object' || raw === null || Object.keys(raw).length === 0) {
        set({ hydrated: true });
        return;
      }

      const incoming = parseUserSettings(raw);
      const { settings } = getState();
      if (sameUserSettings(incoming, settings)) {
        set({ hydrated: true });
        return;
      }

      writeLocal(incoming);
      set({ settings: incoming, hydrated: true });
    },

    update(patch) {
      const next = { ...getState().settings, ...patch };
      if (sameUserSettings(next, getState().settings)) return;
      set({ settings: next });
      persist(next);
    },

    reset() {
      // What they play is a fact about them, not a preference to undo.
      const { plays, experience } = getState().settings;
      const next = { ...DEFAULT_USER_SETTINGS, plays, experience };
      set({ settings: next });
      persist(next);
    },
  };
});

/**
 * Settings outside React — the drill store reads them this way when starting a
 * session, so it does not need the preferences threaded through every caller.
 */
export function currentSettings(): UserSettings {
  const state = useSettingsStore.getState();
  if (!state.hydrated) state.hydrate();
  return useSettingsStore.getState().settings;
}

/** Toggle one instrument, refusing to leave the list empty. */
export function toggleInstrument(id: InstrumentId): void {
  const { settings, update } = useSettingsStore.getState();
  const has = settings.instruments.includes(id);

  // The last instrument cannot be turned off: a drill with none cannot
  // generate a question. The Settings UI disables the control to explain why,
  // rather than letting the click silently do nothing.
  if (has && settings.instruments.length === 1) return;

  update({
    instruments: has
      ? settings.instruments.filter((candidate) => candidate !== id)
      : [...settings.instruments, id],
  });
}
