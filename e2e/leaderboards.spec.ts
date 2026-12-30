import { expect, test, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName, type TestSession } from './support/accounts';

/**
 * Other tests post scores to the same database, so boards here are read through
 * the Friends filter, or by where our own people stand relative to each other.
 */

interface Person extends TestSession {
  name: string;
}

async function person(prefix: string): Promise<Person> {
  const name = uniqueName(prefix);
  return { name, ...(await createAccount(name)) };
}

/** A daily score, `daysAgo` UTC days back. */
async function post({ user }: TestSession, score: number, daysAgo = 0) {
  // Today's has to be the real one: another test may be about to play it.
  if (daysAgo === 0) await sql('select public.ensure_daily_challenge()');
  else {
    await sql(
      `insert into public.daily_challenges (date, mode, level, seed)
       values ((now() at time zone 'utc')::date - $1::int, 'chords', 1, 'x') on conflict do nothing`,
      [daysAgo],
    );
  }
  await sql(
    `insert into public.daily_results (date, user_id, score, accuracy, median_ms)
     values ((now() at time zone 'utc')::date - $1::int, $2, $3, 1, 900)`,
    [daysAgo, user.id, score],
  );
}

/** The same score on each of `days` days, the latest of them `daysAgo` back. */
async function postRun({ user }: TestSession, score: number, daysAgo: number, days: number) {
  const dates = `(now() at time zone 'utc')::date - n from generate_series($1::int, $1::int + $2::int - 1) n`;
  await sql(
    `insert into public.daily_challenges (mode, level, seed, date)
     select 'chords', 1, 'x', ${dates} on conflict do nothing`,
    [daysAgo, days],
  );
  await sql(
    `insert into public.daily_results (user_id, score, accuracy, median_ms, date)
     select $3::uuid, $4::int, 1, 900, ${dates}`,
    [daysAgo, days, user.id, score],
  );
}

const befriend = (a: TestSession, b: TestSession) =>
  sql(`insert into public.friendships (user_id, friend_id, status) values ($1, $2, 'accepted')`, [
    a.user.id,
    b.user.id,
  ]);

/** `count` friends of `me`, scoring 1000, 999, 998… today. */
async function friendsWithScores(me: TestSession, count: number) {
  await sql('select public.ensure_daily_challenge()');
  const people = await sql<{ id: string }>(
    `insert into auth.users (id, email)
     select gen_random_uuid(), gen_random_uuid() || '@overtone.test' from generate_series(1, $1::int)
     returning id`,
    [count],
  );
  expect(people).toHaveLength(count);
  const tag = Math.random().toString(36).slice(2, 7);
  for (const [index, { id }] of people.entries()) {
    const name = `f${tag}_${String(index + 1).padStart(2, '0')}`;
    await sql('update public.profiles set username = $2 where id = $1', [id, name]);
    await befriend(me, { user: { id } });
    await post({ user: { id } }, 1000 - index);
  }
}

const place = (page: Page) => page.getByRole('group', { name: 'Your place' });

/** The rows on screen as [rank, name, score]. */
async function readRows(page: Page): Promise<string[][]> {
  await expect(page.getByRole('table')).toBeVisible({ timeout: 30_000 });
  return page
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.querySelectorAll('td')].map(
          (cell) => /@\w+/.exec(cell.textContent ?? '')?.[0] ?? cell.textContent ?? '',
        ),
      ),
    );
}

async function noSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/**
 * The layout puts the font variables on <body>, but the theme reads them on
 * <html>, so pages currently fall back to narrower system fonts. This puts them
 * where they work, to check the real, wider ones fit too.
 */
async function withBrandFonts(page: Page) {
  await page.evaluate(async () => {
    document.documentElement.classList.add(...document.body.classList);
    await document.fonts.ready;
  });
}

async function shoot(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `test-results/leaderboards/${name}-${colorScheme}.png` });
  }
}

test('orders friends by score with ties sharing a rank, for the day, week and all time', async ({
  page,
  context,
  baseURL,
}) => {
  const [me, ann, bea, cat] = await Promise.all(['me', 'ann', 'bea', 'caterpillar'].map(person));
  for (const friend of [ann!, bea!, cat!]) await befriend(me!, friend);
  const stranger = await person('stranger');
  const [day] = await sql<{ since: number }>(
    `select extract(isodow from now() at time zone 'utc')::int - 1 as since`,
  );
  const sinceMonday = day!.since;

  await post(ann!, 900);
  await post(bea!, 900);
  await post(me!, 700);
  await post(stranger, 950);
  // The Sunday before: all time only. Monday: this week, unless that's today.
  await postRun(cat!, 1000, sinceMonday + 1, 123);
  if (sinceMonday > 0) await post(me!, 400, sinceMonday);
  const myWeek = sinceMonday > 0 ? 1100 : 700;

  await signInAs(context, me!, baseURL!);
  await page.goto('/leaderboard?filter=friends');
  const tied = [`@${ann!.name}`, `@${bea!.name}`].sort();
  expect(await readRows(page)).toEqual([
    ['1', tied[0], '900'],
    ['1', tied[1], '900'],
    ['3', `@${me!.name}`, '700'],
  ]);
  await expect(page.getByRole('row', { name: `@${me!.name} You` })).toBeVisible();
  await expect(place(page)).toContainText('#3 of 3');
  await noSidewaysScroll(page);
  await shoot(page, 'ties');

  await page.getByText('This week').click();
  await expect(page.getByRole('table', { name: 'This week’s scores, friends' })).toBeVisible();
  const week = await readRows(page);
  expect(week).toContainEqual([
    sinceMonday > 0 ? '1' : '3',
    `@${me!.name}`,
    myWeek.toLocaleString('en'),
  ]);
  expect(week.flat()).not.toContain(`@${cat!.name}`);

  await page.getByText('All time').click();
  await expect(page.getByRole('table', { name: 'All-time scores, friends' })).toBeVisible();
  expect((await readRows(page))[0]).toEqual(['1', `@${cat!.name}`, '123,000']);
  await expect(place(page)).toContainText(myWeek.toLocaleString('en'));
  // A name and a score about as long as they get.
  await noSidewaysScroll(page);
  await withBrandFonts(page);
  await noSidewaysScroll(page);
  const name = page.getByText(`@${cat!.name}`).first();
  expect(await name.evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0);
  await shoot(page, 'all-time');

  // The choice is in the address, so it's still there after a reload.
  await expect(page).toHaveURL(/board=all&filter=friends$/);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'All time' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Friends' })).toBeChecked();
  expect((await readRows(page))[0]).toEqual(['1', `@${cat!.name}`, '123,000']);
});

test('turns pages, keeps my place in view and jumps to it', async ({ page, context, baseURL }) => {
  test.slow();
  const me = await person('lastofthem1');
  await friendsWithScores(me, 60);
  await post(me, 5);
  await signInAs(context, me, baseURL!);

  await page.goto('/leaderboard?filter=friends');
  expect(await readRows(page)).toHaveLength(50);
  await expect(page.getByRole('navigation', { name: 'Leaderboard pages' })).toContainText(
    '1–50 of 61',
  );
  await expect(place(page)).toContainText('#61 of 61');
  await expect(place(page)).toBeInViewport({ ratio: 1 });
  await withBrandFonts(page);
  await noSidewaysScroll(page);
  await shoot(page, 'pinned');

  await page.getByRole('button', { name: 'Go to my page' }).click();
  await expect(page.getByRole('row', { name: `61 @${me.name} You 5` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to my page' })).toBeHidden();
  await page.getByRole('button', { name: 'Previous' }).click();
  await expect(page).toHaveURL(/filter=friends$/);
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page).toHaveURL(/page=2$/);
  await expect(page.getByRole('navigation', { name: 'Leaderboard pages' })).toContainText(
    '51–61 of 61',
  );
  await page.reload();
  const second = await readRows(page);
  expect(second).toHaveLength(11);
  expect(second[0]![0]).toBe('51');
  await page.getByRole('navigation', { name: 'Leaderboard pages' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shoot(page, 'second-page');
  await withBrandFonts(page);
  await noSidewaysScroll(page);
  await shoot(page, 'second-page-fonts');
  await page.goBack();
  await expect(page.getByRole('navigation', { name: 'Leaderboard pages' })).toContainText(
    '1–50 of 61',
  );

  // The Play tab has the top five and the same place.
  await page.goto('/play');
  await page
    .getByRole('region', { name: 'Leaderboards' })
    .getByText('Friends', { exact: true })
    .click();
  await expect(page.getByRole('table', { name: 'Today’s scores, friends' })).toBeVisible();
  expect(await readRows(page)).toHaveLength(5);
  await expect(place(page)).toContainText('#61 of 61');
  await noSidewaysScroll(page);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shoot(page, 'play');
  await page.getByRole('link', { name: 'See the full board' }).click();
  await expect(page).toHaveURL(/\/leaderboard\?board=today&filter=friends$/);
});

test('leaves hidden people off Everyone but not off Friends', async ({
  page,
  context,
  baseURL,
}) => {
  const [me, shy, open] = await Promise.all(['watcher', 'shy', 'open'].map(person));
  await befriend(shy!, me!);
  // The top score there is, so both would be on the first page.
  await post(shy!, 1000);
  await post(open!, 1000);
  await sql('update public.profiles set hide_from_leaderboards = true where id = $1', [
    shy!.user.id,
  ]);

  await signInAs(context, me!, baseURL!);
  await page.goto('/leaderboard');
  const everyone = (await readRows(page)).flat();
  expect(everyone).toContain(`@${open!.name}`);
  expect(everyone).not.toContain(`@${shy!.name}`);
  await expect(place(page)).toContainText('You haven’t played yet today.');

  await page.getByText('Friends', { exact: true }).click();
  await expect(page.getByRole('table', { name: 'Today’s scores, friends' })).toBeVisible();
  expect(await readRows(page)).toEqual([['1', `@${shy!.name}`, '1,000']]);

  // Blocking takes them off, but not before the menu has said so.
  await page.getByRole('button', { name: `@${shy!.name}, player options` }).click();
  await page.getByRole('button', { name: 'Block' }).click();
  await page.getByRole('button', { name: `Block @${shy!.name}` }).click();
  await expect(page.getByText(`@${shy!.name} is blocked.`)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText('No scores from you or your friends today yet.')).toBeVisible();
});

test('tells someone who is hidden that only they can see their rank', async ({
  page,
  context,
  baseURL,
}) => {
  const me = await person('hidden');
  await post(me, 640);
  await sql('update public.profiles set hide_from_leaderboards = true where id = $1', [me.user.id]);
  await post(await person('longestname'), 1000);
  await signInAs(context, me, baseURL!);
  await page.goto('/leaderboard');
  await expect(place(page)).toContainText(
    'You’re hidden from this board. Only you can see your rank.',
    { timeout: 30_000 },
  );
  await expect(place(page)).toContainText('640');
  expect((await readRows(page)).flat()).not.toContain(`@${me.name}`);
  await withBrandFonts(page);
  await noSidewaysScroll(page);
  await shoot(page, 'hidden');
});

test('has something to say when there is nothing to show', async ({ page, context, baseURL }) => {
  await signInAs(context, await person('newcomer'), baseURL!);
  await page.goto('/leaderboard?filter=friends');
  await expect(page.getByText('No scores from you or your friends today yet.')).toBeVisible({
    timeout: 30_000,
  });
  await expect(page.getByRole('link', { name: 'Add a friend' })).toBeVisible();
  await shoot(page, 'empty');

  await page.route('**/rpc/leaderboard', (route) => route.abort());
  await page.getByText('This week').click();
  await expect(page.getByText('The scores didn’t load.')).toBeVisible();
  await shoot(page, 'error');
  await page.unroute('**/rpc/leaderboard');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('No scores from you or your friends this week yet.')).toBeVisible();
});

test('asks someone signed out to sign in, and remembers the board', async ({ page }) => {
  await page.goto('/leaderboard?board=week&filter=friends');
  await expect(page.locator('main').getByRole('link', { name: 'Sign in' })).toHaveAttribute(
    'href',
    `/auth/sign-in?next=${encodeURIComponent('/leaderboard?board=week&filter=friends')}`,
    { timeout: 30_000 },
  );
  await expect(page).toHaveTitle('Leaderboards — Overtone');
});
