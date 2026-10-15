/**
 * Which `DataStore` the app is currently using.
 *
 * Signed out, this is a plain `LocalStore` on IndexedDB — exactly what Phase 3
 * shipped. Signed in, `AuthProvider` swaps in a `SyncedStore` writing through
 * to Supabase. Nothing that reads progress knows or cares which: they call
 * `getDataStore()` and get a `DataStore`.
 *
 * A module-level singleton with a setter, rather than React context, because
 * `drillStore` is a Zustand store outside the React tree and needs the same
 * answer the components get. Three callers would otherwise have to thread a
 * store through every function that touches progress.
 *
 * This file has no imports beyond `LocalStore` on purpose. `SupabaseStore` and
 * `SyncedStore` are injected by whoever signs the user in, so that importing
 * "the store" from a component never drags the Supabase client into a bundle
 * that does not need it.
 */

import { LocalStore } from './LocalStore';
import type { DataStore } from './types';

let local: LocalStore | null = null;
let active: DataStore | null = null;

/**
 * The signed-out store, as a singleton.
 *
 * Kept separate from `active` because it stays useful after sign-in: it is the
 * offline mirror `SyncedStore` reads from, and the source the local→account
 * merge copies out of.
 */
export function getLocalStore(): LocalStore {
  local ??= new LocalStore();
  return local;
}

/** The store the app should use right now. */
export function getDataStore(): DataStore {
  return active ?? getLocalStore();
}

/**
 * Install a store. Called on sign-in with a `SyncedStore`, and with `null` on
 * sign-out, which falls back to the local one.
 */
export function setDataStore(store: DataStore | null): void {
  active = store;
}

/** True when the active store is something other than plain local storage. */
export function isSyncing(): boolean {
  return active !== null;
}

/** Test seam. Drops both the override and the cached local store. */
export function resetDataStore(): void {
  active = null;
  local = null;
}
