import { describe, expect, it, vi } from 'vitest';

import { pushSupport, type PushEnvironment } from '../push/client';
import { isPushEndpoint } from '../push/endpoint';
import { isAuthorised, sendReminders, type DueReminder } from './reminders';

const at = (name: string): DueReminder => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  p256dh: 'k',
  auth: 'a',
});

describe('sendReminders', () => {
  it('counts what happened and deletes only subscriptions that are gone', async () => {
    const removed: string[] = [];
    const statuses: Record<string, number> = { ok: 201, gone: 410, missing: 404, busy: 503 };
    const report = await sendReminders({
      claim: async () => ['ok', 'gone', 'missing', 'busy', 'throws'].map(at),
      send: async ({ endpoint }) => {
        const status = statuses[endpoint.split('/').pop()!];
        if (!status) throw new Error('timeout');
        return status;
      },
      remove: async (endpoint) => void removed.push(endpoint.split('/').pop()!),
    });
    expect(report).toEqual({ sent: 1, removed: 2, failed: 2 });
    expect(removed.sort()).toEqual(['gone', 'missing']);
  });

  it('never contacts an address that is not a push service', async () => {
    const send = vi.fn(async () => 201);
    const bad = { ...at('x'), endpoint: 'https://internal.example/admin' };
    await sendReminders({ claim: async () => [bad], send, remove: async () => {} });
    expect(send).not.toHaveBeenCalled();
  });
});

describe('isPushEndpoint', () => {
  it.each([
    ['https://fcm.googleapis.com/fcm/send/abc', true],
    ['https://updates.push.services.mozilla.com/wpush/v2/abc', true],
    ['https://web.push.apple.com/abc', true],
    ['https://wns2-by3p.notify.windows.com/w/?token=abc', true],
    ['http://fcm.googleapis.com/x', false],
    ['https://fcm.googleapis.com.evil.example/x', false],
    ['https://evil.example/fcm.googleapis.com', false],
    ['https://user@fcm.googleapis.com/x', false],
    ['https://fcm.googleapis.com:8443/x', false],
    ['https://169.254.169.254/latest', false],
    ['nonsense', false],
  ])('%s → %s', (endpoint, expected) => {
    expect(isPushEndpoint(endpoint)).toBe(expected);
  });
});

describe('isAuthorised', () => {
  it('needs the exact secret, and refuses everyone when none is set', () => {
    expect(isAuthorised('Bearer s3cret', 's3cret')).toBe(true);
    expect(isAuthorised('Bearer s3creT', 's3cret')).toBe(false);
    expect(isAuthorised('s3cret', 's3cret')).toBe(false);
    expect(isAuthorised(null, 's3cret')).toBe(false);
    expect(isAuthorised('Bearer undefined', undefined)).toBe(false);
    expect(isAuthorised('Bearer ', '')).toBe(false);
  });
});

describe('pushSupport', () => {
  const desktop: PushEnvironment = {
    userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140',
    maxTouchPoints: 0,
    standalone: false,
    hasPush: true,
    permission: 'default',
  };
  const iphone = {
    ...desktop,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)',
    maxTouchPoints: 5,
  };

  it.each([
    ['a desktop browser', desktop, 'ready'],
    ['an iPhone tab, which has no push API', { ...iphone, hasPush: false }, 'needs-install'],
    ['an iPhone Home Screen app', { ...iphone, standalone: true }, 'ready'],
    [
      'an iPad pretending to be a Mac',
      { ...desktop, userAgent: 'Macintosh', maxTouchPoints: 5, hasPush: false },
      'needs-install',
    ],
    ['a Mac', { ...desktop, userAgent: 'Macintosh' }, 'ready'],
    ['blocked notifications', { ...desktop, permission: 'denied' as const }, 'denied'],
    ['an old browser', { ...desktop, hasPush: false, permission: null }, 'unsupported'],
  ])('%s', (_, env, expected) => {
    expect(pushSupport(env)).toBe(expected);
  });
});
