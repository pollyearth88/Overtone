import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { dailyQuestions, type DailyChallenge } from '../daily/challenge';
import { minimumResponseMs } from '../ranked/timing';
import { submitDaily, type DailyResultRow, type DailySubmitDeps } from './dailySubmit';

const challenge: DailyChallenge = {
  date: '2026-12-29',
  mode: 'chords',
  level: 2,
  seed: 'daily-2026-12-29-secret',
  questionCount: 10,
};

function answers(right = 10) {
  return dailyQuestions(challenge).map((question, index) => ({
    chosen: [
      index < right
        ? question.correctChoiceId
        : question.choices.find((choice) => choice.id !== question.correctChoiceId)!.id,
    ],
    responseMs: minimumResponseMs(question) + 500,
  }));
}

/** A database that keeps rows and enforces the same primary key as the real one. */
function fake(over: Partial<DailySubmitDeps> = {}) {
  const rows: DailyResultRow[] = [];
  const deps: DailySubmitDeps = {
    now: () => new Date('2026-12-29T18:00:00Z'),
    userId: async () => 'alice',
    challenge: async (date) => (date === challenge.date ? challenge : null),
    insert: async (row) => {
      if (rows.some((r) => r.date === row.date && r.userId === row.userId)) return 'duplicate';
      rows.push(row);
      return 'inserted';
    },
    ...over,
  };
  return { deps, rows };
}

describe('submitDaily', () => {
  it('works the score out from the answers and stores it for the signed-in user', async () => {
    const { deps, rows } = fake();
    const result = await submitDaily({ date: challenge.date, answers: answers(8) }, deps);
    expect(result).toMatchObject({ status: 200, body: { score: 800, accuracy: 0.8 } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: 'alice', score: 800 });
  });

  it('refuses a second attempt and keeps the first', async () => {
    const { deps, rows } = fake();
    await submitDaily({ date: challenge.date, answers: answers(3) }, deps);
    const again = await submitDaily({ date: challenge.date, answers: answers(10) }, deps);
    expect(again.status).toBe(409);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.score).toBe(300);
  });

  it.each([
    ['a score', { score: 1000 }],
    ['an accuracy', { accuracy: 1 }],
    ['another user', { userId: 'bob' }],
  ])('refuses a request that brings %s with it', async (_, extra) => {
    const { deps, rows } = fake();
    const body = { date: challenge.date, answers: answers(0), ...extra };
    expect((await submitDaily(body, deps)).status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('refuses answers marked correct by the client', async () => {
    const { deps, rows } = fake();
    const marked = answers(0).map((answer) => ({ ...answer, correct: true }));
    expect((await submitDaily({ date: challenge.date, answers: marked }, deps)).status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('refuses impossible times', async () => {
    const { deps, rows } = fake();
    const instant = answers().map((answer) => ({ ...answer, responseMs: 1 }));
    expect((await submitDaily({ date: challenge.date, answers: instant }, deps)).status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('refuses someone signed out before looking at anything else', async () => {
    const { deps } = fake({ userId: async () => null });
    expect((await submitDaily('nonsense', deps)).status).toBe(401);
  });

  it('takes an attempt that ran past midnight, for an hour', async () => {
    const body = { date: challenge.date, answers: answers() };
    const at = async (now: string) =>
      (await submitDaily(body, fake({ now: () => new Date(now) }).deps)).status;
    expect(await at('2026-12-30T00:20:00Z')).toBe(200);
    expect(await at('2026-12-30T01:00:01Z')).toBe(410);
    // Nor before the day has started.
    expect(await at('2026-12-28T23:59:59Z')).toBe(410);
  });
});

describe('secrets', () => {
  /** Every non-test source file, with its contents. */
  function sources(folder: string): { path: string; text: string }[] {
    return readdirSync(folder, { withFileTypes: true, recursive: true })
      .filter((entry) => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => ({ path: path.replaceAll('\\', '/'), text: readFileSync(path, 'utf8') }));
  }

  it('are read only by server code', () => {
    const secret =
      /process\.env\.(SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY|VAPID_PRIVATE_KEY|CRON_SECRET)/;
    const readers = sources('src').filter(({ text }) => secret.test(text));
    expect(readers.length).toBeGreaterThan(0);
    for (const { path } of readers) expect(path).toMatch(/^src\/(lib\/server|app\/api)\//);
  });

  it('have no NEXT_PUBLIC_ copy, which would be compiled into the browser bundle', () => {
    const leaked = /NEXT_PUBLIC_\w*(SERVICE_ROLE|SECRET|PRIVATE)/;
    expect(sources('src').filter(({ text }) => leaked.test(text))).toEqual([]);
  });

  it('stay out of client components', () => {
    const importers = sources('src').filter(({ text }) => /lib\/server\/admin/.test(text));
    for (const { text } of importers) expect(text).not.toMatch(/^['"]use client['"]/m);
  });
});
