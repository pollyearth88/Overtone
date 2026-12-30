import { expect, test, type Page } from '@playwright/test';

import { createAccount, signInAs, sql, uniqueName, type TestSession } from './support/accounts';

/**
 * Every screen, at phone and desktop width, in both themes. Checks what can be
 * checked by machine and leaves a picture of each in test-results/screens for
 * what can't.
 */

const SIZES = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'desktop', width: 1280, height: 800 },
] as const;

/** Things wrong with a page that a look at one theme or size would miss. */
async function problems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const shown = (node: Element) => {
      const box = node.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && node.checkVisibility();
    };
    const name = (node: Element) =>
      (node.getAttribute('aria-label') ?? node.textContent ?? '').trim().slice(0, 40);

    // The full-screen layer covers the page under it, so only look at the top one.
    const layer = document.querySelector('.z-40') ?? document;
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) {
      found.push('scrolls sideways');
    }
    const headings = [...layer.querySelectorAll('h1')].filter(shown).length;
    if (headings !== 1) found.push(`${headings} h1`);
    if (layer.querySelectorAll('main').length !== 1) found.push('not one main');
    if (document.title === '' || !/Overtone/.test(document.title)) found.push('no title');

    for (const node of layer.querySelectorAll('button, a[href], input, select, [role="button"]')) {
      if (!shown(node) || node.closest('[aria-hidden="true"], .sr-only')) continue;
      const labelled = node.matches('input, select')
        ? ((node as HTMLInputElement).labels?.length ?? 0) > 0 || node.hasAttribute('aria-label')
        : name(node) !== '' || node.querySelector('[aria-label], title') !== null;
      if (!labelled) found.push(`unlabelled ${node.outerHTML.slice(0, 80)}`);
      // Phones only. Links inside a sentence are as tall as the sentence.
      if (innerWidth < 500 && node.matches('button, a[href], select') && !node.closest('p, li p')) {
        const { width, height } = node.getBoundingClientRect();
        if (height < 43.5 || width < 43.5) {
          found.push(`small target "${name(node)}" ${Math.round(width)}x${Math.round(height)}`);
        }
      }
    }
    return found;
  });
}

async function look(page: Page, name: string, ready: () => Promise<void>) {
  const wrong: string[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await ready();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      // One frame for the theme to land.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
      const height = await page.evaluate(() => {
        const layer = document.querySelector('.z-40');
        return Math.max(innerHeight, layer ? layer.scrollHeight : document.body.scrollHeight);
      });
      await page.setViewportSize({ ...size, height: Math.min(height, 2400) });
      await page.screenshot({ path: `test-results/screens/${size.name}/${name}-${theme}.png` });
      await page.setViewportSize(size);
    }
    wrong.push(...(await problems(page)).map((problem) => `${size.name}: ${problem}`));
  }
  expect(wrong).toEqual([]);
}

const heading = (page: Page, name: string | RegExp) => () =>
  expect(page.getByRole('heading', { level: 1, name })).toBeVisible({ timeout: 30_000 });

async function settled(page: Page) {
  await expect(page.locator('main .animate-pulse')).toHaveCount(0, { timeout: 30_000 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('overtone:onboarded', '1'));
});

const SIGNED_OUT: [name: string, path: string, h1: string | RegExp][] = [
  ['home', '/', /./],
  ['learn', '/learn', 'Learn'],
  ['practice', '/practice', 'Practice'],
  ['play-signed-out', '/play', 'Play'],
  ['stats-empty', '/stats', 'Stats'],
  ['settings', '/settings', 'Settings'],
  ['flashcards', '/chord-flashcards', /./],
  ['listen', '/listen/scale-degrees?level=4', /./],
  ['daily-intro', '/daily', /./],
  ['placement-intro', '/placement', /./],
  ['welcome', '/welcome', /./],
  ['sign-in', '/auth/sign-in', 'Sign in'],
  ['challenge-new-signed-out', '/challenge/new', 'Challenge a friend'],
  ['leaderboard-signed-out', '/leaderboard', 'Leaderboards'],
  ['about', '/about', /About/],
  ['privacy', '/privacy', 'Privacy policy'],
  ['terms', '/terms', 'Terms'],
  ['offline', '/offline', 'You’re offline'],
  ['not-found', '/no-such-page', 'There’s nothing here'],
];

for (const [name, path, h1] of SIGNED_OUT) {
  test(`${name} looks right`, async ({ page }) => {
    await page.goto(path);
    await look(page, name, async () => {
      await heading(page, h1)();
      await settled(page);
    });
  });
}

const DRILLS: [name: string, path: string][] = [
  ['drill-scale-degrees', '/drill/scale-degrees?level=4'],
  ['drill-intervals', '/drill/intervals?level=3'],
  ['drill-chords', '/drill/chords?level=3'],
  ['drill-progressions', '/drill/progressions?level=2'],
  ['drill-dictation', '/drill/dictation?level=1'],
  ['drill-mixed', '/drill/mixed'],
  ['drill-focus', '/drill/focus?mode=intervals&items=intervals%3AP5,intervals%3AP8'],
];

for (const [name, path] of DRILLS) {
  test(`${name} looks right`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('button', { name: /^Replay the/ })).toBeVisible({
      timeout: 30_000,
    });
    await look(page, name, () => settled(page));
  });
}

test('drill feedback and summary look right', async ({ page }) => {
  await page.goto('/drill/chords?level=1');
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  await expect(page.getByRole('status').filter({ hasText: /Correct|Not quite/ })).toBeVisible();
  await page.getByRole('button', { name: 'Hear it again' }).waitFor();
  await page.getByRole('button', { name: /^Next/ }).or(page.getByText('2/20')).first().waitFor();
  await look(page, 'drill-feedback', () => settled(page));
  await page.goto('/drill/chords?level=1');
  await page.getByRole('button', { name: 'End session early' }).click({ timeout: 30_000 });
  await look(page, 'drill-summary-empty', heading(page, 'Session ended'));

  await page.goto('/drill/chords?level=1');
  await page.locator('.grid button:not([disabled])').first().click({ timeout: 30_000 });
  await page
    .getByText('2/20', { exact: true })
    .or(page.getByRole('button', { name: /^Next/ }))
    .first()
    .waitFor();
  const next = page.getByRole('button', { name: /^Next/ });
  if (await next.isVisible()) await next.click();
  await page.getByRole('button', { name: 'End session early' }).click();
  await look(page, 'drill-summary', heading(page, 'Session complete'));
});

for (const input of ['Piano', 'Fretboard'] as const) {
  test(`answering on the ${input.toLowerCase()} looks right`, async ({ page }) => {
    await page.goto('/drill/scale-degrees?level=4');
    await page
      .getByRole('group', { name: 'Answer with' })
      .locator('label', { hasText: input })
      .click({ timeout: 30_000 });
    await look(page, `drill-${input.toLowerCase()}`, () => settled(page));
  });
}

test('the username picker looks right', async ({ page, context, baseURL }) => {
  await signInAs(context, await createAccount(null), baseURL!);
  await page.goto('/auth/username');
  await look(page, 'username', heading(page, 'One last thing'));
});

test('the placement result looks right', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/placement');
  await page.getByRole('button', { name: 'Start' }).click({ timeout: 30_000 });
  for (let question = 1; question <= 21; question += 1) {
    await expect(page.getByText(`${question}/21`, { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await page.getByRole('button', { name: 'Not sure' }).click();
  }
  await look(page, 'placement-result', heading(page, 'Your starting levels'));
});

test('lists that can’t be read say so', async ({ page, context, baseURL }) => {
  await signInAs(context, await createAccount(uniqueName('refused')), baseURL!);
  await page.route('**/rest/v1/skill_progress*', (route) =>
    route.fulfill({ status: 400, json: { code: '42501', message: 'no' } }),
  );
  for (const [name, path] of [
    ['error-home', '/'],
    ['error-learn', '/learn'],
    ['error-practice', '/practice'],
  ] as const) {
    await page.goto(path);
    await look(page, name, () =>
      expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 30_000 }),
    );
  }
  await page.unroute('**/rest/v1/skill_progress*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: 'Start mixed review' })).toBeVisible();
});

test('signed-in screens look right', async ({ page, context, baseURL }) => {
  test.setTimeout(180_000);
  const names = ['me', 'ann', 'ben'].map(uniqueName);
  const [me, ann, ben] = (await Promise.all(names.map(createAccount))) as [
    TestSession,
    TestSession,
    TestSession,
  ];
  await sql(
    `insert into public.friendships (user_id, friend_id, status)
     values ($1, $2, 'accepted'), ($3, $1, 'pending')`,
    [me.user.id, ann.user.id, ben.user.id],
  );
  await sql(
    `insert into public.daily_challenges (date, mode, level, seed)
     values ((now() at time zone 'utc')::date, 'chords', 2, 'screens') on conflict do nothing`,
  );
  await sql(
    `insert into public.daily_results (date, user_id, score, accuracy, median_ms)
     select (now() at time zone 'utc')::date, u::uuid, s, 0.8, 1500
     from unnest($1::text[], $2::int[]) x(u, s)`,
    [
      [ann.user.id, ben.user.id],
      [870, 640],
    ],
  );
  const [made] = await sql<{ id: string }>(
    `insert into public.challenges (creator_id, mode, level, seed, creator_score)
     values ($1, 'intervals', 2, 'screens', 720) returning id`,
    [ann.user.id],
  );
  await sql(
    `with r as (insert into public.challenge_results
       (challenge_id, user_id, score, accuracy, median_ms) values ($1, $2, 720, 0.9, 1800))
     insert into public.challenge_invites (challenge_id, user_id) values ($1, $3)`,
    [made!.id, ann.user.id, me.user.id],
  );

  await signInAs(context, me, baseURL!);
  await page.goto('/play');
  await look(page, 'play', async () => {
    await expect(page.getByRole('table').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Accept' })).toBeVisible();
  });
  await page.goto('/');
  await look(page, 'home-signed-in', () =>
    expect(page.getByText(`@${names[1]} challenged you`)).toBeVisible({ timeout: 30_000 }),
  );
  await page.goto('/settings');
  await look(page, 'settings-signed-in', () =>
    expect(page.getByText('Leaderboard privacy')).toBeVisible({ timeout: 30_000 }),
  );
  await page.goto(`/challenge/${made!.id}`);
  await look(page, 'challenge-intro', () =>
    expect(page.getByRole('button', { name: 'Start' })).toBeVisible({ timeout: 30_000 }),
  );
  await sql(
    `with s as (insert into public.sessions (id, user_id, mode, level, kind, seed, question_count)
       values (gen_random_uuid(), $1, 'scaleDegrees', 4, 'practice', 's', 20) returning id)
     insert into public.answers (session_id, user_id, mode, level, item_key, chosen_id, correct_id,
       correct, response_ms, instrument, octave, key_id, answered_at)
     select s.id, $1, 'scaleDegrees', 4, 'scaleDegrees:' || d,
       case when (n * 7 + d) % 10 < 7 then d::text else ((d % 7) + 1)::text end, d::text,
       (n * 7 + d) % 10 < 7, 1200 + (n * 137 + d * 91) % 1500, 'piano', 4, 'C-major',
       now() - (n || ' days')::interval
     from s, generate_series(0, 27) n, generate_series(1, 7) d`,
    [me.user.id],
  );
  await sql(
    `insert into public.active_days (user_id, day)
     select $1, current_date - n from generate_series(0, 60) n where n % 9 <> 5`,
    [me.user.id],
  );
  await page.goto('/stats?mode=scale-degrees&range=30');
  await look(page, 'stats', () =>
    expect(page.getByRole('link', { name: /Practi[cs]e these/ })).toBeVisible({ timeout: 30_000 }),
  );
  // Played: a loss to look at, then one of mine to share.
  await sql(
    `insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
     values ($1, $2, 610, 0.7, 2400)`,
    [made!.id, me.user.id],
  );
  await page.goto(`/challenge/${made!.id}`);
  await look(page, 'challenge-result', () =>
    expect(page.getByTestId('outcome')).toBeVisible({ timeout: 30_000 }),
  );
  const [mine] = await sql<{ id: string }>(
    `with c as (insert into public.challenges (creator_id, mode, level, seed, creator_score)
       values ($1, 'chords', 1, 'mine', 880) returning id)
     insert into public.challenge_results (challenge_id, user_id, score, accuracy, median_ms)
     select id, $1, 880, 1, 1300 from c returning challenge_id as id`,
    [me.user.id],
  );
  await page.goto(`/challenge/${mine!.id}`);
  await look(page, 'challenge-share', () =>
    expect(page.getByRole('button', { name: 'Share the link' })).toBeVisible({ timeout: 30_000 }),
  );
  await sql(
    `insert into public.daily_results (date, user_id, score, accuracy, median_ms)
     values ((now() at time zone 'utc')::date, $1, 710, 0.8, 1900)`,
    [me.user.id],
  );
  await page.goto('/daily');
  await look(page, 'daily-result', () =>
    expect(page.getByTestId('daily-rank')).toBeVisible({ timeout: 30_000 }),
  );
  await page.goto('/leaderboard?board=today&filter=friends');
  await look(page, 'leaderboard', () =>
    expect(page.getByRole('table')).toBeVisible({ timeout: 30_000 }),
  );
});
