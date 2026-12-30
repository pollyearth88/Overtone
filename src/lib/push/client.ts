/** Turning reminders on and off in this browser. */

import type { DataStore } from '../data/types';
import { registerServiceWorker } from '../offline/register';
import type { SupabaseBrowserClient } from '../supabase/client';

/** Public by design: it identifies the sender, and the private half does the signing. */
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export const DEFAULT_REMIND_HOUR = 18;

export type PushSupport =
  | 'ready'
  /** iPhone or iPad, in a browser tab. Works once added to the Home Screen. */
  | 'needs-install'
  /** Notifications are blocked in the browser's own settings. */
  | 'denied'
  | 'unsupported';

export interface PushEnvironment {
  userAgent: string;
  /** iPads report themselves as Macs, but a Mac has no touch screen. */
  maxTouchPoints: number;
  standalone: boolean;
  hasPush: boolean;
  permission: NotificationPermission | null;
}

export function pushSupport(env: PushEnvironment): PushSupport {
  const ios =
    /iPhone|iPad|iPod/.test(env.userAgent) ||
    (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1);
  // Before the capability check: iOS hides the push API until it's installed.
  if (ios && !env.standalone) return 'needs-install';
  if (!env.hasPush) return 'unsupported';
  return env.permission === 'denied' ? 'denied' : 'ready';
}

export function currentPushSupport(): PushSupport {
  if (!VAPID_PUBLIC_KEY) return 'unsupported';
  return pushSupport({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: window.matchMedia('(display-mode: standalone)').matches,
    hasPush: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : null,
  });
}

/** Reminders are offered only to someone who has finished a session. */
export async function hasFinishedSession(store: DataStore): Promise<boolean> {
  const sessions = await store.listSessions(undefined, 50);
  return sessions.some((session) => session.endedAt !== undefined);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

/** The hour this browser is set to, or `null` when reminders are off for this user. */
export async function getReminderHour(supabase: SupabaseBrowserClient): Promise<number | null> {
  const subscription = await currentSubscription();
  if (!subscription) return null;
  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('remind_hour')
    .eq('endpoint', subscription.endpoint)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.remind_hour ?? null;
}

/**
 * Asks permission if needed, subscribes, and saves. Must be called from a tap,
 * or browsers refuse the permission prompt. Returns false if the user said no.
 */
export async function enableReminders(
  supabase: SupabaseBrowserClient,
  hour: number,
): Promise<boolean> {
  if (!VAPID_PUBLIC_KEY) return false;
  if ((await Notification.requestPermission()) !== 'granted') return false;

  await registerServiceWorker();
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: VAPID_PUBLIC_KEY,
    }));

  const { keys } = subscription.toJSON();
  if (!keys?.p256dh || !keys.auth) throw new Error('The browser gave no push keys');

  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: subscription.endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
    p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    p_remind_hour: hour,
  });
  if (error) throw new Error(error.message);
  return true;
}

/** Also called on sign-out, so a shared device stops reminding whoever left. */
export async function disableReminders(supabase: SupabaseBrowserClient): Promise<void> {
  const subscription = await currentSubscription();
  if (!subscription) return;
  await supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint);
  // Even if the delete failed: the next send gets a 410 and cleans up.
  await subscription.unsubscribe();
}

/** An hour as the user's own locale writes it: `6:00 PM`, `18:00`. */
export function formatHour(hour: number): string {
  return new Date(2026, 0, 1, hour).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}
