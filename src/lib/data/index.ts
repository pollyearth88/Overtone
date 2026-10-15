/**
 * Persistence. Components and the session store only ever see `DataStore`;
 * which implementation is behind it is decided by `getDataStore()`.
 *
 * `SupabaseStore`, `SyncedStore` and the merge are deliberately **not**
 * re-exported here. They pull in the Supabase client, and this barrel is
 * imported by components that run perfectly well signed out — re-exporting
 * them would put the whole auth library into every bundle that touches
 * progress. Whoever signs the user in imports them by path.
 */

export * from './types';
export { LocalStore } from './LocalStore';
export {
  getDataStore,
  getLocalStore,
  isSyncing,
  resetDataStore,
  setDataStore,
} from './activeStore';
