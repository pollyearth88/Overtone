import { expect, test, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName } from './support/accounts';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
});

async function noSidewaysScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    width: document.documentElement.clientWidth,
  }));
  expect(scroll).toBeLessThanOrEqual(width);
}

/** The headline number above a chart. */
const figure = (page: Page, label: RegExp) =>
  page.locator('dl > div').filter({ hasText: label }).locator('dd').first();

/**
 * 100 days of scale degrees, 14 answers a day: too many for one page of results.
 * ♭7 is heard as 6 half the time in the last 30 days and every time before that,
 * and answers used to take 2.5s rather than 1.5s.
 */
async function seedHistory(userId: string) {
  // Noon where the browser is, so a time zone can't move an answer to another day.
  const noon = new Date();
  noon.setHours(12, 0, 0, 0);
  const [session] = await sql<{ id: string }>(
    `insert into public.sessions (user_id, mode, level, kind, seed, question_count, started_at)
     values ($1, 'scaleDegrees', 1, 'practice', 'history', 20, $2) returning id`,
    [userId, noon.toISOString()],
  );
  await sql(
    `insert into public.answers (session_id, user_id, mode, level, item_key, chosen_id, correct_id,
       correct, response_ms, instrument, octave, key_id, answered_at)
     select $1, $2, 'scaleDegrees', 1, 'scaleDegrees:' || item, case when hit then item else '6' end,
       item, hit, case when ago < 30 then 1500 else 2500 end, 'piano', 4, 'C-major',
       $3::timestamptz - ago * interval '1 day' + n * interval '10 seconds'
     from generate_series(0, 99) ago, generate_series(1, 14) n,
       lateral (select case when n <= 2 then 'b7' when n <= 8 then '3' else '5' end as item) i,
       lateral (select n > 2 or (n = 2 and ago < 30) as hit) h`,
    [session!.id, userId, noon.toISOString()],
  );
  const day = `${noon.getFullYear()}-${noon.getMonth() + 1}-${noon.getDate()}`;
  await sql(
    `insert into public.active_days (user_id, day)
     select $1, $2::date - ago from generate_series(0, 24) ago where ago < 10 or ago > 18`,
    [userId, day],
  );
}

test('signed out: a few answers are enough to see numbers', async ({ page }) => {
  await page.goto('/drill/chords?level=1');
  for (let question = 1; question <= 4; question += 1) {
    await expect(page.getByText(`${question}/20`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('.grid button:not([disabled])').first().click();
    const verdict = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
    await expect(verdict).toBeVisible();
    if (/Not quite/.test((await verdict.textContent()) ?? '')) {
      await page.getByRole('button', { name: /^Next/ }).click();
    }
  }
  await expect(page.getByText('5/20', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'End session early' }).click();
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();

  await page.goto('/stats');
  await expect(page).toHaveTitle('Stats — Overtone');
  // The mode just practised, without having to pick it.
  await expect(page.getByRole('heading', { name: 'Chords', exact: true })).toBeVisible();
  await expect(page.getByText(/From 4 answers in practice and level tests/)).toBeVisible();
  await expect(figure(page, /^Accuracy/)).toHaveText(/^\d+%$/);
  await expect(figure(page, /^Answer time/)).toHaveText(/^\d+\.\ds$/);
  // Ended early, so it isn't a practice day yet.
  await expect(page.getByRole('img', { name: /12 weeks: 0 days with practice/ })).toBeVisible();
  await noSidewaysScroll(page);
});

test('signed in: a long history, its ranges, and a session of the weakest items', async ({
  page,
  context,
  baseURL,
}) => {
  const account = await createAccount(uniqueName('stats'));
  await seedHistory(account.user.id);
  await signInAs(context, account, baseURL!);
  await page.goto('/stats');

  await expect(page.getByText(/From 420 answers/)).toBeVisible({ timeout: 30_000 });
  await expect(figure(page, /^Accuracy/)).toHaveText('93%');
  await expect(figure(page, /^Answer time/)).toHaveText('1.5s');
  await expect(page.getByText('Up 7 points on the 30 days before')).toBeVisible();
  await expect(page.getByText('1.0s faster than the 30 days before')).toBeVisible();

  const weakest = page.getByRole('listitem').filter({ hasText: '♭7 · Te' });
  await expect(weakest).toContainText('heard as 6 · La');
  await expect(weakest).toContainText('50% of 60');

  // More than one page of rows.
  await page.getByRole('link', { name: 'All', exact: true }).click();
  await expect(page.getByText(/From 1,400 answers/)).toBeVisible();
  await expect(page).toHaveURL(/range=all/);
  await expect(figure(page, /^Accuracy/)).toHaveText('88%');
  await expect(weakest).toContainText('15% of 200');
  await page.reload();
  await expect(page.getByText(/From 1,400 answers/)).toBeVisible({ timeout: 30_000 });

  await page.getByRole('link', { name: '90 days' }).click();
  await expect(page.getByText(/From 1,260 answers/)).toBeVisible();
  await page.getByText('Show as table').first().click();
  await expect(page.getByRole('columnheader', { name: 'Week' })).toBeVisible();
  await noSidewaysScroll(page);

  await expect(page.getByRole('img', { name: /12 weeks: 16 days with practice/ })).toBeVisible();
  await expect(page.getByText('10 days').first()).toBeVisible();

  await page.getByRole('link', { name: 'Intervals' }).click();
  await expect(page.getByText('You haven’t practised intervals yet')).toBeVisible();
  await page.getByRole('link', { name: 'Scale degrees' }).click();

  await page.getByRole('link', { name: 'Practice these' }).click();
  await expect(page).toHaveURL(/\/drill\/focus\?mode=scale-degrees&items=scaleDegrees%3Ab7$/);
  await expect(page.getByRole('button', { name: 'Replay the note' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('1/20', { exact: true })).toBeVisible();
});

test('someone new is told what will be here and where to start', async ({ page }) => {
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: /will show up here/ })).toBeVisible({
    timeout: 30_000,
  });
  await noSidewaysScroll(page);
  await page.getByRole('link', { name: 'Start with scale degrees' }).click();
  await expect(page).toHaveURL(/\/drill\/scale-degrees$/);
});
