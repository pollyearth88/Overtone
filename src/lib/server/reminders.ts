/** Sending the reminders that are due. The database and push service are passed in. */

import { timingSafeEqual } from 'node:crypto';

import { isPushEndpoint } from '../push/endpoint';

export interface DueReminder {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export const REMINDER = {
  title: 'Time to train your ear',
  body: 'Today’s challenge is ten questions, about five minutes.',
  url: '/daily',
} as const;

const BATCH = 20;

export interface ReminderDeps {
  /** Marks what is due as sent and returns it, so a rerun can't send twice. */
  claim(): Promise<DueReminder[]>;
  /** Resolves with the push service's HTTP status. */
  send(to: DueReminder, payload: string): Promise<number>;
  remove(endpoint: string): Promise<void>;
}

export interface ReminderReport {
  sent: number;
  /** Subscriptions that no longer exist, now deleted. */
  removed: number;
  failed: number;
}

export async function sendReminders(deps: ReminderDeps): Promise<ReminderReport> {
  const due = await deps.claim();
  const report: ReminderReport = { sent: 0, removed: 0, failed: 0 };
  const payload = JSON.stringify(REMINDER);

  for (let index = 0; index < due.length; index += BATCH) {
    await Promise.all(
      due.slice(index, index + BATCH).map(async (reminder) => {
        try {
          const status = isPushEndpoint(reminder.endpoint)
            ? await deps.send(reminder, payload)
            : 410;
          // 404 and 410 mean the browser unsubscribed or was wiped.
          if (status === 404 || status === 410) {
            await deps.remove(reminder.endpoint);
            report.removed += 1;
          } else if (status >= 200 && status < 300) report.sent += 1;
          else report.failed += 1;
        } catch {
          report.failed += 1;
        }
      }),
    );
  }
  return report;
}

/** Checks `Authorization: Bearer …` without leaking how much of it matched. */
export function isAuthorised(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}
