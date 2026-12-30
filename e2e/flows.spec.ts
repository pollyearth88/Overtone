import { expect, test, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName } from './support/accounts';

/** Whole journeys, start to finish. The other spec files take one feature each. */

async function answer(page: Page, question: number, total: number) {
  await expect(page.getByText(`${question}/${total}`, { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  const verdict = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
  await expect(verdict).toBeVisible();
  // A right answer moves on by itself; a wrong one waits.
  if (/Not quite/.test((await verdict.textContent()) ?? '')) {
    await page.getByRole('button', { name: /^Next/ }).click();
  }
}

test('first launch: skip placement, finish a session, and see it counted', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByTestId('streak-pill')).toHaveAttribute('aria-label', /^0 day streak/);

  await page.getByRole('link', { name: /^Chords/ }).click();
  await page.getByRole('link', { name: 'Practice level 1' }).click();
  for (let question = 1; question <= 20; question += 1) await answer(page, question, 20);
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  const accuracy = /\d+%/.exec(
    (await page
      .getByText(/^\d+%$/)
      .first()
      .textContent())!,
  )![0];

  await page.goto('/');
  await expect(page.getByTestId('streak-pill')).toHaveAttribute('aria-label', /^1 day streak/, {
    timeout: 30_000,
  });
  await page.goto('/stats');
  await expect(page.getByRole('heading', { name: 'Chords' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(accuracy, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/^From 20 answers/)).toBeVisible();
});

test('a signed-in daily is graded by the server, ranked, and can’t be sent twice', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const name = uniqueName('daily');
  const session = await createAccount(name);
  // Everyone in this run shares a day, so fix what it asks before anyone opens it.
  await sql(
    `insert into public.daily_challenges (date, mode, level, seed)
     values ((now() at time zone 'utc')::date, 'chords', 2, 'flows')
     on conflict (date) do update set mode = 'chords', level = 2`,
  );
  await signInAs(context, session, baseURL!);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/daily');
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });

  const sent = page.waitForRequest('**/api/daily/submit');
  for (let question = 1; question <= 10; question += 1) await answer(page, question, 10);
  const body = (await sent).postDataJSON() as Record<string, unknown>;
  // Answers and times only. The score is not ours to say.
  expect(Object.keys(body).sort()).toEqual(['answers', 'date']);
  await expect(page.getByTestId('daily-rank')).toHaveText(/^#\d+ of \d+ so far today$/);

  const shown = Number(/^\d+/.exec((await page.getByTestId('daily-score').textContent())!)![0]);
  const stored = () =>
    sql<{ score: number }>('select score from public.daily_results where user_id = $1', [
      session.user.id,
    ]);
  expect(await stored()).toEqual([{ score: shown }]);

  const again = await page.request.post('/api/daily/submit', { data: body });
  expect(again.status()).toBe(409);
  const tampered = await page.request.post('/api/daily/submit', { data: { ...body, score: 1000 } });
  expect(tampered.status()).toBe(400);
  expect(await stored()).toEqual([{ score: shown }]);

  await page.goto('/leaderboard?board=today&filter=friends');
  await expect(page.getByRole('row', { name: new RegExp(`@${name} You ${shown}`) })).toBeVisible({
    timeout: 30_000,
  });
});

test('a drill whose sounds don’t load says so and recovers', async ({ page }) => {
  await page.route('**/samples/**', (route) => route.abort());
  await page.goto('/practice');
  await page.getByRole('link', { name: 'Practise Chords, 20 questions' }).click();
  await expect(page.getByText('The sound didn’t load.')).toBeVisible({ timeout: 30_000 });
  await page.unroute('**/samples/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('The sound didn’t load.')).toHaveCount(0);
});

test('opened straight from a link, a drill asks for the tap the browser wants', async ({
  page,
}) => {
  // Playwright's own scripts count as a gesture, so stand in for the real flag.
  await page.addInitScript(() => {
    let active = false;
    addEventListener('pointerdown', () => (active = true), true);
    Object.defineProperty(navigator, 'userActivation', {
      value: {
        get hasBeenActive() {
          return active;
        },
      },
    });
  });
  await page.goto('/drill/intervals?level=1');
  await expect(page.getByText('Tap play to hear the question.')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Replay the interval' }).click();
  await expect(page.getByText('Tap play to hear the question.')).toHaveCount(0);
});
