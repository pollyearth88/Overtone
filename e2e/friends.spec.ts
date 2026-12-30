import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName } from './support/accounts';

interface Person {
  name: string;
  id: string;
  page: Page;
  context: BrowserContext;
}

const people: Person[] = [];

/** Someone signed in, in a browser of their own. */
async function join(browser: Browser, baseURL: string, name = uniqueName('pal')): Promise<Person> {
  const session = await createAccount(name);
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  await signInAs(context, session, baseURL);
  const person = { name, id: session.user.id, page: await context.newPage(), context };
  people.push(person);
  return person;
}

test.afterEach(async () => {
  await Promise.all(people.splice(0).map(({ context }) => context.close()));
});

const friends = (page: Page) => page.getByRole('region', { name: 'Friends' });

async function openPlay({ page }: Person): Promise<Locator> {
  await page.goto('/play');
  const section = friends(page);
  await expect(section.getByLabel('Add a friend by username')).toBeVisible({ timeout: 30_000 });
  await expect(section.getByTestId('friends-loading')).toHaveCount(0);
  return section;
}

async function ask(section: Locator, name: string) {
  await section.getByLabel('Add a friend by username').fill(name);
  await section.getByRole('button', { name: 'Send', exact: true }).click();
}

/** Skips the asking, for tests about what comes after. */
const befriend = (a: Person, b: Person, status = 'accepted') =>
  sql('insert into public.friendships (user_id, friend_id, status) values ($1, $2, $3)', [
    a.id,
    b.id,
    status,
  ]);

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** The same screen in both themes, for a person to look at. */
async function shoot(page: Page, name: string, fullPage = true) {
  await noSidewaysScroll(page);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    await page.screenshot({
      path: `test-results/friends-screens/${name}-${colorScheme}.png`,
      fullPage,
      animations: 'disabled',
    });
  }
}

test('a request is seen, accepted, and makes both of them friends', async ({
  browser,
  baseURL,
}) => {
  const ana = await join(browser, baseURL!);
  const ben = await join(browser, baseURL!);

  const anas = await openPlay(ana);
  await expect(anas.getByText(/No friends yet/)).toContainText(`@${ana.name}`);
  await shoot(ana.page, 'empty');
  await ask(anas, `@${ben.name.toUpperCase()}`);
  await expect(anas.getByText(`Request sent to @${ben.name}.`)).toBeVisible();
  await expect(anas.getByRole('button', { name: `Cancel @${ben.name}` })).toBeVisible();
  // The one who asked can't answer for them.
  await expect(anas.getByRole('button', { name: /Accept/ })).toHaveCount(0);

  const bens = await openPlay(ben);
  await bens.getByRole('button', { name: `Accept @${ana.name}` }).click();
  await expect(bens.getByText(`You and @${ana.name} are friends now.`)).toBeVisible();
  await expect(bens.getByRole('heading', { name: 'Friends', exact: true })).toBeFocused();
  await expect(bens.getByRole('link', { name: `Challenge @${ana.name}` })).toHaveAttribute(
    'href',
    `/challenge/new?opponent=${ana.name}`,
  );

  await ana.page.reload();
  await expect(anas.getByRole('link', { name: `Challenge @${ben.name}` })).toBeVisible();
});

test('a request can be declined or taken back', async ({ browser, baseURL }) => {
  const ana = await join(browser, baseURL!);
  const ben = await join(browser, baseURL!);
  await befriend(ana, ben, 'pending');

  const bens = await openPlay(ben);
  await bens.getByRole('button', { name: `Decline @${ana.name}` }).click();
  await expect(bens.getByText(`Request from @${ana.name} declined.`)).toBeVisible();
  await expect(bens.getByText(/No friends yet/)).toBeVisible();

  const anas = await openPlay(ana);
  await expect(anas.getByText(/No friends yet/)).toBeVisible();
  await ask(anas, ben.name);
  await anas.getByRole('button', { name: `Cancel @${ben.name}` }).click();
  await expect(anas.getByText(`Request to @${ben.name} cancelled.`)).toBeVisible();
  await ben.page.reload();
  await expect(bens.getByText(/No friends yet/)).toBeVisible();
});

test('removing a friend asks first, and ends it for both', async ({ browser, baseURL }) => {
  const ana = await join(browser, baseURL!);
  const ben = await join(browser, baseURL!);
  await befriend(ana, ben);

  const bens = await openPlay(ben);
  await bens.getByRole('button', { name: `Remove @${ana.name}` }).click();
  await expect(bens.getByRole('button', { name: 'Keep' })).toBeFocused();
  await bens.getByRole('button', { name: `Remove @${ana.name}` }).click();
  await expect(bens.getByText(`@${ana.name} is no longer a friend.`)).toBeVisible();

  const anas = await openPlay(ana);
  await expect(anas.getByText(/No friends yet/)).toBeVisible();
});

test('blocking from the player menu stops requests until it is undone', async ({
  browser,
  baseURL,
}) => {
  const ana = await join(browser, baseURL!);
  const ben = await join(browser, baseURL!);
  await befriend(ana, ben);

  const anas = await openPlay(ana);
  // By keyboard, all the way through.
  await anas.getByRole('button', { name: `@${ben.name}, player options` }).focus();
  await ana.page.keyboard.press('Enter');
  const dialog = ana.page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: `@${ben.name}` })).toBeFocused();
  await ana.page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Report' })).toBeFocused();
  await ana.page.keyboard.press('Tab');
  await ana.page.keyboard.press('Enter');
  await expect(dialog.getByRole('heading', { name: `Block @${ben.name}` })).toBeFocused();
  await ana.page.keyboard.press('Tab');
  await ana.page.keyboard.press('Enter');
  await expect(dialog.getByText(`@${ben.name} is blocked.`)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await ana.page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(anas.getByRole('link', { name: `Challenge @${ben.name}` })).toHaveCount(0);
  await expect(anas.getByRole('heading', { name: 'Friends', exact: true })).toBeFocused();

  const bens = await openPlay(ben);
  await ask(bens, ana.name);
  await expect(bens.getByText(`You can’t send @${ana.name} a request.`)).toBeVisible();

  await anas.getByText('Blocked (1)').click();
  await anas.getByRole('button', { name: `Unblock @${ben.name}` }).click();
  await expect(anas.getByText(`@${ben.name} is unblocked.`)).toBeVisible();
  await bens.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(bens.getByText(`Request sent to @${ana.name}.`)).toBeVisible();
});

test('a report from the player menu is saved', async ({ browser, baseURL }) => {
  const ana = await join(browser, baseURL!);
  const ben = await join(browser, baseURL!);
  await befriend(ana, ben);

  const anas = await openPlay(ana);
  await anas.getByRole('button', { name: `@${ben.name}, player options` }).click();
  const dialog = ana.page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Report' }).click();
  await dialog.getByRole('radio', { name: 'Harassment' }).check();
  await dialog.getByRole('button', { name: 'Send report' }).click();
  await expect(dialog.getByText(/Thanks/)).toBeVisible();

  expect(
    await sql('select reported_id, username, reason from public.reports where reporter_id = $1', [
      ana.id,
    ]),
  ).toEqual([{ reported_id: ben.id, username: ben.name, reason: 'harassment' }]);
});

test('hiding from the Everyone boards is saved and survives a reload', async ({
  browser,
  baseURL,
}) => {
  const ana = await join(browser, baseURL!);
  const stored = () =>
    sql('select hide_from_leaderboards as hidden from public.profiles where id = $1', [ana.id]);
  const toggle = ana.page.getByRole('switch', { name: 'Hide me from the Everyone leaderboards' });

  await ana.page.goto('/settings');
  await expect(toggle).not.toBeChecked({ timeout: 30_000 });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect.poll(stored).toEqual([{ hidden: true }]);

  await ana.page.reload();
  await expect(toggle).toBeChecked({ timeout: 30_000 });
  await shoot(ana.page, 'privacy');
  await toggle.click();
  await expect.poll(stored).toEqual([{ hidden: false }]);
});

test('the longest names fit a phone, and buttons are big enough to tap', async ({
  browser,
  baseURL,
}) => {
  const long = () => uniqueName('wwwwwwwwwww').slice(0, 20).padEnd(20, 'w');
  const ana = await join(browser, baseURL!, long());
  const [friend, short, asking, second, asked, blocked] = await Promise.all([
    join(browser, baseURL!, long()),
    join(browser, baseURL!, uniqueName('z').slice(0, 7)),
    join(browser, baseURL!, long()),
    join(browser, baseURL!, long()),
    join(browser, baseURL!, long()),
    join(browser, baseURL!, long()),
  ]);
  await befriend(ana, friend);
  await befriend(ana, short);
  await befriend(asking, ana, 'pending');
  await befriend(second, ana, 'pending');
  await befriend(ana, asked, 'pending');
  await sql('insert into public.blocks (blocker_id, blocked_id) values ($1, $2)', [
    ana.id,
    blocked.id,
  ]);

  const { page } = ana;
  const section = await openPlay(ana);
  await section.getByText('Blocked (1)').click();
  await section.getByRole('button', { name: `Remove @${friend.name}` }).click();
  await ask(section, 'nobody_by_this_name');
  await expect(section.getByText(/nobody called/)).toBeVisible();
  // The brand fonts are wider than the fallbacks, so measure with them. The
  // layout sets their variables on <body>, too low for the theme to see.
  await page.evaluate(async () => {
    document.documentElement.classList.add(...document.body.classList);
    await document.fonts.ready;
  });
  await expect(section.getByText(`@${friend.name}`)).toHaveCSS('font-family', /Space Grotesk/);
  await shoot(page, 'lists');

  for (const target of await section.locator('button:visible, a:visible, summary').all()) {
    const size = await target.boundingBox();
    expect(size!.height, await target.innerText()).toBeGreaterThanOrEqual(44);
    expect(size!.width, await target.innerText()).toBeGreaterThanOrEqual(44);
  }

  await section.getByRole('button', { name: `@${short.name}, player options` }).click();
  await shoot(page, 'menu', false);
  await page.keyboard.press('Escape');
  await section.getByRole('button', { name: `@${asking.name}, player options` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Report' }).click();
  await shoot(page, 'menu-report', false);
  await page.keyboard.press('Escape');
  await section.getByRole('button', { name: `@${asking.name}, player options` }).click();
  await dialog.getByRole('button', { name: 'Block' }).click();
  await shoot(page, 'menu-block', false);
  await dialog.getByRole('button', { name: 'Block' }).click();
  await expect(dialog.getByText(/is blocked/)).toBeVisible();
  await shoot(page, 'menu-done', false);
});

test('a list that didn’t load can be tried again', async ({ browser, baseURL }) => {
  const ana = await join(browser, baseURL!);
  await ana.page.route('**/rest/v1/rpc/list_friends', (route) => route.abort());
  await ana.page.goto('/play');
  const section = friends(ana.page);
  await expect(section.getByRole('alert')).toBeVisible({ timeout: 30_000 });
  await shoot(ana.page, 'error');
  await ana.page.unroute('**/rest/v1/rpc/list_friends');
  await section.getByRole('button', { name: 'Try again' }).click();
  await expect(section.getByText(/No friends yet/)).toBeVisible();
});
