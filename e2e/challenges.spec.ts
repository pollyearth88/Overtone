import { expect, test, type Browser, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName, type TestSession } from './support/accounts';

/**
 * Two real people, each in their own browser, against the real migrations.
 * Chords throughout, because they are the quickest to play.
 */

async function newBrowser(browser: Browser, baseURL: string, session?: TestSession): Promise<Page> {
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await context.addInitScript(() => {
    localStorage.setItem('overtone:onboarded', '1');
    // So that sharing falls back to the clipboard, which a test can read.
    Object.defineProperty(navigator, 'share', { value: undefined });
  });
  if (session) await signInAs(context, session, baseURL);
  return context.newPage();
}

/** Every state is looked at in both themes, and must fit a phone. */
async function look(page: Page, name: string) {
  const size = await page.evaluate(() => {
    const layers = [document.documentElement, ...document.querySelectorAll('.overflow-y-auto')];
    return {
      overflow: Math.max(...layers.map((layer) => layer.scrollWidth - layer.clientWidth)),
      height: Math.max(844, ...layers.map((layer) => layer.scrollHeight)),
    };
  });
  expect(size.overflow).toBeLessThanOrEqual(0);
  // The full-screen layer scrolls inside itself, so a full-page picture would cut it off.
  await page.setViewportSize({ width: 390, height: size.height });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.screenshot({ path: `test-results/challenges/${name}-${colorScheme}.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function play(page: Page, options: { from?: number; reloadAt?: number } = {}) {
  for (let question = options.from ?? 1; question <= 10; question += 1) {
    const counter = page.getByText(`${question}/10`, { exact: true });
    await expect(counter).toBeVisible({ timeout: 30_000 });
    if (question === options.reloadAt) {
      await page.reload();
      await page.getByRole('button', { name: `Continue from question ${question}` }).click();
      await expect(counter).toBeVisible({ timeout: 30_000 });
    }
    await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
    const verdict = page.getByRole('status').filter({ hasText: /Correct|Not quite/ });
    await expect(verdict).toBeVisible();
    // A right answer moves on by itself; a wrong one waits.
    if (/Not quite/.test((await verdict.textContent()) ?? '')) {
      await page.getByRole('button', { name: /^Next/ }).click();
    }
  }
}

/** A challenge that has been played by whoever made it, without playing it. */
async function madeBy(creator: TestSession, score = 640): Promise<string> {
  const [row] = await sql<{ id: string }>(
    `insert into public.challenges (creator_id, mode, level, seed, creator_score)
     values ($1, 'chords', 2, $2, $3) returning id`,
    [creator.user.id, uniqueName('seed'), score],
  );
  await addScore(row!.id, creator, score);
  return row!.id;
}

const addScore = (id: string, player: TestSession, score: number) =>
  sql(
    `insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
     values ($1, $2, $3, 0.8, 2300)`,
    [id, player.user.id, score],
  );

const befriend = (a: TestSession, b: TestSession) =>
  sql(`insert into public.friendships (user_id, friend_id, status) values ($1, $2, 'accepted')`, [
    a.user.id,
    b.user.id,
  ]);

test('make a challenge, play it, share it, beat it once, and rematch', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const alice = uniqueName('alice');
  const bob = uniqueName('bob');
  const aliceSession = await createAccount(alice);
  const bobSession = await createAccount(bob);

  // --- Alice makes one and has to play before there is anything to share.
  const hers = await newBrowser(browser, baseURL!, aliceSession);
  await hers.goto('/challenge/new?mode=chords&level=2');
  await expect(hers.getByRole('radio', { name: 'Chords' })).toBeChecked({ timeout: 30_000 });
  await expect(hers.getByLabel('Level')).toHaveValue('2');
  await look(hers, '01-new');
  await hers.getByRole('button', { name: 'Make the challenge' }).click();
  await expect(hers).toHaveURL(/\/challenge\/[0-9a-f-]{36}$/);
  const path = new URL(hers.url()).pathname;
  await expect(hers.getByRole('button', { name: 'Start' })).toBeVisible();
  await expect(hers.getByRole('button', { name: 'Share the link' })).toHaveCount(0);
  await look(hers, '02-creator-intro');

  // Until then the link shows nobody else anything.
  const his = await newBrowser(browser, baseURL!);
  await his.goto(path);
  await expect(his.getByRole('heading', { name: 'This challenge isn’t available' })).toBeVisible({
    timeout: 30_000,
  });
  await look(his, '03-unavailable');

  await hers.getByRole('button', { name: 'Start' }).click();
  await play(hers);
  await expect(hers.getByRole('heading', { name: 'Your score is in' })).toBeVisible();
  const score = /^\d+/.exec((await hers.getByTestId('challenge-score').textContent())!)![0];
  await hers.getByRole('button', { name: 'Share the link' }).click();
  await expect(hers.getByText('Link copied')).toBeVisible();
  const copied = await hers.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain(`I scored ${score}`);
  expect(copied).toContain(`${baseURL}${path}`);
  await look(hers, '04-creator-share');

  // --- Bob opens it signed out, signs in, and lands back on it.
  await his.goto(path);
  await expect(his.getByText(`@${alice}`, { exact: true })).toBeVisible();
  await expect(his.getByTestId('score-to-beat')).toHaveText(`${score} / 1000`);
  await expect(his.getByText(/^(7d|6d 23h) left$/)).toBeVisible();
  await expect(his.getByRole('button', { name: 'Start' })).toHaveCount(0);
  await expect(his.getByRole('link', { name: 'Sign in to play' })).toHaveAttribute(
    'href',
    `/auth/sign-in?next=${encodeURIComponent(path)}`,
  );
  await look(his, '05-signed-out');
  await signInAs(his.context(), bobSession, baseURL!);
  await his.goto(path);
  await expect(his.getByRole('button', { name: 'Start' })).toBeVisible();
  await look(his, '06-visitor-intro');

  // Opening it was enough to put it on his Home screen.
  await his.goto('/');
  const row = his.getByRole('link', { name: `@${alice} challenged you` });
  await expect(row).toHaveAttribute('href', path);
  await look(his, '07-home');
  await row.click();

  await his.getByRole('button', { name: 'Start' }).click();
  await play(his, { reloadAt: 4 });
  const outcome = his.getByTestId('outcome');
  await expect(outcome).toHaveText(new RegExp(`^(You won|@${alice} won|=?It’s a tie)$`));
  await expect(his.getByRole('row', { name: /^Score/ })).toContainText(score);
  await expect(his.getByRole('button', { name: `@${alice}, player options` })).toBeVisible();
  await look(his, '08-result');

  // --- No second go, and Home has nothing left to offer.
  await his.reload();
  await expect(outcome).toBeVisible();
  await expect(his.getByRole('button', { name: /Start|Continue/ })).toHaveCount(0);
  await his.goto('/play');
  await expect(
    his.getByRole('list', { name: 'Finished' }).getByRole('link', { name: new RegExp(alice) }),
  ).toBeVisible();
  await his.goto('/');
  await expect(his.getByRole('link', { name: /Play today/ })).toBeVisible();
  await expect(his.getByRole('heading', { name: 'Head to head' })).toHaveCount(0);

  // --- Alice sees him, and asks for another.
  await hers.reload();
  await expect(hers.getByRole('row', { name: /^Score/ })).toContainText(score);
  await expect(hers.getByRole('button', { name: `@${bob}, player options` })).toBeVisible();
  await look(hers, '09-creator-result');
  await hers.getByRole('button', { name: 'Rematch' }).click();
  await expect(hers).not.toHaveURL(new RegExp(path));
  await expect(hers.getByRole('button', { name: 'Start' })).toBeVisible();
  const rematch = new URL(hers.url()).pathname.split('/').pop();
  const made = await sql<{ mode: string; level: number; seed: string }>(
    'select mode, level, seed from public.challenges where id = any($1::uuid[])',
    [[path.split('/').pop(), rematch]],
  );
  expect(made.map(({ mode, level }) => `${mode} ${level}`)).toEqual(['chords 2', 'chords 2']);
  expect(new Set(made.map(({ seed }) => seed)).size).toBe(2);
});

test('someone without a username picks one and lands back on the challenge', async ({
  browser,
  baseURL,
}) => {
  const path = `/challenge/${await madeBy(await createAccount(uniqueName('maker')))}`;
  const page = await newBrowser(browser, baseURL!, await createAccount(null));
  await page.goto(path);
  await page.getByLabel('Choose a username').fill(uniqueName('fresh'), { timeout: 30_000 });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
});

test('an expired challenge can’t be started', async ({ browser, baseURL }) => {
  const id = await madeBy(await createAccount(uniqueName('maker')));
  await sql(`update public.challenges set expires_at = now() - interval '1 minute' where id = $1`, [
    id,
  ]);
  const page = await newBrowser(browser, baseURL!, await createAccount(uniqueName('late')));
  await page.goto(`/challenge/${id}`);
  await expect(page.getByRole('heading', { name: 'This challenge has expired' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: 'Start' })).toHaveCount(0);
  await look(page, '10-expired');
});

test('a finished attempt that couldn’t be sent goes by itself on the next visit', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const id = await madeBy(await createAccount(uniqueName('maker')));
  const page = await newBrowser(browser, baseURL!, await createAccount(uniqueName('unlucky')));
  await page.route('**/api/challenges/*/submit', (route) => route.abort());
  await page.goto(`/challenge/${id}`);
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  await play(page);
  await expect(page.getByRole('heading', { name: 'Your score isn’t in yet' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await look(page, '11-not-sent');
  await page.unroute('**/api/challenges/*/submit');
  await page.reload();
  await expect(page.getByTestId('outcome')).toBeVisible();
});

test('a creator sees every opponent, sends to a friend, and finds it all on Play', async ({
  browser,
  baseURL,
}) => {
  const names = ['me', 'ann', 'ben', 'cal'].map(uniqueName);
  const [me, ann, ben, cal] = (await Promise.all(names.map(createAccount))) as [
    TestSession,
    TestSession,
    TestSession,
    TestSession,
  ];
  await befriend(me, cal);
  const id = await madeBy(me);
  await addScore(id, ann, 900);
  await addScore(id, ben, 640);
  await madeBy(me, 500);

  const page = await newBrowser(browser, baseURL!, me);
  await page.goto(`/challenge/${id}`);
  await expect(page.getByRole('heading', { name: '2 people have played' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByText(`@${names[1]} won`)).toBeVisible();
  await expect(page.getByText('It’s a tie')).toBeVisible();
  await look(page, '12-several');
  await page.getByRole('button', { name: `Send to @${names[3]}` }).click();
  await expect(page.getByText('Sent', { exact: true })).toBeVisible();
  await look(page, '13-sent');

  await page.goto('/play');
  await expect(page.getByRole('list', { name: 'Waiting' }).getByRole('link')).toHaveCount(1);
  await expect(page.getByRole('list', { name: 'Finished' }).getByRole('link')).toHaveCount(1);
  await look(page, '14-play');

  // Each opponent sees only their own side of it.
  const winner = await newBrowser(browser, baseURL!, ann);
  await winner.goto(`/challenge/${id}`);
  await expect(winner.getByTestId('outcome')).toHaveText('You won', { timeout: 30_000 });
  await expect(winner.getByText(names[2]!)).toHaveCount(0);
  await look(winner, '15-won');

  // It reaches the friend, who is told who it's from.
  const friend = await newBrowser(browser, baseURL!, cal);
  await friend.goto('/play');
  await expect(
    friend.getByRole('list', { name: 'Your turn' }).getByRole('link', { name: /challenged you/ }),
  ).toHaveAttribute('href', `/challenge/${id}`, { timeout: 30_000 });
});
