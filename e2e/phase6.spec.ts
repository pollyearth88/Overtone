import { expect, test, type Page } from '@playwright/test';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Answers the app's request for today's challenge, so these tests neither
 * depend on the hosted database nor write to it. Chords, because they are short.
 */
async function serveDaily(page: Page) {
  await page.route('**/rest/v1/rpc/ensure_daily_challenge', (route) =>
    route.fulfill({
      json: {
        date: today(),
        mode: 'chords',
        level: 2,
        seed: 'daily-e2e',
        question_count: 10,
        created_at: new Date().toISOString(),
      },
    }),
  );
}

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('first launch: welcome, placement, and suggested levels that can be changed', async ({
  page,
}) => {
  await serveDaily(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome$/, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByText('Voice', { exact: true }).click();
  await page.getByText('New to it').click();
  await noSidewaysScroll(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Skip' })).toBeVisible();
  await page.getByRole('button', { name: 'Take the placement test' }).click();

  await expect(page).toHaveURL(/\/placement$/);
  await page.getByRole('button', { name: 'Start' }).click();
  for (let question = 1; question <= 21; question += 1) {
    await expect(page.getByText(`${question}/21`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('button', { name: 'Not sure' }).click();
  }

  await expect(page.getByRole('heading', { name: 'Your starting levels' })).toBeVisible();
  const intervals = page.getByLabel('Intervals');
  await expect(intervals).toHaveValue('1');
  await noSidewaysScroll(page);
  await intervals.selectOption('3');
  await page.getByRole('button', { name: 'Use these levels' }).click();

  // Home, with the level that was chosen, and no welcome a second time.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('link', { name: /Intervals\s*Lv 3/ })).toBeVisible();
});

test('skipping the welcome goes Home and stays there', async ({ page }) => {
  await serveDaily(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Skip' }).click();
  await expect(page.getByRole('link', { name: /Play today/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: /Play today/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('daily challenge: play it signed out, resume after a reload, and only once', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await serveDaily(page);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/daily');
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });

  for (let question = 1; question <= 10; question += 1) {
    await expect(page.getByText(`${question}/10`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    if (question === 4) {
      await page.reload();
      await page.getByRole('button', { name: 'Continue from question 4' }).click();
      await expect(page.getByText('4/10', { exact: true })).toBeVisible({ timeout: 30_000 });
    }
    await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
    const verdict = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
    await expect(verdict).toBeVisible();
    // A right answer moves on by itself; a wrong one waits.
    const next = page.getByRole('button', { name: /^Next/ });
    if (/Not quite/.test((await verdict.textContent()) ?? '')) await next.click();
  }

  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(page.getByTestId('daily-score')).toHaveText(/^\d+ \/ 1000$/);
  await expect(page.getByRole('link', { name: 'Sign in to post your score' })).toBeVisible();
  await test
    .info()
    .attach('daily-result', { body: await page.screenshot(), contentType: 'image/png' });
  await noSidewaysScroll(page);

  // No way back in, and the day counts.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to Home' }).click();
  await expect(page.getByText('Played today')).toBeVisible();
  await expect(page.getByTestId('streak-pill')).toHaveAttribute('aria-label', /^1 day streak/);
});

test('the server refuses scores and reminder runs from strangers', async ({ request }) => {
  const score = await request.post('/api/daily/submit', {
    data: { date: today(), answers: [], score: 1000 },
  });
  // 401 with the server key configured, 503 without. Never accepted.
  expect([401, 503]).toContain(score.status());
  const reminders = await request.post('/api/cron/reminders', {
    headers: { authorization: 'Bearer guess' },
  });
  expect(reminders.status()).toBe(401);
});

test('reminders are offered only after a finished session', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByText('Finish your first session and you can turn this on.')).toBeVisible({
    timeout: 30_000,
  });
});

test('the app can be installed', async ({ page, request }) => {
  await page.goto('/settings');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await request.get(href!)).json()) as { icons: { src: string }[] };
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get('/sw.js')).ok()).toBe(true);
});
