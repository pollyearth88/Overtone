import { NextResponse, type NextRequest } from 'next/server';
import { WebPushError, sendNotification } from 'web-push';

import { createAdminClient } from '@/lib/server/admin';
import { isAuthorised, sendReminders } from '@/lib/server/reminders';

export const maxDuration = 60;

/** Called hourly by the database (see the schedules migration). Not for browsers. */
export async function POST(request: NextRequest) {
  if (!isAuthorised(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: 'Not allowed' }, { status: 401 });
  }

  const admin = createAdminClient();
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!admin || !publicKey || !privateKey) {
    return NextResponse.json({ error: 'Reminders are not configured' }, { status: 503 });
  }
  // Push services ask for a way to reach the sender. The site itself will do.
  const subject = process.env.VAPID_SUBJECT ?? request.nextUrl.origin;

  try {
    const report = await sendReminders({
      claim: async () => {
        const { data, error } = await admin.rpc('claim_due_reminders');
        if (error) throw error;
        return data ?? [];
      },
      send: async ({ endpoint, p256dh, auth }, payload) => {
        try {
          const result = await sendNotification({ endpoint, keys: { p256dh, auth } }, payload, {
            vapidDetails: { subject, publicKey, privateKey },
            // After three hours it isn't a reminder any more.
            TTL: 3 * 60 * 60,
            timeout: 10_000,
          });
          return result.statusCode;
        } catch (cause) {
          if (cause instanceof WebPushError) return cause.statusCode;
          throw cause;
        }
      },
      remove: async (endpoint) => {
        await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
      },
    });
    return NextResponse.json(report);
  } catch (cause) {
    console.error('[reminders] run failed', cause);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
