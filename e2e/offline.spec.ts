import { expect, test, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName } from './support/accounts';

/** Service workers need the production build: `next dev` doesn't register one. */
test.skip(!process.env.CI, 'needs the production build (CI=1)');

/** Until the worker is running this page and has saved the app's screens. */
async function readyForOffline(page: Page) {
  // `expect.poll`, because `waitForFunction` takes an async function's promise for a yes.
  await expect
    .poll(
      () =>
        page
          .evaluate(async () => {
            if (navigator.serviceWorker.controller?.state !== 'activated') return 0;
            const pages = (await caches.keys()).find((name) => name.startsWith('overtone-pages-'));
            return pages ? (await (await caches.open(pages)).keys()).length : 0;
          })
          .catch(() => 0),
      { timeout: 30_000 },
    )
    .toBeGreaterThan(15);
}

/** Answers a whole session with whatever the first answer is. */
async function playSession(page: Page, questions: number) {
  for (let question = 1; question <= questions; question += 1) {
    await expect(page.getByText(`${question}/${questions}`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await page.locator('.grid button:not([disabled])').first().click();
    const verdict = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
    await expect(verdict).toBeVisible();
    if (/Not quite/.test((await verdict.textContent()) ?? '')) {
      await page.getByRole('button', { name: /^Next/ }).click();
    }
  }
}

test('practice works offline at the level asked for, and unsaved pages say why', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  // One question online, so the sounds and code a drill needs have been used once.
  await page.goto('/drill/intervals?level=1');
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  await readyForOffline(page);

  await context.setOffline(true);
  await page.goto('/drill/intervals?level=3');
  await expect(page.getByRole('button', { name: 'Replay the interval' })).toBeVisible({
    timeout: 30_000,
  });
  // Level 3's answers, not those of the level that was open when it was saved.
  await expect(page.getByRole('button', { name: /Tritone|Minor 2nd/ }).first()).toBeVisible();
  await page.locator('.grid button:not([disabled])').first().click();
  await expect(page.getByRole('status').filter({ hasText: /Correct|Not quite/ })).toBeVisible();

  await page.goto('/learn');
  await expect(page.getByRole('heading', { name: 'Learn' })).toBeVisible();
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();
});

test('what needs a connection says so, and comes back with it', async ({
  page,
  context,
  baseURL,
}) => {
  await signInAs(context, await createAccount(uniqueName('tunnel')), baseURL!);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/play');
  await expect(page.getByRole('heading', { name: 'Leaderboards' })).toBeVisible({
    timeout: 30_000,
  });
  await readyForOffline(page);
  await context.setOffline(true);

  // Losing the connection with the page open, and opening it without one.
  await expect(page.getByText(/Challenges, friends and leaderboards need/)).toBeVisible();
  await page.goto('/play');
  await expect(page.getByText(/Challenges, friends and leaderboards need/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /daily challenge needs/ })).toBeVisible();
  await page.goto('/daily');
  await expect(page.getByRole('heading', { name: 'You’re offline' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible({ timeout: 30_000 });
});

test('nothing private is ever saved', async ({ page, context, baseURL }) => {
  await signInAs(context, await createAccount(uniqueName('cache')), baseURL!);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/');
  await readyForOffline(page);
  for (const path of ['/play', '/settings', '/daily']) await page.goto(path);
  const saved = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    }
    return urls;
  });
  expect(saved.length).toBeGreaterThan(20);
  expect(saved.filter((url) => !url.startsWith(`${baseURL}/`))).toEqual([]);
  expect(saved.filter((url) => /\/(api|auth|dev)(\/|$)/.test(new URL(url).pathname))).toEqual([]);
});

test('signed-in practice done offline, after the session has expired, reaches the account', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(200_000);
  const session = await createAccount(uniqueName('train'));
  await signInAs(context, session, baseURL!);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/drill/chords?level=1');
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  await readyForOffline(page);
  await page.goto('/settings');
  const count = async () =>
    Number(
      (
        await sql<{ n: number }>(
          'select count(*)::int as n from public.answers where user_id = $1',
          [session.user.id],
        )
      )[0]!.n,
    );
  await expect.poll(count).toBeGreaterThan(0);
  const before = await count();

  // An hour later, on a train: the token is stale and can't be renewed.
  await signInAs(context, { ...session, expires_at: 1000 } as typeof session, baseURL!);
  await context.setOffline(true);
  await page.goto('/drill/chords?level=1');
  await playSession(page, 20);
  await expect(page.getByRole('heading', { name: 'Session complete' })).toBeVisible();
  expect(await count()).toBe(before);

  await context.setOffline(false);
  // Supabase won't try to renew the session again for a minute after failing to.
  await expect.poll(count, { timeout: 100_000 }).toBe(before + 20);
  // The day goes last, after every answer.
  await expect
    .poll(() =>
      sql('select day from public.active_days where user_id = $1', [session.user.id]).then(
        (days) => days.length,
      ),
    )
    .toBe(1);
});

test('practising offline on a new phone keeps the account’s levels', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const session = await createAccount(uniqueName('newphone'));
  await sql(
    `insert into public.skill_progress
       (user_id, mode, level, unlocked_choices, highest_unlocked_level, mastered_levels, updated_at)
     values ($1, 'chords', 4, '3', 4, '{1,2,3}', now() - interval '1 day')`,
    [session.user.id],
  );
  await signInAs(context, session, baseURL!);
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/drill/chords?level=4');
  await expect(page.getByRole('button', { name: 'Replay the chord' })).toBeVisible({
    timeout: 30_000,
  });
  await readyForOffline(page);
  await context.setOffline(true);
  await page.goto('/learn?mode=chords');
  await expect(page.getByText(/^Level 4 · /)).toBeVisible();
  // Not theirs to be asked about: they've only ever been signed in here.
  await expect(page.getByText(/You practised here before signing in/)).toHaveCount(0);

  await page.goto('/drill/chords?level=1');
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  await context.setOffline(false);
  const row = () =>
    sql<{ highest_unlocked_level: number; mastered_levels: number[]; level: number }>(
      `select level, highest_unlocked_level, mastered_levels from public.skill_progress
       where user_id = $1`,
      [session.user.id],
    );
  await expect.poll(async () => (await row())[0]?.level, { timeout: 40_000 }).toBe(1);
  expect(await row()).toMatchObject([{ highest_unlocked_level: 4, mastered_levels: [1, 2, 3] }]);
});

test('a new version is offered, but not during a drill', async ({ page, context }) => {
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
  await page.goto('/practice');
  await readyForOffline(page);
  await expect(page.getByText('A new version is ready.')).toHaveCount(0);

  // What a deploy does: the same worker under a new build's address.
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js?v=next', { scope: '/' }));
  await expect(page.getByText('A new version is ready.')).toBeVisible({ timeout: 30_000 });
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Practice Chords, 20 questions' }).click();
  await expect(page.getByRole('button', { name: 'Replay the chord' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText('A new version is ready.')).toHaveCount(0);
});
