'use client';

/**
 * The hub: who is signed in, and what that changes.
 *
 * Signing in is not just a boolean flipping. It swaps the app's `DataStore`
 * from `LocalStore` to a `SyncedStore`, hands the settings store somewhere to
 * push preferences, and decides whether to offer to merge this device's
 * progress into the account. All of that is wiring between modules that
 * otherwise do not know about each other, which is why it lives in one place
 * rather than being spread across the screens that benefit from it.
 *
 * Driven by `onAuthStateChange` rather than a one-off `getSession()`. The
 * listener fires `INITIAL_SESSION` immediately on subscribe, so it covers the
 * first load as well as later sign-ins, token refreshes and — importantly —
 * sign-ins that happened in *another tab*, which share the cookie.
 *
 * ## Two constraints that shaped this file
 *
 * **Do not `await` a Supabase call inside the `onAuthStateChange` callback.**
 * supabase-js runs these callbacks while holding an internal lock, and an
 * awaited call that needs the same lock deadlocks. The callback below only
 * records the session; everything else happens in an effect keyed on the user
 * id.
 *
 * **Per-user state is tagged with the user id it belongs to, not reset on
 * sign-out.** The React Compiler lint rules reject calling `setState` in an
 * effect body, which rules out the obvious `if (signedOut) { setProfile(null);
 * … }`. Tagging is better anyway: a profile fetch that resolves after a
 * sign-out is ignored because its id no longer matches, which the reset
 * version would have got wrong.
 */

import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getLocalStore, setDataStore } from '@/lib/data/activeStore';
import {
  collectLocal,
  hasUnclaimedPractice,
  markMergeOffered,
  markSignedOut,
} from '@/lib/data/merge';
import { SupabaseStore } from '@/lib/data/SupabaseStore';
import { SyncedStore, type SyncStatus } from '@/lib/data/SyncedStore';
import { forgetUser, lastUser, rememberUser, type LastUser } from '@/lib/auth/lastUser';
import { toProfile, type Profile } from '@/lib/auth/types';
import { can, type Feature } from '@/lib/entitlements';
import { setSettingsRemoteSink, useSettingsStore } from '@/lib/settings/store';
import { serialiseUserSettings } from '@/lib/settings/types';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { isSupabaseConfigured } from '@/lib/supabase/env';

/**
 * - `loading` — waiting for the first auth event. Brief, but the UI must not
 *   flash "Sign in" at someone who already is.
 * - `unconfigured` — no Supabase project. A normal state: the app runs on
 *   `LocalStore` and the account UI explains itself instead of erroring.
 */
export type AuthStatus = 'loading' | 'unconfigured' | 'signedOut' | 'signedIn';

export type MergeState = 'idle' | 'merging' | 'done' | 'error';

export interface AuthContextValue {
  status: AuthStatus;
  userId: string | null;
  email: string | null;
  profile: Profile | null;

  /** True once signed in and a username has been claimed. */
  ready: boolean;
  /** Signed in but no username yet — the one genuinely gated state. */
  needsUsername: boolean;

  /** Local progress exists and has not yet been offered for merge. */
  mergeAvailable: boolean;
  dismissMerge(): void;
  /** Runs the merge. Idempotent; safe to retry if it fails. */
  mergeLocal(): Promise<void>;
  mergeState: MergeState;
  mergeError: string | null;

  sync: SyncStatus | null;

  /**
   * True once `getDataStore()` returns the store this user should be reading.
   * Before that, a component mounting on a signed-in page would read the local
   * mirror and never look again.
   */
  storeReady: boolean;
  signOut(): Promise<void>;
  /** Re-read the profile — after claiming a username, say. */
  refreshProfile(): Promise<void>;
  /** The last try at reading the profile failed. Another follows by itself. */
  profileFailed: boolean;

  can(feature: Feature): boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Between tries at reading the profile, while signed in without one. */
const PROFILE_RETRY_MS = 10_000;

const IDLE_SYNC: SyncStatus = {
  pending: 0,
  flushing: false,
  lastSyncedAt: null,
  offline: false,
};

/** Everything that belongs to one signed-in user, tagged with their id. */
interface UserState {
  userId: string;
  profile: Profile | null;
  profileFailed: boolean;
  sync: SyncStatus | null;
  store: SyncedStore | null;
  mergeAvailable: boolean;
  mergeState: MergeState;
  mergeError: string | null;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>(() =>
    isSupabaseConfigured() ? 'loading' : 'unconfigured',
  );
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  // One tagged blob rather than six independent pieces. See the header: it is
  // what lets a late-resolving fetch be discarded instead of writing itself
  // over the next user's state.
  const [userState, setUserState] = useState<UserState | null>(null);

  const hydrateSettings = useSettingsStore((state) => state.hydrate);
  const adoptRemoteSettings = useSettingsStore((state) => state.adoptRemote);

  // Settings are read synchronously when a drill starts, so they have to be in
  // memory before anything else. Independent of auth: they work signed out.
  useEffect(() => {
    hydrateSettings();
  }, [hydrateSettings]);

  // --- the auth subscription ---

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    const adopt = (user: LastUser | null) => {
      setUserId(user?.id ?? null);
      setEmail(user?.email ?? null);
      setStatus(user ? 'signedIn' : 'signedOut');
    };

    // Renewing a stale session offline takes Supabase half a minute to give up on,
    // and nothing opens until somebody is or isn't signed in.
    const early = setTimeout(() => {
      const known = lastUser();
      if (known && !navigator.onLine) adopt(known);
    }, 0);

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Record only. See the header note about the internal lock.
      if (session) {
        const user = { id: session.user.id, email: session.user.email ?? null };
        rememberUser(user);
        adopt(user);
        return;
      }
      const known = lastUser();
      if (event !== 'INITIAL_SESSION' || known === null) {
        // `INITIAL_SESSION` alone can mean "couldn't renew it just now".
        if (event === 'SIGNED_OUT') forgetUser();
        adopt(null);
        return;
      }
      // Ask why there's no session, once this callback has let go of the lock.
      setTimeout(() => {
        void supabase.auth.getSession().then(({ data: { session: found }, error }) => {
          if (cancelled || found) return;
          const unreachable = error !== null && isAuthRetryableFetchError(error);
          if (!unreachable) forgetUser();
          adopt(unreachable ? known : null);
        });
      }, 0);
    });

    return () => {
      cancelled = true;
      clearTimeout(early);
      data.subscription.unsubscribe();
    };
  }, []);

  // --- everything that follows from having a user ---

  useEffect(() => {
    // Signed out: the previous run's cleanup has already handed the app back
    // to LocalStore, and `userState` is ignored because its id no longer
    // matches. Nothing to do.
    if (userId === null) return;

    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let unclaimed: boolean | null = null;

    const remote = new SupabaseStore({ client: supabase, userId });
    const local = getLocalStore();
    const synced = new SyncedStore({
      remote,
      local,
      authorised: async () => (await supabase.auth.getSession()).data.session !== null,
    });

    /** Update this user's state, ignoring the write if they are gone. */
    const patch = (changes: Partial<UserState>) => {
      if (cancelled) return;
      setUserState((current) =>
        current?.userId === userId ? { ...current, ...changes } : current,
      );
    };

    // Subscribe before `start()`, so the first status emit is not missed.
    const unsubscribe = synced.subscribe((next) => patch({ sync: next }));

    // Installed before the profile arrives, so an answer given during that
    // round trip still reaches the server rather than only the mirror.
    setDataStore(synced);
    setSettingsRemoteSink((settings) =>
      remote.saveProfileSettings(serialiseUserSettings(settings)),
    );

    const load = async () => {
      if (unclaimed === null) {
        // Before `storeReady`, so nothing of the account's has been copied here yet
        // and what's found can only be from practising signed out.
        unclaimed = await collectLocal(local)
          .then((snapshot) => hasUnclaimedPractice(userId, snapshot))
          .catch(() => false);
        if (!unclaimed) markMergeOffered(userId);
      }
      const mergeAvailable = unclaimed;
      // Seeds this user's slot. In a callback, not the effect body — see the
      // header note about the lint rule.
      if (cancelled) return;
      // A second try keeps what the first one set up.
      setUserState((existing) =>
        existing?.userId === userId && existing.store === synced
          ? existing
          : {
              userId,
              profile: null,
              profileFailed: false,
              sync: synced.status(),
              store: synced,
              mergeAvailable,
              mergeState: 'idle',
              mergeError: null,
            },
      );

      if (retry === null) synced.start();

      try {
        const row = await remote.getProfileRow();
        if (cancelled) return;

        if (row) {
          const profile = toProfile(row);
          patch({ profile, profileFailed: false });
          // The server is the shared truth across devices, so it wins — except
          // when it has never stored any, which is what lets a first sign-in
          // carry this device's preferences up instead of wiping them.
          adoptRemoteSettings(profile.settings);
        }
      } catch {
        // A failed profile read must not block the app: the store is already
        // installed and answers are already being recorded. But everything social
        // waits for the username in it, so keep trying.
        patch({ profileFailed: true });
        if (!cancelled) retry = setTimeout(() => void load(), PROFILE_RETRY_MS);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (retry !== null) clearTimeout(retry);
      unsubscribe();
      synced.stop();
      setDataStore(null);
      setSettingsRemoteSink(null);
    };
  }, [userId, adoptRemoteSettings]);

  // Only this user's state counts. A blob left over from the previous account
  // — or from a fetch that resolved after they signed out — reads as absent.
  const current = userState?.userId === userId ? userState : null;
  const profile = current?.profile ?? null;
  const store = current?.store ?? null;

  const refreshProfile = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || userId === null) return;

    const remote = new SupabaseStore({ client: supabase, userId });
    const row = await remote.getProfileRow();
    if (!row) return;

    const next = toProfile(row);
    setUserState((state) =>
      state?.userId === userId ? { ...state, profile: next, profileFailed: false } : state,
    );
  }, [userId]);

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    // One last attempt to land anything queued. If the network is down the
    // queue stays on disk keyed by user id, and goes out next time they sign
    // in on this device.
    await store?.flush().catch(() => undefined);
    // While still signed in, or the row can't be deleted. A shared device must
    // not go on reminding someone who has left it.
    await import('@/lib/push/client')
      .then(({ disableReminders }) => disableReminders(supabase))
      .catch(() => undefined);
    await supabase.auth.signOut();
    if (userId !== null) markSignedOut(userId);
  }, [store, userId]);

  const dismissMerge = useCallback(() => {
    if (userId === null) return;
    markMergeOffered(userId);
    setUserState((state) =>
      state?.userId === userId ? { ...state, mergeAvailable: false } : state,
    );
  }, [userId]);

  const mergeLocal = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || userId === null) return;

    const update = (changes: Partial<UserState>) =>
      setUserState((state) => (state?.userId === userId ? { ...state, ...changes } : state));

    update({ mergeState: 'merging', mergeError: null });

    try {
      // Imported on demand: the merge is a few hundred lines that only matter
      // in the seconds after a first sign-in, and nothing else needs them.
      const { mergeLocalIntoAccount } = await import('@/lib/data/merge');
      await mergeLocalIntoAccount({
        local: getLocalStore(),
        remote: new SupabaseStore({ client: supabase, userId }),
      });

      markMergeOffered(userId);
      update({ mergeState: 'done', mergeAvailable: false });
    } catch (cause) {
      // Left offerable on purpose: the merge is idempotent, so retrying is
      // safe and is the obvious thing for the user to want.
      update({
        mergeState: 'error',
        mergeError: cause instanceof Error ? cause.message : String(cause),
      });
    }
  }, [userId]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      userId,
      email,
      profile,
      ready: status === 'signedIn' && profile !== null && profile.username !== null,
      needsUsername: status === 'signedIn' && profile !== null && profile.username === null,
      mergeAvailable: current?.mergeAvailable ?? false,
      dismissMerge,
      mergeLocal,
      mergeState: current?.mergeState ?? 'idle',
      mergeError: current?.mergeError ?? null,
      sync: status === 'signedIn' ? (current?.sync ?? IDLE_SYNC) : null,
      storeReady: status !== 'loading' && (status !== 'signedIn' || current !== null),
      profileFailed: profile === null && (current?.profileFailed ?? false),
      signOut,
      refreshProfile,
      // Entitlements read the plan off the profile. Signed out is `free`, which
      // in v1 is everything.
      can: (feature) => can(profile ? { plan: profile.plan } : null, feature),
    }),
    [status, userId, email, profile, current, dismissMerge, mergeLocal, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const FALLBACK: AuthContextValue = {
  status: 'unconfigured',
  userId: null,
  email: null,
  profile: null,
  ready: false,
  needsUsername: false,
  mergeAvailable: false,
  dismissMerge: () => undefined,
  mergeLocal: async () => undefined,
  mergeState: 'idle',
  mergeError: null,
  sync: null,
  storeReady: true,
  signOut: async () => undefined,
  refreshProfile: async () => undefined,
  profileFailed: false,
  can: (feature) => can(null, feature),
};

/**
 * Auth state.
 *
 * Returns a signed-out value rather than throwing when there is no provider,
 * so a component can be rendered in a test, or on a page outside the shell,
 * without one. Signed-out is the app's normal, fully-working state, so it is
 * the right default.
 */
export function useAuth(): AuthContextValue {
  return useContext(AuthContext) ?? FALLBACK;
}
